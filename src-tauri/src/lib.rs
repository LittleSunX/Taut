mod commands;
mod menu;
mod protocol;
mod state;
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
                "md" | "markdown" | "mdown"
            )
        })
        .unwrap_or(false)
}

fn collect_markdown_args<'a, I>(args: I) -> Vec<String>
where
    I: IntoIterator<Item = &'a String>,
{
    args.into_iter()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .filter(|arg| is_markdown_file(Path::new(arg)))
        .cloned()
        .collect()
}

fn enqueue_and_emit_files(app: &tauri::AppHandle, paths: Vec<String>) {
    let state = app.state::<AppState>();
    let main_window = app.get_webview_window("main");

    for path in paths {
        let p = Path::new(&path);
        if state.authorize_file(p).is_ok() {
            if let Some(parent) = p.parent() {
                let _ = state.register_asset_root(parent);
            }
            if let Some(ref main) = main_window {
                let _ = main.emit("app:open-file-from-os", serde_json::json!({ "path": path }));
            } else {
                state.push_pending_open_file(path);
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState::new();
    let initial_args: Vec<String> = std::env::args().collect();
    for path in collect_markdown_args(&initial_args) {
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
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
        let files = collect_markdown_args(&args);
        if !files.is_empty() {
            enqueue_and_emit_files(app, files);
        }
        if let Some(main_window) = app.get_webview_window("main") {
            let _ = main_window.unminimize();
            let _ = main_window.set_focus();
        }
    }));

    let app = builder
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_filter(|label| label == "main")
                .build(),
        )
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .register_asynchronous_uri_scheme_protocol(
            protocol::ASSET_SCHEME,
            |ctx, request, responder| {
                protocol::handle_asset_request(ctx.app_handle().clone(), request, responder);
            },
        )
        .invoke_handler(tauri::generate_handler![
            window::open_new_window,
            window::get_platform,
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
            commands::workspace_ops::create_file,
            commands::workspace_ops::create_dir,
            commands::workspace_ops::rename_entry,
            commands::workspace_ops::move_entry,
            commands::workspace_ops::delete_entry,
            commands::workspace_ops::reveal_in_explorer,
            commands::image_ops::save_pasted_image,
            commands::theme_ops::list_user_themes,
            commands::theme_ops::read_theme_css,
            commands::theme_ops::open_themes_dir,
            commands::search_ops::search_workspace,
            commands::export_ops::pick_export_file_dialog,
            commands::export_ops::export_html,
            commands::export_ops::detect_pandoc,
            commands::export_ops::export_with_pandoc,
            commands::spike_ops::init_spike_asset_demo,
            commands::spike_ops::get_pending_open_files,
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
