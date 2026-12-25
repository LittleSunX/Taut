#[cfg(target_os = "macos")]
use std::sync::{Mutex, OnceLock};
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, PredefinedMenuItem};
#[cfg(any(target_os = "macos", test))]
use tauri::menu::{MenuItemBuilder, Submenu, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::state::AppState;
use crate::window::create_document_window;

pub const MENU_NEW_WINDOW: &str = "file.new_window";

#[cfg(target_os = "macos")]
static CURRENT_LOCALE: OnceLock<Mutex<String>> = OnceLock::new();

#[cfg(any(target_os = "macos", test))]
const MENU_CLEAR_RECENT: &str = "file.clear_recent";

#[cfg(target_os = "macos")]
const MENU_ABOUT: &str = "app.about";
#[cfg(target_os = "macos")]
const MENU_PREFERENCES: &str = "app.preferences";
#[cfg(target_os = "macos")]
const MENU_CHECK_UPDATES: &str = "app.check_updates";
#[cfg(target_os = "macos")]
const MENU_HELP_SHORTCUTS: &str = "help.shortcuts";
#[cfg(target_os = "macos")]
const MENU_HELP_DOCS: &str = "help.documentation";
#[cfg(target_os = "macos")]
const MENU_HELP_REPORT_ISSUE: &str = "help.report_issue";
#[cfg(target_os = "macos")]
const MENU_NEW_FILE: &str = "file.new";
#[cfg(target_os = "macos")]
const MENU_OPEN_FILE: &str = "file.open";
#[cfg(target_os = "macos")]
const MENU_OPEN_FOLDER: &str = "file.open_folder";
#[cfg(target_os = "macos")]
const MENU_QUICK_OPEN: &str = "file.quick_open";
#[cfg(target_os = "macos")]
const MENU_SAVE_FILE: &str = "file.save";
#[cfg(target_os = "macos")]
const MENU_SAVE_AS: &str = "file.save_as";
#[cfg(target_os = "macos")]
const MENU_IMPORT_FILE: &str = "file.import";
#[cfg(target_os = "macos")]
const MENU_EXPORT_HTML: &str = "file.export_html";
#[cfg(target_os = "macos")]
const MENU_EXPORT_PDF: &str = "file.export_pdf";
#[cfg(target_os = "macos")]
const MENU_EXPORT_DOCX: &str = "file.export_docx";
#[cfg(target_os = "macos")]
const MENU_EXPORT_EPUB: &str = "file.export_epub";

#[cfg(target_os = "macos")]
const MENU_COPY_AS_MARKDOWN: &str = "edit.copyAsMarkdown";
#[cfg(target_os = "macos")]
const MENU_COPY_AS_RICH_TEXT: &str = "edit.copyAsRichText";
#[cfg(target_os = "macos")]
const MENU_MOVE_BLOCK_UP: &str = "edit.moveBlockUp";
#[cfg(target_os = "macos")]
const MENU_MOVE_BLOCK_DOWN: &str = "edit.moveBlockDown";
#[cfg(target_os = "macos")]
const MENU_FIND: &str = "edit.find";
#[cfg(target_os = "macos")]
const MENU_REPLACE: &str = "edit.replace";
#[cfg(target_os = "macos")]
const MENU_SEARCH_WORKSPACE: &str = "edit.search_workspace";

#[cfg(target_os = "macos")]
const MENU_H1: &str = "paragraph.heading1";
#[cfg(target_os = "macos")]
const MENU_H2: &str = "paragraph.heading2";
#[cfg(target_os = "macos")]
const MENU_H3: &str = "paragraph.heading3";
#[cfg(target_os = "macos")]
const MENU_H4: &str = "paragraph.heading4";
#[cfg(target_os = "macos")]
const MENU_H5: &str = "paragraph.heading5";
#[cfg(target_os = "macos")]
const MENU_H6: &str = "paragraph.heading6";
#[cfg(target_os = "macos")]
const MENU_PARAGRAPH: &str = "paragraph.paragraph";
#[cfg(target_os = "macos")]
const MENU_UPGRADE_HEADING: &str = "paragraph.upgradeHeading";
#[cfg(target_os = "macos")]
const MENU_DOWNGRADE_HEADING: &str = "paragraph.downgradeHeading";
#[cfg(target_os = "macos")]
const MENU_TABLE: &str = "paragraph.table";
#[cfg(target_os = "macos")]
const MENU_CODE_BLOCK: &str = "paragraph.codeBlock";
#[cfg(target_os = "macos")]
const MENU_MATH_BLOCK: &str = "paragraph.mathBlock";
#[cfg(target_os = "macos")]
const MENU_MERMAID: &str = "paragraph.mermaid";
#[cfg(target_os = "macos")]
const MENU_BLOCKQUOTE: &str = "paragraph.blockquote";
#[cfg(target_os = "macos")]
const MENU_CALLOUT: &str = "paragraph.callout";
#[cfg(target_os = "macos")]
const MENU_TOC: &str = "paragraph.toc";
#[cfg(target_os = "macos")]
const MENU_ORDERED_LIST: &str = "paragraph.orderedList";
#[cfg(target_os = "macos")]
const MENU_BULLET_LIST: &str = "paragraph.bulletList";
#[cfg(target_os = "macos")]
const MENU_TASK_LIST: &str = "paragraph.taskList";
#[cfg(target_os = "macos")]
const MENU_HR: &str = "paragraph.hr";

#[cfg(target_os = "macos")]
const MENU_BOLD: &str = "format.bold";
#[cfg(target_os = "macos")]
const MENU_ITALIC: &str = "format.italic";
#[cfg(target_os = "macos")]
const MENU_STRIKE: &str = "format.strikethrough";
#[cfg(target_os = "macos")]
const MENU_HIGHLIGHT: &str = "format.highlight";
#[cfg(target_os = "macos")]
const MENU_INLINE_CODE: &str = "format.inlineCode";
#[cfg(target_os = "macos")]
const MENU_INLINE_MATH: &str = "format.inlineMath";
#[cfg(target_os = "macos")]
const MENU_LINK: &str = "format.link";
#[cfg(target_os = "macos")]
const MENU_IMAGE: &str = "format.image";
#[cfg(target_os = "macos")]
const MENU_CLEAR_FORMAT: &str = "format.clearFormat";

#[cfg(target_os = "macos")]
const MENU_TOGGLE_SIDEBAR: &str = "view.toggle_sidebar";
#[cfg(target_os = "macos")]
const MENU_TOGGLE_SOURCE: &str = "view.toggle_source";
#[cfg(target_os = "macos")]
const MENU_TOGGLE_FOCUS: &str = "view.toggle_focus";
#[cfg(target_os = "macos")]
const MENU_TOGGLE_TYPEWRITER: &str = "view.toggle_typewriter";

#[cfg(any(target_os = "macos", test))]
fn build_recent_submenu(app: &AppHandle<Wry>, is_zh: bool) -> tauri::Result<Submenu<Wry>> {
    let recent = crate::commands::recent_ops::get_recent_snapshot(app);
    let mut builder = SubmenuBuilder::new(app, if is_zh { "最近打开" } else { "Open Recent" });

    if recent.files.is_empty() && recent.workspaces.is_empty() {
        builder = builder.item(
            &MenuItemBuilder::with_id(
                "file.recent_empty",
                if is_zh {
                    "暂无最近记录"
                } else {
                    "No Recent Items"
                },
            )
            .enabled(false)
            .build(app)?,
        );
        return builder.build();
    }

    for (idx, entry) in recent.files.iter().enumerate() {
        builder = builder.item(
            &MenuItemBuilder::with_id(format!("file.recent_file:{idx}"), &entry.name).build(app)?,
        );
    }

    if !recent.files.is_empty() && !recent.workspaces.is_empty() {
        builder = builder.separator();
    }

    for (idx, entry) in recent.workspaces.iter().enumerate() {
        builder = builder.item(
            &MenuItemBuilder::with_id(
                format!("file.recent_workspace:{idx}"),
                format!("📁 {}", entry.name),
            )
            .build(app)?,
        );
    }

    builder = builder.separator().item(
        &MenuItemBuilder::with_id(
            MENU_CLEAR_RECENT,
            if is_zh {
                "清空最近记录"
            } else {
                "Clear Recent History"
            },
        )
        .build(app)?,
    );

    builder.build()
}

#[cfg(target_os = "macos")]
pub fn build_native_menu(app: &AppHandle<Wry>, locale: &str) -> tauri::Result<Menu<Wry>> {
    if let Ok(mut guard) = CURRENT_LOCALE
        .get_or_init(|| Mutex::new("en".to_string()))
        .lock()
    {
        *guard = locale.to_string();
    }
    let is_zh = locale.to_ascii_lowercase().starts_with("zh");
    let recent_submenu = build_recent_submenu(app, is_zh)?;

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
        .item(
            &MenuItemBuilder::with_id(
                MENU_QUICK_OPEN,
                if is_zh {
                    "快速打开…"
                } else {
                    "Quick Open…"
                },
            )
            .accelerator("CmdOrCtrl+E")
            .build(app)?,
        )
        .item(&recent_submenu)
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
                MENU_IMPORT_FILE,
                if is_zh {
                    "导入文档…"
                } else {
                    "Import…"
                },
            )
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
        .item(
            &MenuItemBuilder::with_id(
                MENU_COPY_AS_MARKDOWN,
                if is_zh {
                    "复制为 Markdown"
                } else {
                    "Copy as Markdown"
                },
            )
            .accelerator("CmdOrCtrl+Shift+C")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_COPY_AS_RICH_TEXT,
                if is_zh {
                    "复制为富文本"
                } else {
                    "Copy as Rich Text"
                },
            )
            .build(app)?,
        )
        .paste()
        .select_all()
        .separator()
        .item(
            &MenuItemBuilder::with_id(
                MENU_MOVE_BLOCK_UP,
                if is_zh {
                    "上移段落 / 列表项"
                } else {
                    "Move Block Up"
                },
            )
            .accelerator("Alt+Up")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_MOVE_BLOCK_DOWN,
                if is_zh {
                    "下移段落 / 列表项"
                } else {
                    "Move Block Down"
                },
            )
            .accelerator("Alt+Down")
            .build(app)?,
        )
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

    let paragraph_menu = SubmenuBuilder::new(app, if is_zh { "段落" } else { "Paragraph" })
        .item(
            &MenuItemBuilder::with_id(MENU_H1, if is_zh { "一级标题" } else { "Heading 1" })
                .accelerator("CmdOrCtrl+1")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_H2, if is_zh { "二级标题" } else { "Heading 2" })
                .accelerator("CmdOrCtrl+2")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_H3, if is_zh { "三级标题" } else { "Heading 3" })
                .accelerator("CmdOrCtrl+3")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_H4, if is_zh { "四级标题" } else { "Heading 4" })
                .accelerator("CmdOrCtrl+4")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_H5, if is_zh { "五级标题" } else { "Heading 5" })
                .accelerator("CmdOrCtrl+5")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_H6, if is_zh { "六级标题" } else { "Heading 6" })
                .accelerator("CmdOrCtrl+6")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(MENU_PARAGRAPH, if is_zh { "正文段落" } else { "Paragraph" })
                .accelerator("CmdOrCtrl+0")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_UPGRADE_HEADING,
                if is_zh {
                    "提升标题级别"
                } else {
                    "Increase Heading Level"
                },
            )
            .accelerator("CmdOrCtrl+=")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_DOWNGRADE_HEADING,
                if is_zh {
                    "降低标题级别"
                } else {
                    "Decrease Heading Level"
                },
            )
            .accelerator("CmdOrCtrl+-")
            .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(MENU_TABLE, if is_zh { "表格…" } else { "Table…" })
                .accelerator("CmdOrCtrl+T")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_CODE_BLOCK,
                if is_zh { "代码块" } else { "Code Fences" },
            )
            .accelerator("CmdOrCtrl+Shift+K")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_MATH_BLOCK, if is_zh { "公式块" } else { "Math Block" })
                .accelerator("CmdOrCtrl+Shift+M")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_MERMAID,
                if is_zh {
                    "Mermaid 图表"
                } else {
                    "Mermaid Diagram"
                },
            )
            .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(MENU_BLOCKQUOTE, if is_zh { "引用" } else { "Quote" })
                .accelerator("CmdOrCtrl+Shift+Q")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_CALLOUT,
                if is_zh {
                    "提示块（Callout）"
                } else {
                    "Callout"
                },
            )
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_TOC,
                if is_zh {
                    "目录块（[TOC]）"
                } else {
                    "Table of Contents ([TOC])"
                },
            )
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_ORDERED_LIST,
                if is_zh {
                    "有序列表"
                } else {
                    "Ordered List"
                },
            )
            .accelerator("CmdOrCtrl+Shift+[")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_BULLET_LIST,
                if is_zh {
                    "无序列表"
                } else {
                    "Unordered List"
                },
            )
            .accelerator("CmdOrCtrl+Shift+]")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_TASK_LIST, if is_zh { "任务列表" } else { "Task List" })
                .accelerator("CmdOrCtrl+Shift+X")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(
                MENU_HR,
                if is_zh {
                    "水平分割线"
                } else {
                    "Horizontal Line"
                },
            )
            .build(app)?,
        )
        .build()?;

    let format_menu = SubmenuBuilder::new(app, if is_zh { "格式" } else { "Format" })
        .item(
            &MenuItemBuilder::with_id(MENU_BOLD, if is_zh { "加粗" } else { "Strong" })
                .accelerator("CmdOrCtrl+B")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_ITALIC, if is_zh { "斜体" } else { "Emphasis" })
                .accelerator("CmdOrCtrl+I")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_STRIKE, if is_zh { "删除线" } else { "Strike" })
                .accelerator("Alt+Shift+5")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_HIGHLIGHT, if is_zh { "高亮" } else { "Highlight" })
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_INLINE_CODE, if is_zh { "行内代码" } else { "Code" })
                .accelerator("CmdOrCtrl+Shift+`")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_INLINE_MATH,
                if is_zh { "行内公式" } else { "Inline Math" },
            )
            .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(
                MENU_LINK,
                if is_zh {
                    "超链接…"
                } else {
                    "Hyperlink…"
                },
            )
            .accelerator("CmdOrCtrl+K")
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_IMAGE, if is_zh { "图片…" } else { "Image…" })
                .accelerator("CmdOrCtrl+Shift+I")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(
                MENU_CLEAR_FORMAT,
                if is_zh {
                    "清除样式"
                } else {
                    "Clear Format"
                },
            )
            .accelerator("CmdOrCtrl+\\")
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

    let help_menu = SubmenuBuilder::new(app, if is_zh { "帮助" } else { "Help" })
        .item(
            &MenuItemBuilder::with_id(
                MENU_HELP_SHORTCUTS,
                if is_zh {
                    "快捷键一览…"
                } else {
                    "Keyboard Shortcuts…"
                },
            )
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_HELP_DOCS,
                if is_zh {
                    "使用文档"
                } else {
                    "Documentation"
                },
            )
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_HELP_REPORT_ISSUE,
                if is_zh {
                    "反馈问题…"
                } else {
                    "Report an Issue…"
                },
            )
            .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id(
                MENU_CHECK_UPDATES,
                if is_zh {
                    "检查更新…"
                } else {
                    "Check for Updates…"
                },
            )
            .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(MENU_ABOUT, if is_zh { "关于 Taut" } else { "About Taut" })
                .build(app)?,
        )
        .build()?;

    let menu = Menu::new(app)?;
    let app_menu = SubmenuBuilder::new(app, "Taut")
        .item(
            &MenuItemBuilder::with_id(MENU_ABOUT, if is_zh { "关于 Taut" } else { "About Taut" })
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id(
                MENU_CHECK_UPDATES,
                if is_zh {
                    "检查更新…"
                } else {
                    "Check for Updates…"
                },
            )
            .build(app)?,
        )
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
    menu.append(&paragraph_menu)?;
    menu.append(&format_menu)?;
    menu.append(&view_menu)?;
    menu.append(&help_menu)?;

    Ok(menu)
}

pub fn refresh_native_menu(_app: &AppHandle<Wry>) {
    #[cfg(target_os = "macos")]
    {
        let locale = CURRENT_LOCALE
            .get_or_init(|| Mutex::new("en".to_string()))
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_else(|_| "en".to_string());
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_submenu_builder_signature_compiles() {
        let _builder: fn(&AppHandle<Wry>, bool) -> tauri::Result<Submenu<Wry>> =
            build_recent_submenu;
    }
}
