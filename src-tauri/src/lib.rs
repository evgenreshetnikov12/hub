use std::fs;
use std::path::PathBuf;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

const FILE: &str = "hub-data.json";

/// Службова папка програми: тут лежить location.txt з обраним місцем для даних.
fn app_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Папка з даними: обрана користувачем (якщо вона існує), інакше службова.
fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app_dir(app)?;
    if let Ok(loc) = fs::read_to_string(base.join("location.txt")) {
        let p = PathBuf::from(loc.trim());
        if !loc.trim().is_empty() && p.is_dir() {
            return Ok(p);
        }
    }
    Ok(base)
}

/// Відкриває вікно вибору папки і переносить туди дані.
/// Якщо в новій папці вже є hub-data.json (наприклад, з іншого компа через Google Диск), береться він.
#[tauri::command]
async fn choose_data_folder(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app.dialog().file().set_title("Куди зберігати дані хаба").blocking_pick_folder();
    let Some(fp) = picked else { return Ok(None) };
    let new_dir = fp.into_path().map_err(|e| e.to_string())?;
    let old = data_dir(&app)?.join(FILE);
    let new = new_dir.join(FILE);
    if !new.exists() {
        if old.exists() {
            fs::copy(&old, &new).map_err(|e| format!("Не вдалося скопіювати дані: {e}"))?;
        } else {
            fs::write(&new, b"").map_err(|e| format!("У цю папку не можна записувати: {e}"))?;
            let _ = fs::remove_file(&new);
        }
    }
    fs::write(app_dir(&app)?.join("location.txt"), new_dir.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
    Ok(Some(new_dir.to_string_lossy().into_owned()))
}

/// Повертає дані у стандартну службову папку (копіює туди поточний файл).
#[tauri::command]
fn reset_data_folder(app: AppHandle) -> Result<String, String> {
    let base = app_dir(&app)?;
    let cur = data_dir(&app)?.join(FILE);
    if cur.exists() && cur != base.join(FILE) {
        fs::copy(&cur, base.join(FILE)).map_err(|e| e.to_string())?;
    }
    let _ = fs::remove_file(base.join("location.txt"));
    Ok(base.to_string_lossy().into_owned())
}

/// Відкриває папку з даними у Провіднику.
#[tauri::command]
fn open_data_folder(app: AppHandle) -> Result<(), String> {
    let dir = data_dir(&app)?;
    app.opener().open_path(dir.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

/// Читає дані хаба з файлу. Повертає порожній рядок, якщо файлу ще нема.
#[tauri::command]
fn load_data(app: AppHandle) -> Result<String, String> {
    let path = data_dir(&app)?.join(FILE);
    if !path.exists() {
        return Ok(String::new());
    }
    // якщо основний файл пошкоджений (наприклад, світло вимкнули під час запису) — беремо резервну копію
    let main = fs::read_to_string(&path).unwrap_or_default();
    if serde_json::from_str::<serde_json::Value>(&main).is_ok() {
        return Ok(main);
    }
    let bak = path.with_file_name("hub-data.bak.json");
    match fs::read_to_string(&bak) {
        Ok(b) if serde_json::from_str::<serde_json::Value>(&b).is_ok() => Ok(b),
        _ => Ok(main),
    }
}

/// Записує дані атомарно: спершу у тимчасовий файл, потім заміна. Попередня версія лишається як .bak
#[tauri::command]
fn save_data(app: AppHandle, data: String) -> Result<String, String> {
    serde_json::from_str::<serde_json::Value>(&data).map_err(|e| e.to_string())?;
    let dir = data_dir(&app)?;
    let path = dir.join(FILE);
    let tmp = dir.join("hub-data.json.tmp");
    {
        use std::io::Write;
        let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
        f.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
        f.sync_all().map_err(|e| e.to_string())?; // дописати на диск фізично, а не лише в кеш Windows
    }
    if path.exists() {
        let _ = fs::copy(&path, dir.join("hub-data.bak.json"));
    }
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
fn data_folder(app: AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.to_string_lossy().into_owned())
}

/// Завантажує календар (секретна адреса iCal з Google Календаря). Дозволено лише calendar.google.com.
#[tauri::command]
async fn fetch_ics(url: String) -> Result<String, String> {
    if !url.starts_with("https://calendar.google.com/") {
        return Err("Потрібна адреса з calendar.google.com".into());
    }
    let resp = tauri_plugin_http::reqwest::get(&url).await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("Google відповів {}", resp.status()));
    }
    resp.text().await.map_err(|e| e.to_string())
}

/// Перевіряє, чи є нова версія. Повертає номер версії або null.
#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<String>, String> {
    let upd = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    Ok(upd.map(|u| u.version))
}

/// Завантажує і ставить оновлення, потім перезапускає програму.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let upd = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    if let Some(u) = upd {
        u.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
        app.restart();
    }
    Ok(())
}

#[tauri::command]
fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// Вибір папки або файлу на компі для посилання.
#[tauri::command]
async fn pick_path(app: AppHandle, folder: bool) -> Result<Option<String>, String> {
    let d = app.dialog().file().set_title(if folder { "Вибери папку" } else { "Вибери файл" });
    let picked = if folder { d.blocking_pick_folder() } else { d.blocking_pick_file() };
    match picked {
        Some(fp) => Ok(Some(fp.into_path().map_err(|e| e.to_string())?.to_string_lossy().into_owned())),
        None => Ok(None),
    }
}

/// Відкриває локальну папку чи файл у Провіднику / програмі за замовчуванням.
#[tauri::command]
fn open_local(app: AppHandle, path: String) -> Result<(), String> {
    if !PathBuf::from(&path).exists() {
        return Err("Такої папки чи файлу вже немає".into());
    }
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/* ---------- Google Календар напряму (OAuth для програми на компі) ---------- */
use std::sync::Mutex;
use tauri_plugin_http::reqwest;

static G_TOKEN: Mutex<Option<(String, std::time::Instant)>> = Mutex::new(None);
const G_SCOPE: &str = "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly";

fn google_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_dir(app)?.join("google.json"))
}

fn form_body(pairs: &[(&str, &str)]) -> Result<String, String> {
    let u = reqwest::Url::parse_with_params("http://x/", pairs).map_err(|e| e.to_string())?;
    Ok(u.query().unwrap_or("").to_string())
}

async fn token_request(pairs: &[(&str, &str)]) -> Result<serde_json::Value, String> {
    let resp = reqwest::Client::new()
        .post("https://oauth2.googleapis.com/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form_body(pairs)?)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let ok = resp.status().is_success();
    let txt = resp.text().await.map_err(|e| e.to_string())?;
    let v: serde_json::Value = serde_json::from_str(&txt).map_err(|e| e.to_string())?;
    if !ok {
        let err = v.get("error").and_then(|x| x.as_str()).unwrap_or("помилка");
        return Err(if err == "invalid_grant" { "relogin".into() } else { format!("Google: {}", err) });
    }
    Ok(v)
}

/// Вхід у Google: відкриває браузер, ловить відповідь на 127.0.0.1 і зберігає ключ доступу на компі.
#[tauri::command]
async fn google_login(app: AppHandle, client_id: String, client_secret: String) -> Result<(), String> {
    let (client_id, client_secret) = (client_id.trim().to_string(), client_secret.trim().to_string());
    if client_id.is_empty() || client_secret.is_empty() {
        return Err("Встав Client ID і Client secret".into());
    }
    let listener = std::net::TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://127.0.0.1:{}", port);
    let state = format!(
        "{:x}{:x}",
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0),
        std::process::id()
    );
    let url = reqwest::Url::parse_with_params(
        "https://accounts.google.com/o/oauth2/v2/auth",
        &[
            ("client_id", client_id.as_str()),
            ("redirect_uri", redirect.as_str()),
            ("response_type", "code"),
            ("scope", G_SCOPE),
            ("access_type", "offline"),
            ("prompt", "consent"),
            ("state", state.as_str()),
        ],
    )
    .map_err(|e| e.to_string())?;
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())?;

    let st = state.clone();
    let code = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        use std::io::{Read, Write};
        let started = std::time::Instant::now();
        loop {
            if started.elapsed().as_secs() > 300 {
                return Err("Час на вхід вийшов, спробуй ще раз".into());
            }
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_nonblocking(false);
                    let mut buf = [0u8; 4096];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]).to_string();
                    let path = req.split_whitespace().nth(1).unwrap_or("/").to_string();
                    let full = reqwest::Url::parse(&format!("http://127.0.0.1{}", path)).map_err(|e| e.to_string())?;
                    let q: std::collections::HashMap<String, String> = full.query_pairs().into_owned().collect();
                    if !q.contains_key("code") && !q.contains_key("error") {
                        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n");
                        continue;
                    }
                    let good = q.get("state") == Some(&st) && q.contains_key("code");
                    let msg = if good { "Готово! Хаб підключено до Google. Це вікно можна закрити й повернутися в хаб." } else { "Не вийшло підключити Google. Повернись у хаб і спробуй ще раз." };
                    let html = format!("<!doctype html><meta charset=utf-8><title>Мій хаб</title><body style=\"font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:90vh;background:#F4F2EE\"><h2>{}</h2></body>", msg);
                    let _ = stream.write_all(format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", html.len(), html).as_bytes());
                    if good {
                        return Ok(q["code"].clone());
                    }
                    return Err(format!("Google: {}", q.get("error").cloned().unwrap_or_else(|| "невірна відповідь".into())));
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(std::time::Duration::from_millis(150)),
                Err(e) => return Err(e.to_string()),
            }
        }
    })
    .await
    .map_err(|e| e.to_string())??;

    let v = token_request(&[
        ("code", code.as_str()),
        ("client_id", client_id.as_str()),
        ("client_secret", client_secret.as_str()),
        ("redirect_uri", redirect.as_str()),
        ("grant_type", "authorization_code"),
    ])
    .await?;
    let refresh = v.get("refresh_token").and_then(|x| x.as_str()).ok_or("Google не дав ключ доступу, спробуй ще раз")?;
    let saved = serde_json::json!({ "client_id": client_id, "client_secret": client_secret, "refresh_token": refresh });
    let dir = app_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(google_file(&app)?, saved.to_string()).map_err(|e| e.to_string())?;
    if let (Some(at), Some(exp)) = (v.get("access_token").and_then(|x| x.as_str()), v.get("expires_in").and_then(|x| x.as_u64())) {
        *G_TOKEN.lock().unwrap() = Some((at.to_string(), std::time::Instant::now() + std::time::Duration::from_secs(exp.saturating_sub(60))));
    }
    Ok(())
}

#[tauri::command]
fn google_status(app: AppHandle) -> bool {
    google_file(&app).map(|p| p.exists()).unwrap_or(false)
}

#[tauri::command]
fn google_logout(app: AppHandle) -> Result<(), String> {
    *G_TOKEN.lock().unwrap() = None;
    let p = google_file(&app)?;
    if p.exists() {
        fs::remove_file(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

async fn google_token(app: &AppHandle) -> Result<String, String> {
    if let Some((t, exp)) = G_TOKEN.lock().unwrap().clone() {
        if std::time::Instant::now() < exp {
            return Ok(t);
        }
    }
    let txt = fs::read_to_string(google_file(app)?).map_err(|_| "relogin".to_string())?;
    let g: serde_json::Value = serde_json::from_str(&txt).map_err(|_| "relogin".to_string())?;
    let s = |k: &str| g.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    let (cid, sec, rt) = (s("client_id"), s("client_secret"), s("refresh_token"));
    let v = token_request(&[("client_id", cid.as_str()), ("client_secret", sec.as_str()), ("refresh_token", rt.as_str()), ("grant_type", "refresh_token")]).await?;
    let at = v.get("access_token").and_then(|x| x.as_str()).ok_or("relogin")?.to_string();
    let exp = v.get("expires_in").and_then(|x| x.as_u64()).unwrap_or(3600);
    *G_TOKEN.lock().unwrap() = Some((at.clone(), std::time::Instant::now() + std::time::Duration::from_secs(exp.saturating_sub(60))));
    Ok(at)
}

/// Запит до Google Calendar API від імені користувача. Дозволено лише адреси calendar/v3.
#[tauri::command]
async fn google_api(app: AppHandle, method: String, url: String, body: Option<String>) -> Result<String, String> {
    if !url.starts_with("https://www.googleapis.com/calendar/v3/") {
        return Err("Дозволено лише Google Calendar".into());
    }
    let token = google_token(&app).await?;
    let m = match method.as_str() {
        "POST" => reqwest::Method::POST,
        "PATCH" => reqwest::Method::PATCH,
        "DELETE" => reqwest::Method::DELETE,
        _ => reqwest::Method::GET,
    };
    let mut rq = reqwest::Client::new().request(m, &url).bearer_auth(token);
    if let Some(b) = body {
        rq = rq.header("Content-Type", "application/json").body(b);
    }
    let resp = rq.send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    let txt = resp.text().await.map_err(|e| e.to_string())?;
    if status.as_u16() == 401 {
        *G_TOKEN.lock().unwrap() = None;
        return Err("relogin".into());
    }
    if !status.is_success() {
        return Err(format!("Google відповів {}: {}", status, txt.chars().take(300).collect::<String>()));
    }
    Ok(txt)
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.maximize();
        let _ = w.set_focus();
    }
}

/// Клік по значку в треї: сховати, якщо хаб на екрані, інакше показати.
fn toggle_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let visible = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
        if visible && w.is_focused().unwrap_or(false) {
            let _ = w.hide();
        } else {
            show_main(app);
        }
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Відкрити хаб", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Закрити хаб повністю", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::with_id("hub")
                .tooltip("Мій хаб")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "show" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                        toggle_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.maximize();
            }
            Ok(())
        })
        .on_window_event(|w, e| {
            // хрестик ховає хаб у трей, щоб його можна було швидко викликати знову
            if let WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![load_data, save_data, data_folder, fetch_ics, check_update, install_update, app_version, choose_data_folder, reset_data_folder, open_data_folder, pick_path, open_local, google_login, google_status, google_logout, google_api])
        .run(tauri::generate_context!())
        .expect("error while running hub");
}
