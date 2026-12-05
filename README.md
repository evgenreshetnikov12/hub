# Хаб

Легка програма для Windows: сфери життя, задачі, нотатки, стікери, корисні посилання, тиждень з Google Календаря і погода.

- Зроблено на Tauri 2 (використовує вбудований у Windows WebView2).
- Дані лежать у `%APPDATA%\ua.hub.desktop\hub-data.json` (попередня версія поруч як `hub-data.bak.json`).
- Кожен пуш у `main` збирає реліз `v<версія>` з інсталятором і `latest.json`; встановлена програма бачить нову версію й оновлюється кнопкою. Перед пушем треба підняти версію в `package.json`, `src-tauri/Cargo.toml` і `src-tauri/tauri.conf.json`. Потрібен секрет `TAURI_SIGNING_PRIVATE_KEY`.
- Інтерфейс — один файл `src/index.html`.
