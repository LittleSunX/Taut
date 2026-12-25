#[cfg(any(target_os = "macos", test))]
use tauri::menu::{MenuItemBuilder, Submenu, SubmenuBuilder};
#[cfg(any(target_os = "macos", test))]
use tauri::{AppHandle, Wry};

#[cfg(any(target_os = "macos", test))]
use super::labels::MenuLabels;

#[cfg(any(target_os = "macos", test))]
const MENU_CLEAR_RECENT: &str = "file.clear_recent";

#[cfg(any(target_os = "macos", test))]
pub fn build_recent_submenu(
    app: &AppHandle<Wry>,
    labels: MenuLabels,
) -> tauri::Result<Submenu<Wry>> {
    let recent = crate::commands::recent_ops::get_recent_snapshot(app);
    let mut builder = SubmenuBuilder::new(app, labels.open_recent);

    if recent.files.is_empty() && recent.workspaces.is_empty() {
        builder = builder.item(
            &MenuItemBuilder::with_id("file.recent_empty", labels.no_recent_items)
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

    builder = builder
        .separator()
        .item(&MenuItemBuilder::with_id(MENU_CLEAR_RECENT, labels.clear_recent).build(app)?);

    builder.build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_submenu_builder_signature_compiles() {
        let _builder: fn(&AppHandle<Wry>, MenuLabels) -> tauri::Result<Submenu<Wry>> =
            build_recent_submenu;
    }
}
