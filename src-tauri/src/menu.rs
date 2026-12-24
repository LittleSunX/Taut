#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::state::AppState;
use crate::window::create_document_window;

pub const MENU_NEW_WINDOW: &str = "file.new_window";

#[cfg(target_os = "macos")]
pub const MENU_PREFERENCES: &str = "app.preferences";
#[cfg(target_os = "macos")]
pub const MENU_NEW_FILE: &str = "file.new";
#[cfg(target_os = "macos")]
pub const MENU_OPEN_FILE: &str = "file.open";
#[cfg(target_os = "macos")]
pub const MENU_OPEN_FOLDER: &str = "file.open_folder";
#[cfg(target_os = "macos")]
pub const MENU_SAVE_FILE: &str = "file.save";
#[cfg(target_os = "macos")]
pub const MENU_SAVE_AS: &str = "file.save_as";
#[cfg(target_os = "macos")]
pub const MENU_EXPORT_HTML: &str = "file.export_html";
#[cfg(target_os = "macos")]
pub const MENU_EXPORT_PDF: &str = "file.export_pdf";
#[cfg(target_os = "macos")]
pub const MENU_EXPORT_DOCX: &str = "file.export_docx";
#[cfg(target_os = "macos")]
pub const MENU_EXPORT_EPUB: &str = "file.export_epub";
#[cfg(target_os = "macos")]
pub const MENU_FIND: &str = "edit.find";
#[cfg(target_os = "macos")]
pub const MENU_REPLACE: &str = "edit.replace";
#[cfg(target_os = "macos")]
pub const MENU_SEARCH_WORKSPACE: &str = "edit.search_workspace";
#[cfg(target_os = "macos")]
pub const MENU_TOGGLE_SIDEBAR: &str = "view.toggle_sidebar";
#[cfg(target_os = "macos")]
pub const MENU_TOGGLE_SOURCE: &str = "view.toggle_source";
#[cfg(target_os = "macos")]
pub const MENU_TOGGLE_FOCUS: &str = "view.toggle_focus";
#[cfg(target_os = "macos")]
pub const MENU_TOGGLE_TYPEWRITER: &str = "view.toggle_typewriter";

#[cfg(target_os = "macos")]
pub fn build_native_menu(app: &AppHandle<Wry>, locale: &str) -> tauri::Result<Menu<Wry>> {
    let is_zh = locale.to_ascii_lowercase().starts_with("zh");

    let file_menu = SubmenuBuilder::new(app, if is_zh { "文件" } else { "File" })
        .item(
            &MenuItemBuilder::with_id(MENU_NEW_FILE, if is_zh { "新建" } else { "New" })
                .accelerator("CmdOrCtrl+N")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_NEW_WINDOW,
                if is_zh { "新建窗口" } else { "New Window" },
            )
            .accelerator("CmdOrCtrl+Shift+N")
            .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(MENU_OPEN_FILE, if is_zh { "打开…" } else { "Open…" })
                .accelerator("CmdOrCtrl+O")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_OPEN_FOLDER,
                if is_zh {
                    "打开文件夹…"
                } else {
                    "Open Folder…"
                },
            )
            .accelerator("CmdOrCtrl+Shift+O")
            .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(MENU_SAVE_FILE, if is_zh { "保存" } else { "Save" })
                .accelerator("CmdOrCtrl+S")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_SAVE_AS, if is_zh { "另存为…" } else { "Save As…" })
                .accelerator("CmdOrCtrl+Shift+S")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(
                MENU_EXPORT_HTML,
                if is_zh {
                    "导出 HTML…"
                } else {
                    "Export HTML…"
                },
            )
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_EXPORT_PDF,
                if is_zh {
                    "打印 / 导出 PDF…"
                } else {
                    "Print / Export PDF…"
                },
            )
            .accelerator("CmdOrCtrl+P")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_EXPORT_DOCX,
                if is_zh {
                    "导出 Word (.docx)…"
                } else {
                    "Export Word (.docx)…"
                },
            )
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_EXPORT_EPUB,
                if is_zh {
                    "导出 EPUB…"
                } else {
                    "Export EPUB…"
                },
            )
            .build(app)?,
        )
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, if is_zh { "编辑" } else { "Edit" })
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .separator()
        .item(
            &MenuItemBuilder::with_id(MENU_FIND, if is_zh { "查找" } else { "Find" })
                .accelerator("CmdOrCtrl+F")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_REPLACE, if is_zh { "替换" } else { "Replace" })
                .accelerator("CmdOrCtrl+H")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_SEARCH_WORKSPACE,
                if is_zh {
                    "在工作区中搜索"
                } else {
                    "Search in Workspace"
                },
            )
            .accelerator("CmdOrCtrl+Shift+F")
            .build(app)?,
        )
        .build()?;

    let view_menu = SubmenuBuilder::new(app, if is_zh { "视图" } else { "View" })
        .item(
            &MenuItemBuilder::with_id(
                MENU_TOGGLE_SIDEBAR,
                if is_zh {
                    "切换侧边栏"
                } else {
                    "Toggle Sidebar"
                },
            )
            .accelerator("CmdOrCtrl+Shift+L")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_TOGGLE_SOURCE,
                if is_zh {
                    "源代码模式"
                } else {
                    "Source Code Mode"
                },
            )
            .accelerator("CmdOrCtrl+/")
            .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(
                MENU_TOGGLE_FOCUS,
                if is_zh { "专注模式" } else { "Focus Mode" },
            )
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_TOGGLE_TYPEWRITER,
                if is_zh {
                    "打字机模式"
                } else {
                    "Typewriter Mode"
                },
            )
            .build(app)?,
        )
        .build()?;

    let menu = Menu::new(app)?;
    let app_menu = SubmenuBuilder::new(app, "Taut")
        .about(None)
        .separator()
        .item(
            &MenuItemBuilder::with_id(
                MENU_PREFERENCES,
                if is_zh {
                    "偏好设置…"
                } else {
                    "Preferences…"
                },
            )
            .accelerator("CmdOrCtrl+,")
            .build(app)?,
        )
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;
    menu.append(&app_menu)?;
    menu.append(&file_menu)?;
    menu.append(&edit_menu)?;
    menu.append(&view_menu)?;

    Ok(menu)
}

#[tauri::command]
pub fn set_app_locale(_app: AppHandle<Wry>, _locale: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let native_menu =
            build_native_menu(&_app, &_locale).map_err(|e| format!("Failed to build menu: {e}"))?;
        _app.set_menu(native_menu)
            .map_err(|e| format!("Failed to update menu: {e}"))?;
    }
    Ok(())
}

pub fn handle_menu_event(app: &AppHandle<Wry>, menu_id: &str) {
    if menu_id == MENU_NEW_WINDOW {
        let app_handle = app.clone();
        tauri::async_runtime::spawn(async move {
            let state = app_handle.state::<AppState>();
            let label = state.next_window_label();
            let _ = create_document_window(&app_handle, &label, "Untitled — Taut", None);
        });
        return;
    }

    if let Some(focused) = app
        .webview_windows()
        .values()
        .find(|w| w.is_focused().unwrap_or(false))
        .cloned()
        .or_else(|| app.get_webview_window("main"))
    {
        let _ = focused.emit("menu:action", menu_id);
    }
}
