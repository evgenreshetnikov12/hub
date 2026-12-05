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
    fs::read_to_string(path).map_err(|e| e.to_string())
}

/// Записує дані атомарно: спершу у тимчасовий файл, потім заміна. Попередня версія лишається як .bak
#[tauri::command]
fn save_data(app: AppHandle, data: String) -> Result<String, String> {
    serde_json::from_str::<serde_json::Value>(&data).map_err(|e| e.to_string())?;
    let dir = data_dir(&app)?;
    let path = dir.join(FILE);
    let tmp = dir.join("hub-data.json.tmp");
    fs::write(&tmp, data.as_bytes()).map_err(|e| e.to_string())?;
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
        .invoke_handler(tauri::generate_handler![load_data, save_data, data_folder, fetch_ics, check_update, install_update, app_version, choose_data_folder, reset_data_folder, open_data_folder, pick_path, open_local])
        .run(tauri::generate_context!())
        .expect("error while running hub");
}
