mod commands;
mod error;
mod menu;
mod protocol;
mod state;
mod sync_ext;
mod watcher;
mod window;

use std::path::Path;
use tauri::{Emitter, Manager};

use crate::state::AppState;
use crate::watcher::WatcherManager;

fn is_markdown_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| {
            matches!(
                ext.to_ascii_lowercase().as_str(),
                "md" | "markdown" | "mdown" | "mkd"
            )
        })
        .unwrap_or(false)
}

fn collect_markdown_args<'a, I>(args: I, cwd: Option<&Path>) -> Vec<String>
where
    I: IntoIterator<Item = &'a String>,
{
    args.into_iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .filter_map(|arg| {
            let p = Path::new(arg);
            if !is_markdown_file(p) {
                return None;
            }
            if p.is_relative() {
                if let Some(base) = cwd {
                    return Some(base.join(p).to_string_lossy().to_string());
                }
            }
            Some(arg.clone())
        })
        .collect()
}

fn find_target_window(app: &tauri::AppHandle) -> Option<tauri::WebviewWindow> {
    app.webview_windows()
        .values()
        .find(|w| w.is_focused().unwrap_or(false))
        .cloned()
        .or_else(|| app.get_webview_window("main"))
        .or_else(|| app.webview_windows().values().next().cloned())
}

fn enqueue_and_emit_files(app: &tauri::AppHandle, paths: Vec<String>) {
    let state = app.state::<AppState>();
    let target_window = find_target_window(app);

    for path in paths {
        let p = Path::new(&path);
        if state.authorize_file(p).is_ok() {
            if let Some(parent) = p.parent() {
                let _ = state.register_asset_root(parent);
            }
            if let Some(ref win) = target_window {
                let _ = win.emit("app:open-file-from-os", serde_json::json!({ "path": path }));
                let _ = win.unminimize();
                let _ = win.set_focus();
            } else {
                // All windows were closed (e.g. macOS resident app): spawn a fresh window asynchronously.
                let app_handle = app.clone();
                let open_path = path.clone();
                tauri::async_runtime::spawn(async move {
                    let app_state = app_handle.state::<AppState>();
                    let label = app_state.next_window_label();
                    let title = Path::new(&open_path)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|name| format!("{name} — Taut"))
                        .unwrap_or_else(|| "Untitled — Taut".to_string());
                    let _ = window::create_document_window(
                        &app_handle,
                        &label,
                        &title,
                        Some(&open_path),
                    );
                });
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState::new();
    let initial_args: Vec<String> = std::env::args().collect();
    let current_dir = std::env::current_dir().ok();
    for path in collect_markdown_args(&initial_args, current_dir.as_deref()) {
        let p = Path::new(&path);
        if app_state.authorize_file(p).is_ok() {
            if let Some(parent) = p.parent() {
                let _ = app_state.register_asset_root(parent);
            }
            app_state.push_pending_open_file(path);
        }
    }

    let builder = tauri::Builder::default()
        .manage(app_state)
        .manage(WatcherManager::new());

    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            let cwd_path = if cwd.is_empty() {
                None
            } else {
                Some(Path::new(&cwd))
            };
            let files = collect_markdown_args(&args, cwd_path);
            if !files.is_empty() {
                enqueue_and_emit_files(app, files);
                return;
            }
            if let Some(win) = find_target_window(app) {
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build());

    let app = builder
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_filter(|label| label == "main")
                .build(),
        )
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .register_asynchronous_uri_scheme_protocol(
            protocol::ASSET_SCHEME,
            |ctx, request, responder| {
                protocol::handle_asset_request(ctx.app_handle().clone(), request, responder);
            },
        )
        .invoke_handler(tauri::generate_handler![
            window::open_new_window,
            window::get_platform,
            window::get_pending_open_files,
            menu::set_app_locale,
            commands::fs_ops::pick_open_markdown_dialog,
            commands::fs_ops::pick_save_markdown_dialog,
            commands::fs_ops::confirm_unsaved_changes,
            commands::fs_ops::read_markdown,
            commands::fs_ops::save_markdown,
            commands::workspace_ops::pick_open_workspace_dialog,
            commands::workspace_ops::open_workspace,
            commands::workspace_ops::refresh_workspace_tree,
            commands::workspace_ops::watch_standalone_file,
            commands::workspace_ops::sync_watched_files,
            commands::workspace_ops::create_file,
            commands::workspace_ops::create_dir,
            commands::workspace_ops::rename_entry,
            commands::workspace_ops::move_entry,
            commands::workspace_ops::delete_entry,
            commands::workspace_ops::reveal_in_explorer,
            commands::recent_ops::get_recent_items,
            commands::recent_ops::clear_recent_items,
            commands::recent_ops::authorize_recent_file,
            commands::recent_ops::authorize_recent_workspace,
            commands::image_ops::save_pasted_image,
            commands::image_ops::scan_unused_images,
            commands::image_ops::trash_unused_images,
            commands::image_ops::reveal_local_image,
            commands::image_ops::trash_local_image,
            commands::theme_ops::list_user_themes,
            commands::theme_ops::read_theme_css,
            commands::theme_ops::open_themes_dir,
            commands::search_ops::search_workspace,
            commands::export_ops::pick_export_file_dialog,
            commands::export_ops::export_html,
            commands::export_ops::detect_pandoc,
            commands::export_ops::export_with_pandoc,
            commands::export_ops::pick_import_file_dialog,
            commands::export_ops::import_with_pandoc,
            commands::pdf_ops::export_native_pdf,
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                let native_menu = menu::build_native_menu(app.handle(), "en")?;
                app.set_menu(native_menu)?;
            }

            app.on_menu_event(|app_handle, event| {
                menu::handle_menu_event(app_handle, event.id().as_ref());
            });

            window::create_document_window(app.handle(), "main", "Untitled — Taut", None)?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Taut application");

    app.run(|_app_handle, _event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = _event {
            let paths = urls
                .into_iter()
                .filter_map(|u| u.to_file_path().ok())
                .filter(|p| is_markdown_file(p))
                .map(|p| p.to_string_lossy().to_string())
                .collect::<Vec<_>>();
            if !paths.is_empty() {
                enqueue_and_emit_files(_app_handle, paths);
            }
        }
    });
}
