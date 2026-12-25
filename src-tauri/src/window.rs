use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::state::AppState;
use crate::watcher::WatcherManager;

pub fn create_document_window(
    app: &AppHandle,
    label: &str,
    title: &str,
    initial_path: Option<&str>,
) -> tauri::Result<WebviewWindow> {
    let url = match initial_path {
        Some(path) if !path.is_empty() => {
            let encoded =
                percent_encoding::utf8_percent_encode(path, percent_encoding::NON_ALPHANUMERIC);
            WebviewUrl::App(format!("index.html?file={encoded}").into())
        }
        _ => WebviewUrl::App("index.html".into()),
    };

    let builder = WebviewWindowBuilder::new(app, label, url)
        .title(title)
        .inner_size(1120.0, 760.0)
        .min_inner_size(680.0, 480.0)
        .center();

    #[cfg(target_os = "macos")]
    let builder = builder
        .decorations(true)
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);

    #[cfg(not(target_os = "macos"))]
    let builder = builder.decorations(false);

    let win = builder.build()?;
    let app_handle = app.clone();
    let label_owned = label.to_string();
    win.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            app_handle
                .state::<WatcherManager>()
                .unwatch_window(&label_owned);
        }
    });

    Ok(win)
}

// Must be `async` so Windows WebView2 window creation runs off the main UI thread
// and does not deadlock the Win32 message loop.
#[tauri::command]
pub async fn open_new_window(
    app: AppHandle,
    state: State<'_, AppState>,
    path: Option<String>,
) -> Result<String, String> {
    if let Some(ref p) = path {
        if !p.is_empty() && !state.is_path_authorized(std::path::Path::new(p)) {
            return Err("Access denied: file path is outside authorized scope".to_string());
        }
    }

    let label = state.next_window_label();
    let title = path
        .as_deref()
        .and_then(|p| std::path::Path::new(p).file_name())
        .and_then(|n| n.to_str())
        .map(|name| format!("{name} — Taut"))
        .unwrap_or_else(|| "Untitled — Taut".to_string());

    create_document_window(&app, &label, &title, path.as_deref())
        .map_err(|e| format!("Failed to create window: {e}"))?;

    Ok(label)
}

#[tauri::command]
pub fn get_platform() -> &'static str {
    if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "windows") {
        "windows"
    } else {
        "linux"
    }
}

#[tauri::command]
pub fn get_pending_open_files(state: State<'_, AppState>) -> Vec<String> {
    state.take_pending_open_files()
}
