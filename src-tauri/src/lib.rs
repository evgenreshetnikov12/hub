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

/// Ярлики й файли з робочого столу (свого і загального). Вікно вибору файлу Windows підміняє ярлик програмою, тому даємо вибрати зі списку.
#[tauri::command]
fn desktop_items(app: AppHandle) -> Vec<String> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Ok(d) = app.path().desktop_dir() { dirs.push(d); }
    if let Ok(p) = std::env::var("PUBLIC") { dirs.push(PathBuf::from(p).join("Desktop")); }
    let mut out = Vec::new();
    for d in dirs {
        if let Ok(rd) = fs::read_dir(&d) {
            for e in rd.flatten() {
                let p = e.path();
                let name = p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
                if name == "desktop.ini" || name.starts_with('.') || name.starts_with('~') { continue; }
                out.push(p.to_string_lossy().into_owned());
            }
        }
    }
    out.sort_by_key(|x| x.to_lowercase());
    out
}

/// Відкриває локальну папку чи файл у Провіднику / програмі за замовчуванням.
#[tauri::command]
fn open_local(app: AppHandle, path: String) -> Result<(), String> {
    if !PathBuf::from(&path).exists() {
        return Err("Такої папки чи файлу вже немає".into());
    }
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

/// Читає картинку з компа (перетягнута на полотно) і віддає data:URL. До 25 МБ.
#[tauri::command]
fn read_image(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        _ => return Err("Це не картинка".into()),
    };
    let meta = std::fs::metadata(&p).map_err(|e| e.to_string())?;
    if meta.len() > 25 * 1024 * 1024 {
        return Err("Картинка завелика".into());
    }
    let bytes = std::fs::read(&p).map_err(|e| e.to_string())?;
    Ok(format!("data:{};base64,{}", mime, b64(&bytes)))
}

fn b64(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

/* ---------- Google Календар напряму (OAuth для програми на компі) ---------- */
use std::sync::Mutex;
use tauri_plugin_http::reqwest;

static G_TOKEN: Mutex<Vec<(String, String, std::time::Instant)>> = Mutex::new(Vec::new()); // (акаунт, токен, до коли)

/// google.json: { client_id, client_secret, accounts: [{ id, refresh_token }] }. Старий формат з одним refresh_token теж читаємо.
fn google_read(app: &AppHandle) -> serde_json::Value {
    let mut g: serde_json::Value = google_file(app)
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    if g.get("accounts").is_none() {
        let rt = g.get("refresh_token").cloned();
        g["accounts"] = match rt {
            Some(r) => serde_json::json!([{ "id": "a1", "refresh_token": r }]),
            None => serde_json::json!([]),
        };
    }
    g
}

fn google_write(app: &AppHandle, g: &serde_json::Value) -> Result<(), String> {
    let dir = app_dir(app)?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(google_file(app)?, g.to_string()).map_err(|e| e.to_string())
}

fn cache_token(acc: &str, at: &str, exp: u64) {
    let mut c = G_TOKEN.lock().unwrap();
    c.retain(|x| x.0 != acc);
    c.push((acc.to_string(), at.to_string(), std::time::Instant::now() + std::time::Duration::from_secs(exp.saturating_sub(60))));
}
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
async fn google_login(app: AppHandle, client_id: Option<String>, client_secret: Option<String>) -> Result<String, String> {
    let saved = google_read(&app);
    let pick = |given: Option<String>, key: &str| -> String {
        let g = given.unwrap_or_default().trim().to_string();
        if g.is_empty() { saved.get(key).and_then(|x| x.as_str()).unwrap_or("").to_string() } else { g }
    };
    let (client_id, client_secret) = (pick(client_id, "client_id"), pick(client_secret, "client_secret"));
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
            ("prompt", "consent select_account"),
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
    let refresh = v.get("refresh_token").and_then(|x| x.as_str()).ok_or("Google не дав ключ доступу, спробуй ще раз")?.to_string();
    let mut g = google_read(&app);
    let acc = format!("a{:x}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0));
    g["client_id"] = serde_json::json!(client_id);
    g["client_secret"] = serde_json::json!(client_secret);
    if let Some(o) = g.as_object_mut() { o.remove("refresh_token"); }
    g["accounts"].as_array_mut().ok_or("bad google.json")?.push(serde_json::json!({ "id": acc, "refresh_token": refresh }));
    google_write(&app, &g)?;
    if let (Some(at), Some(exp)) = (v.get("access_token").and_then(|x| x.as_str()), v.get("expires_in").and_then(|x| x.as_u64())) {
        cache_token(&acc, at, exp);
    }
    Ok(acc)
}

/// Список підключених Google-акаунтів (їхні внутрішні id) і чи збережено Client ID.
#[tauri::command]
fn google_status(app: AppHandle) -> serde_json::Value {
    let g = google_read(&app);
    let ids: Vec<String> = g["accounts"].as_array().map(|a| a.iter().filter_map(|x| x.get("id").and_then(|i| i.as_str()).map(String::from)).collect()).unwrap_or_default();
    serde_json::json!({ "accounts": ids, "hasClient": g.get("client_id").and_then(|x| x.as_str()).map(|x| !x.is_empty()).unwrap_or(false) })
}

/// Відключити один акаунт (або всі, якщо account не вказано).
#[tauri::command]
fn google_logout(app: AppHandle, account: Option<String>) -> Result<(), String> {
    let mut g = google_read(&app);
    match account {
        Some(acc) => {
            G_TOKEN.lock().unwrap().retain(|x| x.0 != acc);
            if let Some(a) = g["accounts"].as_array_mut() { a.retain(|x| x.get("id").and_then(|i| i.as_str()) != Some(acc.as_str())); }
            google_write(&app, &g)
        }
        None => {
            G_TOKEN.lock().unwrap().clear();
            let p = google_file(&app)?;
            if p.exists() { fs::remove_file(p).map_err(|e| e.to_string())?; }
            Ok(())
        }
    }
}

async fn google_token(app: &AppHandle, acc: &str) -> Result<String, String> {
    let cached = {
        let c = G_TOKEN.lock().unwrap();
        c.iter().find(|x| x.0 == acc && std::time::Instant::now() < x.2).map(|x| x.1.clone())
    };
    if let Some(t) = cached {
        return Ok(t);
    }
    let g = google_read(app);
    let s = |k: &str| g.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
    let (cid, sec) = (s("client_id"), s("client_secret"));
    let rt = g["accounts"].as_array().and_then(|a| a.iter().find(|x| x.get("id").and_then(|i| i.as_str()) == Some(acc)))
        .and_then(|x| x.get("refresh_token")).and_then(|x| x.as_str()).ok_or("relogin")?.to_string();
    let v = token_request(&[("client_id", cid.as_str()), ("client_secret", sec.as_str()), ("refresh_token", rt.as_str()), ("grant_type", "refresh_token")]).await?;
    let at = v.get("access_token").and_then(|x| x.as_str()).ok_or("relogin")?.to_string();
    cache_token(acc, &at, v.get("expires_in").and_then(|x| x.as_u64()).unwrap_or(3600));
    Ok(at)
}

/// Запит до Google Calendar API від імені користувача. Дозволено лише адреси calendar/v3.
#[tauri::command]
async fn google_api(app: AppHandle, account: String, method: String, url: String, body: Option<String>) -> Result<String, String> {
    if !url.starts_with("https://www.googleapis.com/calendar/v3/") {
        return Err("Дозволено лише Google Calendar".into());
    }
    let token = google_token(&app, &account).await?;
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
        G_TOKEN.lock().unwrap().retain(|x| x.0 != account);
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


/* ---------- Помодоро: будильник у фоні (працює, навіть коли хаб схований) ---------- */
static POMO_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

#[tauri::command]
fn pomo_alarm(app: AppHandle, secs: u64, title: String, body: String) -> u64 {
    use std::sync::atomic::Ordering;
    let g = POMO_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    if secs > 0 {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(secs));
            if POMO_GEN.load(Ordering::SeqCst) != g {
                return;
            }
            show_toast(&app, &title, &body);
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
                let _ = w.request_user_attention(Some(tauri::UserAttentionType::Critical));
                let _ = tauri::Emitter::emit(&w, "pomo-done", g);
            }
        });
    }
    g
}

fn show_toast(app: &AppHandle, title: &str, body: &str) {
    use tauri_plugin_notification::NotificationExt;
    if title.is_empty() {
        return;
    }
    let _ = app.notification().builder().title(title).body(body).show();
}

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) {
    show_toast(&app, &title, &body);
}

/* ---------- Облік часу в програмах (тільки назва програми і секунди, локально) ---------- */
static USAGE: Mutex<Option<serde_json::Value>> = Mutex::new(None);
const TICK: u64 = 5;
const IDLE_MAX: u64 = 180;

fn usage_path(app: &AppHandle) -> Option<PathBuf> {
    app_dir(app).ok().map(|d| d.join("usage.json"))
}

fn usage_save(app: &AppHandle) {
    let Some(p) = usage_path(app) else { return };
    let txt = match USAGE.lock() {
        Ok(g) => match g.as_ref() {
            Some(v) => v.to_string(),
            None => return,
        },
        Err(_) => return,
    };
    let tmp = p.with_extension("tmp");
    if fs::write(&tmp, txt).is_ok() {
        let _ = fs::rename(&tmp, &p);
    }
}

#[cfg(windows)]
fn fg_exe() -> Option<String> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};
    unsafe {
        let h = GetForegroundWindow();
        if h.is_null() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, &mut pid);
        if pid == 0 {
            return None;
        }
        let ph = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if ph.is_null() {
            return None;
        }
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(ph, PROCESS_NAME_WIN32, buf.as_mut_ptr(), &mut len);
        CloseHandle(ph);
        if ok == 0 {
            return None;
        }
        let path = String::from_utf16_lossy(&buf[..len as usize]);
        let name = path.rsplit('\\').next()?.to_string();
        let low = name.to_lowercase();
        Some(if low.ends_with(".exe") { name[..name.len() - 4].to_string() } else { name })
    }
}
#[cfg(not(windows))]
fn fg_exe() -> Option<String> {
    None
}

#[cfg(windows)]
fn idle_secs() -> u64 {
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    unsafe {
        let mut li = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        if GetLastInputInfo(&mut li) == 0 {
            return 0;
        }
        (GetTickCount().wrapping_sub(li.dwTime) / 1000) as u64
    }
}
#[cfg(not(windows))]
fn idle_secs() -> u64 {
    0
}

#[cfg(windows)]
fn today_key() -> String {
    use windows_sys::Win32::Foundation::SYSTEMTIME;
    use windows_sys::Win32::System::SystemInformation::GetLocalTime;
    unsafe {
        let mut t: SYSTEMTIME = std::mem::zeroed();
        GetLocalTime(&mut t);
        format!("{:04}-{:02}-{:02}", t.wYear, t.wMonth, t.wDay)
    }
}
#[cfg(not(windows))]
fn today_key() -> String {
    "1970-01-01".into()
}

fn usage_start(app: AppHandle) {
    let init = usage_path(&app)
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .filter(|v| v.is_object())
        .unwrap_or_else(|| serde_json::json!({ "enabled": true, "days": {} }));
    if let Ok(mut g) = USAGE.lock() {
        *g = Some(init);
    }
    std::thread::spawn(move || {
        let mut n: u64 = 0;
        loop {
            std::thread::sleep(std::time::Duration::from_secs(TICK));
            n += 1;
            let on = USAGE.lock().ok().and_then(|g| g.as_ref().and_then(|v| v["enabled"].as_bool())).unwrap_or(true);
            if on && idle_secs() < IDLE_MAX {
                if let Some(exe) = fg_exe() {
                    let day = today_key();
                    if let Ok(mut g) = USAGE.lock() {
                        if let Some(v) = g.as_mut() {
                            if !v["days"].is_object() {
                                v["days"] = serde_json::json!({});
                            }
                            let days = v["days"].as_object_mut().unwrap();
                            let d = days.entry(day).or_insert_with(|| serde_json::json!({}));
                            let cur = d[&exe].as_u64().unwrap_or(0);
                            d[&exe] = serde_json::json!(cur + TICK);
                            // зберігаємо не більше ~120 днів
                            if days.len() > 120 {
                                let mut keys: Vec<String> = days.keys().cloned().collect();
                                keys.sort();
                                for k in keys.iter().take(days.len() - 120) {
                                    days.remove(k);
                                }
                            }
                        }
                    }
                }
            }
            if n % 12 == 0 {
                usage_save(&app);
            }
        }
    });
}

#[tauri::command]
fn usage_get() -> serde_json::Value {
    let mut v = USAGE.lock().ok().and_then(|g| g.clone()).unwrap_or(serde_json::json!({ "enabled": true, "days": {} }));
    v["today"] = serde_json::json!(today_key());
    v
}

#[tauri::command]
fn usage_enable(app: AppHandle, on: bool) {
    if let Ok(mut g) = USAGE.lock() {
        if let Some(v) = g.as_mut() {
            v["enabled"] = serde_json::json!(on);
        }
    }
    usage_save(&app);
}

#[tauri::command]
fn usage_clear(app: AppHandle) {
    if let Ok(mut g) = USAGE.lock() {
        if let Some(v) = g.as_mut() {
            v["days"] = serde_json::json!({});
        }
    }
    usage_save(&app);
}

/// Відкріплений стікер: окреме маленьке вікно без рамки, завжди поверх інших програм.
#[tauri::command]
async fn stk_float(app: AppHandle, id: String, x: Option<f64>, y: Option<f64>, w: f64, h: f64) -> Result<(), String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err("bad id".into());
    }
    let label = format!("stk-{id}");
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }
    let mut b = tauri::WebviewWindowBuilder::new(&app, &label, tauri::WebviewUrl::App("sticker.html".into()))
        .title("Стікер")
        .inner_size(w.clamp(170.0, 1200.0), h.clamp(130.0, 1000.0))
        .min_inner_size(170.0, 130.0)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(true)
        .shadow(true);
    // ставимо на старе місце, лише якщо воно ще на одному з екранів
    if let (Some(x), Some(y)) = (x, y) {
        let ok = app.available_monitors().map(|ms| ms.iter().any(|m| {
            let f = m.scale_factor();
            let (mx, my) = (m.position().x as f64 / f, m.position().y as f64 / f);
            let (mw, mh) = (m.size().width as f64 / f, m.size().height as f64 / f);
            x + 40.0 >= mx && x + 40.0 <= mx + mw && y + 10.0 >= my && y + 10.0 <= my + mh
        })).unwrap_or(false);
        if ok {
            b = b.position(x, y);
        } else {
            b = b.center();
        }
    } else {
        b = b.center();
    }
    b.build().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn stk_close(app: AppHandle, id: String) {
    if let Some(w) = app.get_webview_window(&format!("stk-{id}")) {
        let _ = w.destroy();
    }
}

// ---------------------------------------------------------------- Голос (голосове керування, папка voice/ у репо)
// Файли вшиті в програму; при запуску кладуться в службову папку хаба\voice.
// Сам Голос — окремий процес Python (faster-whisper), слухає 127.0.0.1:47651 для команди «quit».
const VOICE_PORT: u16 = 47651;
const VOICE_PY: &str = include_str!("../../voice/voice.py");
const VOICE_REQ: &str = include_str!("../../voice/requirements.txt");
const VOICE_CMDS: &str = include_str!("../../voice/commands.json");
const VOICE_README: &str = include_str!("../../voice/README.md");
const VOICE_START: &str = include_str!("../../voice/Запустити голос.cmd");
const VOICE_BRAIN: &str = include_str!("../../voice/brain.py");
const VOICE_AI_SETUP: &str = include_str!("../../voice/ai-setup.cmd");
const VOICE_HUB_PORT: u16 = 47652;

fn voice_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app_dir(app)?.join("voice");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let put = |name: &str, body: &str, keep: bool| -> Result<(), String> {
        let p = dir.join(name);
        if keep && p.exists() {
            return Ok(());
        }
        if fs::read_to_string(&p).map(|t| t == body).unwrap_or(false) {
            return Ok(());
        }
        fs::write(&p, body).map_err(|e| e.to_string())
    };
    put("voice.py", VOICE_PY, false)?;
    put("requirements.txt", VOICE_REQ, false)?;
    put("README.md", VOICE_README, false)?;
    put("start.cmd", VOICE_START, false)?;
    put("brain.py", VOICE_BRAIN, false)?;
    put("ai-setup.cmd", VOICE_AI_SETUP, false)?;
    // свої команди користувача не перезаписуємо
    put("commands.json", VOICE_CMDS, true)?;
    Ok(dir)
}

fn voice_running() -> bool {
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], VOICE_PORT));
    std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(250)).is_ok()
}

#[tauri::command]
fn voice_status(app: AppHandle) -> serde_json::Value {
    let installed = app_dir(&app).map(|d| d.join("voice").join(".venv").join("Scripts").join("pythonw.exe").exists()).unwrap_or(false);
    serde_json::json!({ "running": voice_running(), "installed": installed })
}

/// Запускає Голос. Повертає "running", "started" або "installing" (перший раз — видно вікно встановлення).
#[tauri::command]
fn voice_start(app: AppHandle) -> Result<String, String> {
    if voice_running() {
        return Ok("running".into());
    }
    let dir = voice_dir(&app)?;
    let pyw = dir.join(".venv").join("Scripts").join("pythonw.exe");
    let mut cmd;
    let state;
    if pyw.exists() {
        cmd = std::process::Command::new(&pyw);
        cmd.arg(dir.join("voice.py"));
        state = "started";
    } else {
        cmd = std::process::Command::new("cmd");
        cmd.arg("/c").arg(dir.join("start.cmd"));
        state = "installing";
    }
    cmd.current_dir(&dir);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        cmd.creation_flags(if state == "installing" { CREATE_NEW_CONSOLE } else { DETACHED_PROCESS });
    }
    cmd.spawn().map_err(|e| e.to_string())?;
    Ok(state.into())
}

#[tauri::command]
fn voice_stop() -> Result<(), String> {
    use std::io::Write;
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], VOICE_PORT));
    let mut s = std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(500)).map_err(|_| "Голос уже вимкнено".to_string())?;
    s.write_all(b"quit").map_err(|e| e.to_string())
}

/// Відкриває commands.json (свої фрази, програми, сайти).
#[tauri::command]
fn voice_commands(app: AppHandle) -> Result<(), String> {
    let p = voice_dir(&app)?.join("commands.json");
    app.opener().open_path(p.to_string_lossy().to_string(), None::<&str>).map_err(|e| e.to_string())
}

/// Хаб записує для Голосу назви сфер (щоб ШІ знав, куди класти задачі).
#[tauri::command]
fn voice_context(app: AppHandle, ctx: String) -> Result<(), String> {
    let p = voice_dir(&app)?.join("hub-context.json");
    if fs::read_to_string(&p).map(|t| t == ctx).unwrap_or(false) {
        return Ok(());
    }
    fs::write(p, ctx).map_err(|e| e.to_string())
}

/// Відкриває вікно встановлення ШІ (Ollama + українська модель).
#[tauri::command]
fn voice_setup_ai(app: AppHandle) -> Result<(), String> {
    let dir = voice_dir(&app)?;
    let mut cmd = std::process::Command::new("cmd");
    cmd.arg("/c").arg(dir.join("ai-setup.cmd")).current_dir(&dir);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0000_0010);
    }
    cmd.spawn().map_err(|e| e.to_string())?;
    Ok(())
}

/// Голос надсилає сюди рядок JSON {kind: task|note|sticker, text, sphere, today}; передаємо його у вікно хаба.
fn voice_listen(app: AppHandle) {
    use std::io::Read;
    use tauri::Emitter;
    std::thread::spawn(move || {
        let Ok(l) = std::net::TcpListener::bind(("127.0.0.1", VOICE_HUB_PORT)) else { return };
        for conn in l.incoming().flatten() {
            let _ = conn.set_read_timeout(Some(std::time::Duration::from_secs(2)));
            let mut buf = Vec::new();
            let _ = conn.take(64 * 1024).read_to_end(&mut buf);
            let text = String::from_utf8_lossy(&buf).trim().to_string();
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
                let _ = app.emit_to("main", "voice-hub", v);
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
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
                    "quit" => {
                        usage_save(app);
                        app.exit(0)
                    }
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
            usage_start(app.handle().clone());
            voice_listen(app.handle().clone());
            Ok(())
        })
        .on_window_event(|w, e| {
            // хрестик ховає хаб у трей, щоб його можна було швидко викликати знову
            if let WindowEvent::CloseRequested { api, .. } = e {
                if w.label() != "main" {
                    return;
                }
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![load_data, save_data, data_folder, fetch_ics, check_update, install_update, app_version, choose_data_folder, reset_data_folder, open_data_folder, pick_path, open_local, desktop_items, google_login, google_status, google_logout, google_api, pomo_alarm, notify, usage_get, usage_enable, usage_clear, read_image, stk_float, stk_close, voice_status, voice_start, voice_stop, voice_commands, voice_context, voice_setup_ai])
        .run(tauri::generate_context!())
        .expect("error while running hub");
}
