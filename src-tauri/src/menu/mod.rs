#[cfg(any(target_os = "macos", test))]
mod labels;
#[cfg(any(target_os = "macos", test))]
mod recent;

#[cfg(target_os = "macos")]
use std::sync::{Mutex, OnceLock};
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItemBuilder, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::state::AppState;
use crate::window::create_document_window;

pub const MENU_NEW_WINDOW: &str = "file.new_window";

#[cfg(target_os = "macos")]
static CURRENT_LOCALE: OnceLock<Mutex<String>> = OnceLock::new();

#[cfg(target_os = "macos")]
mod ids {
    pub const ABOUT: &str = "app.about";
    pub const PREFERENCES: &str = "app.preferences";
    pub const CHECK_UPDATES: &str = "app.check_updates";
    pub const HELP_SHORTCUTS: &str = "help.shortcuts";
    pub const HELP_DOCS: &str = "help.documentation";
    pub const HELP_REPORT_ISSUE: &str = "help.report_issue";

    pub const NEW_FILE: &str = "file.new";
    pub const OPEN_FILE: &str = "file.open";
    pub const OPEN_FOLDER: &str = "file.open_folder";
    pub const QUICK_OPEN: &str = "file.quick_open";
    pub const SAVE_FILE: &str = "file.save";
    pub const SAVE_AS: &str = "file.save_as";
    pub const IMPORT_FILE: &str = "file.import";
    pub const EXPORT_HTML: &str = "file.export_html";
    pub const EXPORT_PDF: &str = "file.export_pdf";
    pub const PRINT: &str = "file.print";
    pub const EXPORT_DOCX: &str = "file.export_docx";
    pub const EXPORT_EPUB: &str = "file.export_epub";
    pub const CLOSE_TAB: &str = "file.close_tab";

    pub const COPY_AS_MARKDOWN: &str = "edit.copyAsMarkdown";
    pub const COPY_AS_RICH_TEXT: &str = "edit.copyAsRichText";
    pub const MOVE_BLOCK_UP: &str = "edit.moveBlockUp";
    pub const MOVE_BLOCK_DOWN: &str = "edit.moveBlockDown";
    pub const FIND: &str = "edit.find";
    pub const REPLACE: &str = "edit.replace";
    pub const SEARCH_WORKSPACE: &str = "edit.search_workspace";

    pub const H1: &str = "paragraph.heading1";
    pub const H2: &str = "paragraph.heading2";
    pub const H3: &str = "paragraph.heading3";
    pub const H4: &str = "paragraph.heading4";
    pub const H5: &str = "paragraph.heading5";
    pub const H6: &str = "paragraph.heading6";
    pub const PARAGRAPH: &str = "paragraph.paragraph";
    pub const UPGRADE_HEADING: &str = "paragraph.upgradeHeading";
    pub const DOWNGRADE_HEADING: &str = "paragraph.downgradeHeading";
    pub const TABLE: &str = "paragraph.table";
    pub const CODE_BLOCK: &str = "paragraph.codeBlock";
    pub const MATH_BLOCK: &str = "paragraph.mathBlock";
    pub const MERMAID: &str = "paragraph.mermaid";
    pub const BLOCKQUOTE: &str = "paragraph.blockquote";
    pub const CALLOUT: &str = "paragraph.callout";
    pub const TOC: &str = "paragraph.toc";
    pub const ORDERED_LIST: &str = "paragraph.orderedList";
    pub const BULLET_LIST: &str = "paragraph.bulletList";
    pub const TASK_LIST: &str = "paragraph.taskList";
    pub const HR: &str = "paragraph.hr";

    pub const BOLD: &str = "format.bold";
    pub const ITALIC: &str = "format.italic";
    pub const STRIKE: &str = "format.strikethrough";
    pub const HIGHLIGHT: &str = "format.highlight";
    pub const INLINE_CODE: &str = "format.inlineCode";
    pub const INLINE_MATH: &str = "format.inlineMath";
    pub const LINK: &str = "format.link";
    pub const IMAGE: &str = "format.image";
    pub const CLEAR_FORMAT: &str = "format.clearFormat";

    pub const TOGGLE_SIDEBAR: &str = "view.toggle_sidebar";
    pub const TOGGLE_SOURCE: &str = "view.toggle_source";
    pub const TOGGLE_FOCUS: &str = "view.toggle_focus";
    pub const TOGGLE_TYPEWRITER: &str = "view.toggle_typewriter";
}

#[cfg(target_os = "macos")]
fn item(
    app: &AppHandle<Wry>,
    id: &str,
    text: &str,
    accel: Option<&str>,
) -> tauri::Result<tauri::menu::MenuItem<Wry>> {
    let mut builder = MenuItemBuilder::with_id(id, text);
    if let Some(shortcut) = accel {
        builder = builder.accelerator(shortcut);
    }
    builder.build(app)
}

#[cfg(target_os = "macos")]
pub fn build_native_menu(app: &AppHandle<Wry>, locale: &str) -> tauri::Result<Menu<Wry>> {
    let mut guard = crate::sync_ext::lock_or_recover(
        CURRENT_LOCALE.get_or_init(|| Mutex::new("en".to_string())),
    );
    *guard = locale.to_string();
    drop(guard);

    let l = labels::MenuLabels::for_locale(locale);
    let recent_submenu = recent::build_recent_submenu(app, l)?;

    let file_menu = SubmenuBuilder::new(app, l.file_menu)
        .item(&item(app, ids::NEW_FILE, l.new_file, Some("CmdOrCtrl+N"))?)
        .item(&item(
            app,
            MENU_NEW_WINDOW,
            l.new_window,
            Some("CmdOrCtrl+Shift+N"),
        )?)
        .separator()
        .item(&item(
            app,
            ids::OPEN_FILE,
            l.open_file,
            Some("CmdOrCtrl+O"),
        )?)
        .item(&item(
            app,
            ids::OPEN_FOLDER,
            l.open_folder,
            Some("CmdOrCtrl+Shift+O"),
        )?)
        .item(&item(
            app,
            ids::QUICK_OPEN,
            l.quick_open,
            Some("CmdOrCtrl+E"),
        )?)
        .item(&recent_submenu)
        .separator()
        .item(&item(app, ids::SAVE_FILE, l.save, Some("CmdOrCtrl+S"))?)
        .item(&item(
            app,
            ids::SAVE_AS,
            l.save_as,
            Some("CmdOrCtrl+Shift+S"),
        )?)
        .separator()
        .item(&item(app, ids::IMPORT_FILE, l.import_file, None)?)
        .separator()
        .item(&item(app, ids::EXPORT_PDF, l.export_pdf, None)?)
        .item(&item(app, ids::EXPORT_HTML, l.export_html, None)?)
        .item(&item(app, ids::EXPORT_DOCX, l.export_docx, None)?)
        .item(&item(app, ids::EXPORT_EPUB, l.export_epub, None)?)
        .separator()
        .item(&item(app, ids::PRINT, l.print_doc, Some("CmdOrCtrl+P"))?)
        .separator()
        .item(&item(
            app,
            ids::CLOSE_TAB,
            l.close_tab,
            Some("CmdOrCtrl+W"),
        )?)
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, l.edit_menu)
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .item(&item(
            app,
            ids::COPY_AS_MARKDOWN,
            l.copy_as_markdown,
            Some("CmdOrCtrl+Shift+C"),
        )?)
        .item(&item(
            app,
            ids::COPY_AS_RICH_TEXT,
            l.copy_as_rich_text,
            None,
        )?)
        .paste()
        .select_all()
        .separator()
        .item(&item(
            app,
            ids::MOVE_BLOCK_UP,
            l.move_block_up,
            Some("Alt+Up"),
        )?)
        .item(&item(
            app,
            ids::MOVE_BLOCK_DOWN,
            l.move_block_down,
            Some("Alt+Down"),
        )?)
        .separator()
        .item(&item(app, ids::FIND, l.find, Some("CmdOrCtrl+F"))?)
        .item(&item(app, ids::REPLACE, l.replace, Some("CmdOrCtrl+H"))?)
        .item(&item(
            app,
            ids::SEARCH_WORKSPACE,
            l.search_workspace,
            Some("CmdOrCtrl+Shift+F"),
        )?)
        .build()?;

    let paragraph_menu = SubmenuBuilder::new(app, l.paragraph_menu)
        .item(&item(app, ids::H1, l.h1, Some("CmdOrCtrl+1"))?)
        .item(&item(app, ids::H2, l.h2, Some("CmdOrCtrl+2"))?)
        .item(&item(app, ids::H3, l.h3, Some("CmdOrCtrl+3"))?)
        .item(&item(app, ids::H4, l.h4, Some("CmdOrCtrl+4"))?)
        .item(&item(app, ids::H5, l.h5, Some("CmdOrCtrl+5"))?)
        .item(&item(app, ids::H6, l.h6, Some("CmdOrCtrl+6"))?)
        .separator()
        .item(&item(
            app,
            ids::PARAGRAPH,
            l.paragraph,
            Some("CmdOrCtrl+0"),
        )?)
        .item(&item(
            app,
            ids::UPGRADE_HEADING,
            l.upgrade_heading,
            Some("CmdOrCtrl+="),
        )?)
        .item(&item(
            app,
            ids::DOWNGRADE_HEADING,
            l.downgrade_heading,
            Some("CmdOrCtrl+-"),
        )?)
        .separator()
        .item(&item(app, ids::TABLE, l.table, Some("CmdOrCtrl+T"))?)
        .item(&item(
            app,
            ids::CODE_BLOCK,
            l.code_block,
            Some("CmdOrCtrl+Shift+K"),
        )?)
        .item(&item(
            app,
            ids::MATH_BLOCK,
            l.math_block,
            Some("CmdOrCtrl+Shift+M"),
        )?)
        .item(&item(app, ids::MERMAID, l.mermaid, None)?)
        .separator()
        .item(&item(
            app,
            ids::BLOCKQUOTE,
            l.blockquote,
            Some("CmdOrCtrl+Shift+Q"),
        )?)
        .item(&item(app, ids::CALLOUT, l.callout, None)?)
        .item(&item(app, ids::TOC, l.toc, None)?)
        .item(&item(
            app,
            ids::ORDERED_LIST,
            l.ordered_list,
            Some("CmdOrCtrl+Shift+["),
        )?)
        .item(&item(
            app,
            ids::BULLET_LIST,
            l.bullet_list,
            Some("CmdOrCtrl+Shift+]"),
        )?)
        .item(&item(
            app,
            ids::TASK_LIST,
            l.task_list,
            Some("CmdOrCtrl+Shift+X"),
        )?)
        .separator()
        .item(&item(app, ids::HR, l.hr, None)?)
        .build()?;

    let format_menu = SubmenuBuilder::new(app, l.format_menu)
        .item(&item(app, ids::BOLD, l.bold, Some("CmdOrCtrl+B"))?)
        .item(&item(app, ids::ITALIC, l.italic, Some("CmdOrCtrl+I"))?)
        .item(&item(app, ids::STRIKE, l.strike, Some("Alt+Shift+5"))?)
        .item(&item(app, ids::HIGHLIGHT, l.highlight, None)?)
        .item(&item(
            app,
            ids::INLINE_CODE,
            l.inline_code,
            Some("CmdOrCtrl+Shift+`"),
        )?)
        .item(&item(app, ids::INLINE_MATH, l.inline_math, None)?)
        .separator()
        .item(&item(app, ids::LINK, l.link, Some("CmdOrCtrl+K"))?)
        .item(&item(app, ids::IMAGE, l.image, Some("CmdOrCtrl+Shift+I"))?)
        .separator()
        .item(&item(
            app,
            ids::CLEAR_FORMAT,
            l.clear_format,
            Some("CmdOrCtrl+\\"),
        )?)
        .build()?;

    let view_menu = SubmenuBuilder::new(app, l.view_menu)
        .item(&item(
            app,
            ids::TOGGLE_SIDEBAR,
            l.toggle_sidebar,
            Some("CmdOrCtrl+Shift+L"),
        )?)
        .item(&item(
            app,
            ids::TOGGLE_SOURCE,
            l.toggle_source,
            Some("CmdOrCtrl+/"),
        )?)
        .separator()
        .item(&item(app, ids::TOGGLE_FOCUS, l.toggle_focus, None)?)
        .item(&item(
            app,
            ids::TOGGLE_TYPEWRITER,
            l.toggle_typewriter,
            None,
        )?)
        .build()?;

    let help_menu = SubmenuBuilder::new(app, l.help_menu)
        .item(&item(app, ids::HELP_SHORTCUTS, l.shortcuts, None)?)
        .item(&item(app, ids::HELP_DOCS, l.documentation, None)?)
        .item(&item(app, ids::HELP_REPORT_ISSUE, l.report_issue, None)?)
        .separator()
        .item(&item(app, ids::CHECK_UPDATES, l.check_updates, None)?)
        .item(&item(app, ids::ABOUT, l.about, None)?)
        .build()?;

    let app_menu = SubmenuBuilder::new(app, "Taut")
        .item(&item(app, ids::ABOUT, l.about, None)?)
        .item(&item(app, ids::CHECK_UPDATES, l.check_updates, None)?)
        .separator()
        .item(&item(
            app,
            ids::PREFERENCES,
            l.preferences,
            Some("CmdOrCtrl+,"),
        )?)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;

    let menu = Menu::new(app)?;
    menu.append(&app_menu)?;
    menu.append(&file_menu)?;
    menu.append(&edit_menu)?;
    menu.append(&paragraph_menu)?;
    menu.append(&format_menu)?;
    menu.append(&view_menu)?;
    menu.append(&help_menu)?;

    Ok(menu)
}

pub fn refresh_native_menu(_app: &AppHandle<Wry>) {
    #[cfg(target_os = "macos")]
    {
        let locale = crate::sync_ext::lock_or_recover(
            CURRENT_LOCALE.get_or_init(|| Mutex::new("en".to_string())),
        )
        .clone();
        if let Ok(native_menu) = build_native_menu(_app, &locale) {
            let _ = _app.set_menu(native_menu);
        }
    }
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
