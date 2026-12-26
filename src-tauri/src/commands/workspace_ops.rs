use serde::Serialize;
use std::cmp::Ordering;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::commands::recent_ops;
use crate::state::AppState;
use crate::watcher::{file_mtime_ms, WatchFileResult, WatcherManager};

const IGNORED_NAMES: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    ".idea",
    ".vscode",
    ".DS_Store",
    "Thumbs.db",
    "desktop.ini",
];

const MAX_TREE_DEPTH: usize = 32;
const MAX_TREE_NODES: usize = 20_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileNode {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<FileNode>>,
}

fn is_supported_note_file(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| {
            matches!(
                ext.to_ascii_lowercase().as_str(),
                "md" | "markdown" | "mdown" | "mkd" | "txt"
            )
        })
        .unwrap_or(false)
}

fn should_skip_entry_name(name: &str) -> bool {
    name.starts_with('.') || IGNORED_NAMES.contains(&name)
}

pub fn validate_entry_name(name: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("Invalid file or directory name".to_string());
    }
    if trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains('\0')
        || trimmed.contains(':')
        || trimmed.contains('*')
        || trimmed.contains('?')
        || trimmed.contains('"')
        || trimmed.contains('<')
        || trimmed.contains('>')
        || trimmed.contains('|')
    {
        return Err("Name contains illegal path characters".to_string());
    }
    // Reject Windows reserved device names (e.g. CON, NUL, PRN, COM1, LPT1) for cross-platform safety.
    let stem = trimmed.split('.').next().unwrap_or("").to_ascii_uppercase();
    if matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    ) {
        return Err("Name uses a reserved system device name".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn scan_workspace_tree(dir: &Path) -> Result<FileNode, String> {
    let canonical = dir
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize workspace directory: {e}"))?;
    if !canonical.is_dir() {
        return Err("Workspace path is not a directory".to_string());
    }

    let mut total_nodes = 0usize;
    scan_dir_recursive(&canonical, 0, &mut total_nodes)
}

fn scan_dir_recursive(
    canonical_dir: &Path,
    depth: usize,
    total_nodes: &mut usize,
) -> Result<FileNode, String> {
    let name = canonical_dir
        .file_name()
        .and_then(|n| n.to_str())
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| canonical_dir.to_string_lossy().to_string());

    let mut children = Vec::new();
    if depth < MAX_TREE_DEPTH && *total_nodes < MAX_TREE_NODES {
        let entries = fs::read_dir(canonical_dir)
            .map_err(|e| format!("Failed to read directory {}: {e}", canonical_dir.display()))?;

        for entry in entries.flatten() {
            if *total_nodes >= MAX_TREE_NODES {
                break;
            }
            let Some(entry_name) = entry.file_name().to_str().map(ToOwned::to_owned) else {
                continue;
            };

            if should_skip_entry_name(&entry_name) {
                continue;
            }

            let Ok(file_type) = entry.file_type() else {
                continue;
            };

            if file_type.is_symlink() {
                continue;
            }

            // Parent directory is already canonical and symlinks are skipped,
            // so joining the entry name avoids an expensive per-file canonicalize syscall.
            let child_path = canonical_dir.join(&entry_name);

            if file_type.is_dir() {
                *total_nodes += 1;
                if let Ok(child_dir) = scan_dir_recursive(&child_path, depth + 1, total_nodes) {
                    children.push(child_dir);
                }
            } else if file_type.is_file() && is_supported_note_file(&child_path) {
                *total_nodes += 1;
                children.push(FileNode {
                    path: child_path.to_string_lossy().to_string(),
                    name: entry_name,
                    is_dir: false,
                    children: None,
                });
            }
        }
    }

    children.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => Ordering::Less,
        (false, true) => Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    Ok(FileNode {
        path: canonical_dir.to_string_lossy().to_string(),
        name,
        is_dir: true,
        children: Some(children),
    })
}

fn create_file_inner(state: &AppState, parent: &Path, name: &str) -> Result<FileNode, String> {
    if !state.is_path_authorized(parent) {
        return Err("Access denied: parent directory is outside authorized workspace".to_string());
    }
    let clean_name = validate_entry_name(name)?;
    let final_name = if Path::new(&clean_name).extension().is_none() {
        format!("{clean_name}.md")
    } else {
        clean_name
    };

    let canonical_parent = parent
        .canonicalize()
        .map_err(|e| format!("Failed to resolve parent directory: {e}"))?;
    if !canonical_parent.is_dir() {
        return Err("Parent path is not a directory".to_string());
    }

    let target = canonical_parent.join(&final_name);
    if target.exists() {
        return Err("A file or directory with this name already exists".to_string());
    }

    state.record_self_write(&target);
    fs::write(&target, b"").map_err(|e| format!("Failed to create file: {e}"))?;
    let canonical = state.authorize_file(&target)?;
    state.record_self_write(&canonical);

    Ok(FileNode {
        path: canonical.to_string_lossy().to_string(),
        name: final_name,
        is_dir: false,
        children: None,
    })
}

fn create_dir_inner(state: &AppState, parent: &Path, name: &str) -> Result<FileNode, String> {
    if !state.is_path_authorized(parent) {
        return Err("Access denied: parent directory is outside authorized workspace".to_string());
    }
    let clean_name = validate_entry_name(name)?;
    let canonical_parent = parent
        .canonicalize()
        .map_err(|e| format!("Failed to resolve parent directory: {e}"))?;
    if !canonical_parent.is_dir() {
        return Err("Parent path is not a directory".to_string());
    }

    let target = canonical_parent.join(&clean_name);
    if target.exists() {
        return Err("A file or directory with this name already exists".to_string());
    }

    fs::create_dir(&target).map_err(|e| format!("Failed to create directory: {e}"))?;
    let canonical = target
        .canonicalize()
        .map_err(|e| format!("Failed to resolve created directory: {e}"))?;

    Ok(FileNode {
        path: canonical.to_string_lossy().to_string(),
        name: clean_name,
        is_dir: true,
        children: Some(Vec::new()),
    })
}

fn rename_entry_inner(state: &AppState, from: &Path, new_name: &str) -> Result<FileNode, String> {
    if !state.is_path_authorized(from) {
        return Err("Access denied: source path is outside authorized workspace".to_string());
    }
    let clean_name = validate_entry_name(new_name)?;
    let canonical_from = from
        .canonicalize()
        .map_err(|e| format!("Failed to resolve source path: {e}"))?;
    let parent = canonical_from
        .parent()
        .ok_or_else(|| "Source has no parent directory".to_string())?;
    if !state.is_path_authorized(parent) {
        return Err("Access denied: cannot rename workspace root".to_string());
    }

    let target = parent.join(&clean_name);
    let current_name = canonical_from
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    let is_case_only_rename =
        current_name != clean_name && current_name.eq_ignore_ascii_case(&clean_name);

    if !is_case_only_rename && target == canonical_from {
        let is_dir = canonical_from.is_dir();
        return Ok(FileNode {
            path: canonical_from.to_string_lossy().to_string(),
            name: clean_name,
            is_dir,
            children: if is_dir { Some(Vec::new()) } else { None },
        });
    }
    if !is_case_only_rename && target.exists() {
        return Err("Target name already exists".to_string());
    }

    let is_dir = canonical_from.is_dir();
    state.record_self_write(&canonical_from);
    state.record_self_write(&target);
    if is_case_only_rename {
        // Two-step rename guarantees case changes (e.g. `readme.md` -> `README.md`) succeed on
        // case-insensitive Windows NTFS and macOS APFS filesystems.
        let mut temp_path = parent.join(format!(".taut-case-rename-{clean_name}"));
        let mut counter = 0u32;
        while temp_path.exists() {
            counter += 1;
            temp_path = parent.join(format!(".taut-case-rename-{counter}-{clean_name}"));
        }
        state.record_self_write(&temp_path);
        fs::rename(&canonical_from, &temp_path)
            .map_err(|e| format!("Failed to rename entry: {e}"))?;
        if let Err(e) = fs::rename(&temp_path, &target) {
            let _ = fs::rename(&temp_path, &canonical_from);
            return Err(format!("Failed to rename entry: {e}"));
        }
    } else {
        fs::rename(&canonical_from, &target).map_err(|e| format!("Failed to rename entry: {e}"))?;
    }

    let canonical_to = target
        .canonicalize()
        .map_err(|e| format!("Failed to resolve renamed path: {e}"))?;
    if !is_dir {
        let _ = state.authorize_file(&canonical_to);
    }

    Ok(FileNode {
        path: canonical_to.to_string_lossy().to_string(),
        name: clean_name,
        is_dir,
        children: if is_dir { Some(Vec::new()) } else { None },
    })
}

fn move_entry_inner(state: &AppState, from: &Path, target_dir: &Path) -> Result<FileNode, String> {
    if !state.is_path_authorized(from) || !state.is_path_authorized(target_dir) {
        return Err("Access denied: move paths must be within authorized workspace".to_string());
    }

    let canonical_from = from
        .canonicalize()
        .map_err(|e| format!("Failed to resolve source path: {e}"))?;
    let canonical_target_dir = target_dir
        .canonicalize()
        .map_err(|e| format!("Failed to resolve target directory: {e}"))?;

    if !canonical_target_dir.is_dir() {
        return Err("Target destination is not a directory".to_string());
    }

    let is_dir = canonical_from.is_dir();
    if is_dir && canonical_target_dir.starts_with(&canonical_from) {
        return Err("Cannot move a directory into itself".to_string());
    }

    let file_name = canonical_from
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Source path has invalid name".to_string())?
        .to_string();

    let destination = canonical_target_dir.join(&file_name);
    if destination == canonical_from {
        return Ok(FileNode {
            path: canonical_from.to_string_lossy().to_string(),
            name: file_name,
            is_dir,
            children: if is_dir { Some(Vec::new()) } else { None },
        });
    }
    if destination.exists() {
        return Err("An entry with the same name already exists in target folder".to_string());
    }

    state.record_self_write(&canonical_from);
    state.record_self_write(&destination);
    fs::rename(&canonical_from, &destination).map_err(|e| format!("Failed to move entry: {e}"))?;

    let canonical_dest = destination
        .canonicalize()
        .map_err(|e| format!("Failed to resolve moved path: {e}"))?;
    if !is_dir {
        let _ = state.authorize_file(&canonical_dest);
    }

    Ok(FileNode {
        path: canonical_dest.to_string_lossy().to_string(),
        name: file_name,
        is_dir,
        children: if is_dir { Some(Vec::new()) } else { None },
    })
}

#[tauri::command]
pub async fn pick_open_workspace_dialog(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title(&title)
        .pick_folder(move |picked| {
            let _ = tx.send(picked);
        });

    let picked = rx
        .await
        .map_err(|_| "Workspace folder dialog channel closed".to_string())?;

    let Some(folder_path) = picked else {
        return Ok(None);
    };

    let path_buf: PathBuf = folder_path
        .into_path()
        .map_err(|_| "Selected folder is not a local filesystem path".to_string())?;
    let canonical = state.authorize_root(&path_buf)?;
    let _ = state.register_asset_root(&canonical);

    Ok(Some(canonical.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn open_workspace(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    watcher: State<'_, WatcherManager>,
    path: String,
) -> Result<FileNode, String> {
    let root = PathBuf::from(&path);
    if !state.is_path_authorized(&root) {
        return Err("Access denied: workspace folder is outside authorized scope".to_string());
    }

    let canonical = root
        .canonicalize()
        .map_err(|e| format!("Failed to resolve workspace directory: {e}"))?;
    let tree = tokio::task::spawn_blocking({
        let scan_root = canonical.clone();
        move || scan_workspace_tree(&scan_root)
    })
    .await
    .map_err(|e| format!("Workspace scan task failed: {e}"))??;

    watcher.watch_workspace(&app, window.label().to_string(), canonical)?;
    recent_ops::record_recent_workspace(&app, &tree.path);
    Ok(tree)
}

#[tauri::command]
pub async fn refresh_workspace_tree(
    state: State<'_, AppState>,
    root: String,
) -> Result<FileNode, String> {
    let root_path = PathBuf::from(&root);
    if !state.is_path_authorized(&root_path) {
        return Err("Access denied: workspace folder is outside authorized scope".to_string());
    }

    tokio::task::spawn_blocking(move || scan_workspace_tree(&root_path))
        .await
        .map_err(|e| format!("Workspace refresh task failed: {e}"))?
}

#[tauri::command]
pub async fn watch_standalone_file(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    watcher: State<'_, WatcherManager>,
    path: String,
) -> Result<WatchFileResult, String> {
    let file_path = PathBuf::from(&path);
    if !state.is_path_authorized(&file_path) {
        return Err("Access denied: file path is outside authorized scope".to_string());
    }
    let canonical = file_path
        .canonicalize()
        .map_err(|e| format!("Failed to resolve file path: {e}"))?;
    let mtime_ms = file_mtime_ms(&canonical);
    let asset_token = canonical
        .parent()
        .and_then(|parent| state.register_asset_root(parent).ok());
    let outcome = if let Some(parent) = canonical.parent() {
        watcher.watch_standalone_parent(&app, window.label().to_string(), parent.to_path_buf())?
    } else {
        crate::watcher::WatchParentOutcome {
            evicted_dir: None,
            watched_extra_count: 0,
            max_extra_parents: crate::watcher::DEFAULT_MAX_EXTRA_STANDALONE_PARENTS,
        }
    };
    Ok(WatchFileResult {
        path: canonical.to_string_lossy().to_string(),
        mtime_ms,
        asset_token,
        evicted_dir: outcome.evicted_dir.map(|p| p.to_string_lossy().to_string()),
        watched_extra_count: outcome.watched_extra_count,
        max_extra_parents: outcome.max_extra_parents,
    })
}

#[tauri::command]
pub async fn sync_watched_files(
    window: WebviewWindow,
    state: State<'_, AppState>,
    watcher: State<'_, WatcherManager>,
    paths: Vec<String>,
) -> Result<usize, String> {
    let mut keep_parents = HashSet::new();
    for raw in paths {
        let p = PathBuf::from(&raw);
        if !state.is_path_authorized(&p) {
            continue;
        }
        let resolved = p.canonicalize().unwrap_or(p);
        if let Some(parent) = resolved.parent() {
            keep_parents.insert(parent.to_path_buf());
        }
    }
    Ok(watcher.sync_standalone_parents(window.label(), &keep_parents))
}

#[tauri::command]
pub async fn create_file(
    state: State<'_, AppState>,
    parent: String,
    name: String,
) -> Result<FileNode, String> {
    create_file_inner(&state, Path::new(&parent), &name)
}

#[tauri::command]
pub async fn create_dir(
    state: State<'_, AppState>,
    parent: String,
    name: String,
) -> Result<FileNode, String> {
    create_dir_inner(&state, Path::new(&parent), &name)
}

#[tauri::command]
pub async fn rename_entry(
    state: State<'_, AppState>,
    from: String,
    new_name: String,
) -> Result<FileNode, String> {
    rename_entry_inner(&state, Path::new(&from), &new_name)
}

#[tauri::command]
pub async fn move_entry(
    state: State<'_, AppState>,
    from: String,
    target_dir: String,
) -> Result<FileNode, String> {
    move_entry_inner(&state, Path::new(&from), Path::new(&target_dir))
}

#[tauri::command]
pub async fn delete_entry(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let target = Path::new(&path);
    if !state.is_path_authorized(target) {
        return Err("Access denied: path is outside authorized workspace".to_string());
    }
    let canonical = target
        .canonicalize()
        .map_err(|e| format!("Failed to resolve delete path: {e}"))?;
    let parent = canonical
        .parent()
        .ok_or_else(|| "Cannot delete filesystem root".to_string())?;
    if !state.is_path_authorized(parent) {
        return Err("Access denied: cannot delete workspace root folder".to_string());
    }

    state.record_self_write(&canonical);
    tokio::task::spawn_blocking(move || trash::delete(&canonical))
        .await
        .map_err(|e| format!("Trash task failed: {e}"))?
        .map_err(|e| format!("Failed to move entry to recycle bin: {e}"))
}

#[tauri::command]
pub async fn reveal_in_explorer(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<(), String> {
    let target = Path::new(&path);
    if !state.is_path_authorized(target) {
        return Err("Access denied: path is outside authorized scope".to_string());
    }
    let canonical = target
        .canonicalize()
        .map_err(|e| format!("Failed to resolve path: {e}"))?;

    app.opener()
        .reveal_item_in_dir(canonical)
        .map_err(|e| format!("Failed to reveal item in file manager: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn scans_workspace_filtering_ignored_dirs_and_sorting_dirs_first() {
        let dir = tempdir().expect("create tempdir");
        fs::create_dir_all(dir.path().join(".git")).expect("create .git");
        fs::create_dir_all(dir.path().join("node_modules/pkg")).expect("create node_modules");
        fs::create_dir_all(dir.path().join("zeta")).expect("create zeta");
        fs::create_dir_all(dir.path().join("Alpha")).expect("create Alpha");
        fs::write(dir.path().join("readme.md"), "# Root").expect("write readme");
        fs::write(dir.path().join("Alpha/note.md"), "# Note").expect("write note");
        fs::write(dir.path().join("binary.png"), b"png").expect("write binary");

        let tree = scan_workspace_tree(dir.path()).expect("scan tree");
        let children = tree.children.expect("root children");
        let names: Vec<_> = children.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, vec!["Alpha", "zeta", "readme.md"]);
        assert!(children[0].is_dir);
        assert_eq!(children[0].children.as_ref().unwrap()[0].name, "note.md");
    }

    #[test]
    fn performs_authorized_crud_and_blocks_traversal_and_self_move() {
        let dir = tempdir().expect("create tempdir");
        let state = AppState::new();
        state.authorize_root(dir.path()).expect("authorize root");

        // Create folder and file
        let folder = create_dir_inner(&state, dir.path(), "guides").expect("create dir");
        let created = create_file_inner(&state, dir.path(), "intro").expect("create file");
        assert_eq!(created.name, "intro.md");

        // Invalid names blocked (including Windows reserved device names)
        assert!(create_file_inner(&state, dir.path(), "../escape.md").is_err());
        assert!(create_file_inner(&state, dir.path(), "a/b.md").is_err());
        assert!(create_file_inner(&state, dir.path(), "CON.md").is_err());
        assert!(create_file_inner(&state, dir.path(), "nul").is_err());

        // Rename
        let renamed =
            rename_entry_inner(&state, Path::new(&created.path), "overview.md").expect("rename");
        assert_eq!(renamed.name, "overview.md");

        // Case-only rename (e.g. overview.md -> OVERVIEW.md) MUST succeed on Windows/macOS too
        let case_renamed = rename_entry_inner(&state, Path::new(&renamed.path), "OVERVIEW.md")
            .expect("case-only rename");
        assert_eq!(case_renamed.name, "OVERVIEW.md");
        assert!(Path::new(&case_renamed.path).exists());

        // Move file into folder
        let moved = move_entry_inner(
            &state,
            Path::new(&case_renamed.path),
            Path::new(&folder.path),
        )
        .expect("move file");
        assert!(Path::new(&moved.path).exists());

        // Cannot move directory into itself
        assert!(
            move_entry_inner(&state, Path::new(&folder.path), Path::new(&folder.path)).is_err()
        );
    }

    #[test]
    fn scans_large_1000_file_nested_workspace_quickly() {
        let dir = tempdir().expect("create tempdir");
        for folder_idx in 0..20 {
            let sub = dir.path().join(format!("dir_{folder_idx:02}"));
            fs::create_dir_all(&sub).expect("create sub");
            for file_idx in 0..50 {
                fs::write(sub.join(format!("note_{file_idx:02}.md")), "# Note\n")
                    .expect("write note");
            }
        }

        let started = std::time::Instant::now();
        let tree = scan_workspace_tree(dir.path()).expect("scan 1000 files");
        let elapsed = started.elapsed();

        let top_dirs = tree.children.expect("top dirs");
        assert_eq!(top_dirs.len(), 20);
        let total_files: usize = top_dirs
            .iter()
            .map(|d| d.children.as_ref().map_or(0, Vec::len))
            .sum();
        assert_eq!(total_files, 1000);
        assert!(
            elapsed.as_secs() < 5,
            "1000-file scan took too long: {elapsed:?}"
        );
    }
}
