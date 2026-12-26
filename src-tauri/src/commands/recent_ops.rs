use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

use crate::commands::fs_ops::atomic_write_bytes;
use crate::state::AppState;
use crate::sync_ext::lock_or_recover;

const RECENT_FILE_NAME: &str = "recent.json";
const MAX_RECENT_FILES: usize = 12;
const MAX_RECENT_WORKSPACES: usize = 8;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub path: String,
    pub name: String,
    pub last_opened_ms: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecentStoreData {
    #[serde(default)]
    pub files: Vec<RecentEntry>,
    #[serde(default)]
    pub workspaces: Vec<RecentEntry>,
    #[serde(default)]
    pub last_file: Option<String>,
    #[serde(default)]
    pub last_workspace: Option<String>,
}

fn store_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn normalize_for_compare(raw: &str) -> String {
    let cleaned = raw.replace('\\', "/");
    let stripped = cleaned.strip_prefix("//?/").unwrap_or(&cleaned);
    if cfg!(target_os = "windows") {
        stripped.to_ascii_lowercase()
    } else {
        stripped.to_string()
    }
}

fn same_path(a: &str, b: &str) -> bool {
    normalize_for_compare(a) == normalize_for_compare(b)
}

fn display_name_for_path(path: &Path) -> String {
    path.file_name()
        .and_then(|n| n.to_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string())
}

fn recent_store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let config_dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed to resolve app config directory: {e}"))?;
    Ok(config_dir.join(RECENT_FILE_NAME))
}

fn read_store_unlocked(store_path: &Path) -> RecentStoreData {
    let Ok(bytes) = fs::read(store_path) else {
        return RecentStoreData::default();
    };
    serde_json::from_slice::<RecentStoreData>(&bytes).unwrap_or_default()
}

fn write_store_unlocked(store_path: &Path, data: &RecentStoreData) -> Result<(), String> {
    if let Some(parent) = store_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create config directory for recent store: {e}"))?;
    }
    let json = serde_json::to_vec_pretty(data)
        .map_err(|e| format!("Failed to serialize recent store: {e}"))?;
    atomic_write_bytes(store_path, &json)
}

fn prune_missing(data: &mut RecentStoreData) -> bool {
    let before_files = data.files.len();
    let before_workspaces = data.workspaces.len();
    let before_last_file = data.last_file.clone();
    let before_last_ws = data.last_workspace.clone();

    data.files.retain(|entry| Path::new(&entry.path).is_file());
    data.workspaces
        .retain(|entry| Path::new(&entry.path).is_dir());

    if let Some(ref lf) = data.last_file {
        if !Path::new(lf).is_file() {
            data.last_file = None;
        }
    }
    if let Some(ref lw) = data.last_workspace {
        if !Path::new(lw).is_dir() {
            data.last_workspace = None;
        }
    }

    data.files.len() != before_files
        || data.workspaces.len() != before_workspaces
        || data.last_file != before_last_file
        || data.last_workspace != before_last_ws
}

fn record_file_at(store_path: &Path, path_str: &str) -> Result<RecentStoreData, String> {
    let _guard = lock_or_recover(store_lock());
    let mut data = read_store_unlocked(store_path);
    let path = Path::new(path_str);
    let entry = RecentEntry {
        path: path_str.to_string(),
        name: display_name_for_path(path),
        last_opened_ms: now_ms(),
    };

    data.files.retain(|e| !same_path(&e.path, path_str));
    data.files.insert(0, entry);
    data.files.truncate(MAX_RECENT_FILES);
    data.last_file = Some(path_str.to_string());

    write_store_unlocked(store_path, &data)?;
    Ok(data)
}

fn record_workspace_at(store_path: &Path, path_str: &str) -> Result<RecentStoreData, String> {
    let _guard = lock_or_recover(store_lock());
    let mut data = read_store_unlocked(store_path);
    let path = Path::new(path_str);
    let entry = RecentEntry {
        path: path_str.to_string(),
        name: display_name_for_path(path),
        last_opened_ms: now_ms(),
    };

    data.workspaces.retain(|e| !same_path(&e.path, path_str));
    data.workspaces.insert(0, entry);
    data.workspaces.truncate(MAX_RECENT_WORKSPACES);
    data.last_workspace = Some(path_str.to_string());

    write_store_unlocked(store_path, &data)?;
    Ok(data)
}

fn get_recent_at(store_path: &Path) -> RecentStoreData {
    let _guard = lock_or_recover(store_lock());
    let mut data = read_store_unlocked(store_path);
    if prune_missing(&mut data) {
        let _ = write_store_unlocked(store_path, &data);
    }
    data
}

fn clear_recent_at(store_path: &Path) -> Result<RecentStoreData, String> {
    let _guard = lock_or_recover(store_lock());
    let empty = RecentStoreData::default();
    write_store_unlocked(store_path, &empty)?;
    Ok(empty)
}

fn authorize_recent_file_at(
    store_path: &Path,
    state: &AppState,
    requested_path: &str,
) -> Result<String, String> {
    let target = Path::new(requested_path);

    // If already authorized in the current session, simply validate and return canonical path.
    if state.is_path_authorized(target) {
        let canonical = target
            .canonicalize()
            .map_err(|e| format!("Failed to resolve file path: {e}"))?;
        if !canonical.is_file() {
            return Err("Recent file no longer exists on disk".to_string());
        }
        if let Some(parent) = canonical.parent() {
            let _ = state.register_asset_root(parent);
        }
        return Ok(canonical.to_string_lossy().to_string());
    }

    let trusted = {
        let _guard = lock_or_recover(store_lock());
        let data = read_store_unlocked(store_path);
        data.files
            .iter()
            .any(|e| same_path(&e.path, requested_path))
            || data
                .last_file
                .as_deref()
                .is_some_and(|lf| same_path(lf, requested_path))
    };

    if !trusted {
        return Err("Access denied: file is not in trusted recent history".to_string());
    }

    if !target.is_file() {
        return Err("Recent file no longer exists on disk".to_string());
    }

    let canonical = state.authorize_file(target)?;
    if let Some(parent) = canonical.parent() {
        let _ = state.register_asset_root(parent);
    }
    Ok(canonical.to_string_lossy().to_string())
}

fn authorize_recent_workspace_at(
    store_path: &Path,
    state: &AppState,
    requested_path: &str,
) -> Result<String, String> {
    let target = Path::new(requested_path);

    if state.is_path_authorized(target) {
        let canonical = target
            .canonicalize()
            .map_err(|e| format!("Failed to resolve workspace directory: {e}"))?;
        if !canonical.is_dir() {
            return Err("Recent workspace folder no longer exists on disk".to_string());
        }
        let _ = state.register_asset_root(&canonical);
        return Ok(canonical.to_string_lossy().to_string());
    }

    let trusted = {
        let _guard = lock_or_recover(store_lock());
        let data = read_store_unlocked(store_path);
        data.workspaces
            .iter()
            .any(|e| same_path(&e.path, requested_path))
            || data
                .last_workspace
                .as_deref()
                .is_some_and(|lw| same_path(lw, requested_path))
    };

    if !trusted {
        return Err("Access denied: workspace is not in trusted recent history".to_string());
    }

    if !target.is_dir() {
        return Err("Recent workspace folder no longer exists on disk".to_string());
    }

    let canonical = state.authorize_root(target)?;
    let _ = state.register_asset_root(&canonical);
    Ok(canonical.to_string_lossy().to_string())
}

#[cfg(any(target_os = "macos", test))]
pub fn get_recent_snapshot(app: &AppHandle) -> RecentStoreData {
    recent_store_path(app)
        .map(|store_path| get_recent_at(&store_path))
        .unwrap_or_default()
}

pub fn record_recent_file(app: &AppHandle, path_str: &str) {
    if let Ok(store_path) = recent_store_path(app) {
        if let Ok(updated) = record_file_at(&store_path, path_str) {
            let _ = app.emit("recent:updated", &updated);
            crate::menu::refresh_native_menu(app);
        }
    }
}

pub fn record_recent_workspace(app: &AppHandle, path_str: &str) {
    if let Ok(store_path) = recent_store_path(app) {
        if let Ok(updated) = record_workspace_at(&store_path, path_str) {
            let _ = app.emit("recent:updated", &updated);
            crate::menu::refresh_native_menu(app);
        }
    }
}

#[tauri::command]
pub async fn get_recent_items(app: AppHandle) -> Result<RecentStoreData, String> {
    let store_path = recent_store_path(&app)?;
    tokio::task::spawn_blocking(move || get_recent_at(&store_path))
        .await
        .map_err(|e| format!("Failed to load recent items: {e}"))
}

#[tauri::command]
pub async fn clear_recent_items(app: AppHandle) -> Result<RecentStoreData, String> {
    let store_path = recent_store_path(&app)?;
    let updated = tokio::task::spawn_blocking(move || clear_recent_at(&store_path))
        .await
        .map_err(|e| format!("Failed to clear recent items: {e}"))??;
    let _ = app.emit("recent:updated", &updated);
    crate::menu::refresh_native_menu(&app);
    Ok(updated)
}

#[tauri::command]
pub async fn authorize_recent_file(app: AppHandle, path: String) -> Result<String, String> {
    let store_path = recent_store_path(&app)?;
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        authorize_recent_file_at(&store_path, &state, &path)
    })
    .await
    .map_err(|e| format!("Failed to authorize recent file: {e}"))?
}

#[tauri::command]
pub async fn authorize_recent_workspace(app: AppHandle, path: String) -> Result<String, String> {
    let store_path = recent_store_path(&app)?;
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        authorize_recent_workspace_at(&store_path, &state, &path)
    })
    .await
    .map_err(|e| format!("Failed to authorize recent workspace: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn records_deduplicates_caps_and_prunes_missing_entries() {
        let dir = tempdir().expect("create tempdir");
        let store_path = dir.path().join("recent.json");

        // Create 15 markdown files to verify MAX_RECENT_FILES cap and LRU deduplication
        let mut created_files = Vec::new();
        for i in 0..15 {
            let file = dir.path().join(format!("note-{i}.md"));
            fs::write(&file, "# Note").expect("write note");
            record_file_at(&store_path, &file.to_string_lossy()).expect("record file");
            created_files.push(file);
        }

        // Re-opening note-0 moves it to the top without duplicating
        let first_str = created_files[0].to_string_lossy().to_string();
        let data = record_file_at(&store_path, &first_str).expect("re-record note-0");
        assert_eq!(data.files.len(), MAX_RECENT_FILES);
        assert!(same_path(&data.files[0].path, &first_str));
        assert_eq!(data.last_file.as_deref(), Some(first_str.as_str()));

        // Deleting note-0 causes get_recent_at to prune it automatically
        fs::remove_file(&created_files[0]).expect("remove note-0");
        let pruned = get_recent_at(&store_path);
        assert_eq!(pruned.files.len(), MAX_RECENT_FILES - 1);
        assert!(pruned.last_file.is_none());

        // Workspace cap & pruning
        let ws = dir.path().join("workspace-a");
        fs::create_dir(&ws).expect("create workspace dir");
        record_workspace_at(&store_path, &ws.to_string_lossy()).expect("record workspace");
        let after_ws = get_recent_at(&store_path);
        assert_eq!(after_ws.workspaces.len(), 1);
        assert!(after_ws.last_workspace.is_some());

        fs::remove_dir(&ws).expect("remove workspace dir");
        let after_prune_ws = get_recent_at(&store_path);
        assert!(after_prune_ws.workspaces.is_empty());
        assert!(after_prune_ws.last_workspace.is_none());

        // Clear resets everything
        let cleared = clear_recent_at(&store_path).expect("clear recent");
        assert!(cleared.files.is_empty());
        assert!(cleared.workspaces.is_empty());
        assert!(cleared.last_file.is_none());
        assert!(cleared.last_workspace.is_none());
    }

    #[test]
    fn authorizes_only_trusted_recent_paths_and_blocks_arbitrary_paths() {
        let dir = tempdir().expect("create tempdir");
        let store_path = dir.path().join("recent.json");

        let trusted_file = dir.path().join("trusted.md");
        let secret_file = dir.path().join("secret.md");
        fs::write(&trusted_file, "# Allowed").expect("write trusted");
        fs::write(&secret_file, "# Secret").expect("write secret");

        let trusted_ws = dir.path().join("trusted-ws");
        let secret_ws = dir.path().join("secret-ws");
        fs::create_dir(&trusted_ws).expect("mkdir trusted ws");
        fs::create_dir(&secret_ws).expect("mkdir secret ws");

        record_file_at(&store_path, &trusted_file.to_string_lossy()).expect("record trusted file");
        record_workspace_at(&store_path, &trusted_ws.to_string_lossy()).expect("record trusted ws");

        let state = AppState::new();

        // Untrusted paths must be rejected even though they exist on disk
        assert!(
            authorize_recent_file_at(&store_path, &state, &secret_file.to_string_lossy()).is_err()
        );
        assert!(!state.is_path_authorized(&secret_file));

        assert!(
            authorize_recent_workspace_at(&store_path, &state, &secret_ws.to_string_lossy())
                .is_err()
        );
        assert!(!state.is_path_authorized(&secret_ws));

        // Trusted paths are authorized into AppState cleanly
        let ok_file =
            authorize_recent_file_at(&store_path, &state, &trusted_file.to_string_lossy())
                .expect("authorize trusted file");
        assert!(state.is_path_authorized(Path::new(&ok_file)));
        assert!(!state.is_path_authorized(&secret_file));

        let ok_ws =
            authorize_recent_workspace_at(&store_path, &state, &trusted_ws.to_string_lossy())
                .expect("authorize trusted ws");
        assert!(state.is_path_authorized(Path::new(&ok_ws)));

        // Writing recent.json into a not-yet-created nested config directory succeeds cleanly
        let nested_store = dir
            .path()
            .join("fresh-config")
            .join("sub")
            .join("recent.json");
        record_file_at(&nested_store, &trusted_file.to_string_lossy())
            .expect("auto-create missing config dir");
        assert!(nested_store.is_file());
    }
}
