use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

use crate::state::AppState;
use crate::sync_ext::lock_or_recover;

const DEBOUNCE_DURATION: Duration = Duration::from_millis(300);
const MAX_EXTRA_STANDALONE_PARENTS: usize = 32;

const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    ".idea",
    ".vscode",
    ".next",
    ".nuxt",
    "__pycache__",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeChangedPayload {
    pub root: String,
    pub paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveFileModifiedPayload {
    pub path: String,
    pub mtime_ms: u64,
}

/// Manages independent filesystem watchers per document window label so opening a
/// second window or standalone file never tears down another window's workspace watcher.
#[derive(Default)]
pub struct WatcherManager {
    watchers: Mutex<HashMap<String, ActiveWatcher>>,
}

struct ActiveWatcher {
    root: PathBuf,
    is_workspace: bool,
    extra_parents: HashSet<PathBuf>,
    debouncer: Debouncer<RecommendedWatcher>,
}

pub fn should_ignore_path(path: &Path) -> bool {
    for component in path.components() {
        if let std::path::Component::Normal(os_name) = component {
            if let Some(name) = os_name.to_str() {
                if IGNORED_DIRS.contains(&name) {
                    return true;
                }
                // Ignore temp files created during atomic writes (e.g. `.tmpXXXXXX`)
                if name.starts_with(".tmp") || name == ".DS_Store" || name == "Thumbs.db" {
                    return true;
                }
            }
        }
    }
    false
}

fn is_markdown_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| {
            matches!(
                ext.to_ascii_lowercase().as_str(),
                "md" | "markdown" | "mdown" | "mkd"
            )
        })
        .unwrap_or(false)
}

fn file_mtime_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|dur| dur.as_millis() as u64)
        .unwrap_or(0)
}

impl WatcherManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn watch_workspace(
        &self,
        app: &AppHandle,
        window_label: String,
        root: PathBuf,
    ) -> Result<(), String> {
        self.start_watching(app, window_label, root, true)
    }

    pub fn watch_standalone_parent(
        &self,
        app: &AppHandle,
        window_label: String,
        parent: PathBuf,
    ) -> Result<(), String> {
        {
            let mut guard = lock_or_recover(&self.watchers);
            if let Some(active) = guard.get_mut(&window_label) {
                if active.is_workspace && parent.starts_with(&active.root) {
                    return Ok(());
                }
                if active.root == parent || active.extra_parents.contains(&parent) {
                    return Ok(());
                }
                // Additively watch additional standalone directories on the existing
                // debouncer so multi-tab files across different folders (or outside an
                // open workspace) keep firing external modification events simultaneously.
                if active.extra_parents.len() < MAX_EXTRA_STANDALONE_PARENTS {
                    active
                        .debouncer
                        .watcher()
                        .watch(&parent, RecursiveMode::NonRecursive)
                        .map_err(|e| format!("Failed to watch standalone directory: {e}"))?;
                    active.extra_parents.insert(parent);
                }
                return Ok(());
            }
        }
        self.start_watching(app, window_label, parent, false)
    }

    pub fn unwatch_window(&self, window_label: &str) {
        let mut guard = lock_or_recover(&self.watchers);
        guard.remove(window_label);
    }

    #[cfg(test)]
    fn active_watcher_count(&self) -> usize {
        lock_or_recover(&self.watchers).len()
    }

    fn start_watching(
        &self,
        app: &AppHandle,
        window_label: String,
        root: PathBuf,
        is_workspace: bool,
    ) -> Result<(), String> {
        let app_handle = app.clone();
        let watched_root = root.clone();

        let mut debouncer = new_debouncer(DEBOUNCE_DURATION, move |res: DebounceEventResult| {
            let Ok(events) = res else {
                return;
            };

            let state = app_handle.state::<AppState>();
            let mut seen = HashSet::new();
            let mut changed_paths = Vec::new();

            for event in events {
                let raw_path = event.path;
                if should_ignore_path(&raw_path) {
                    continue;
                }

                let normalized = raw_path.canonicalize().unwrap_or(raw_path);
                if !seen.insert(normalized.clone()) {
                    continue;
                }

                if state.is_recent_self_write(&normalized) {
                    continue;
                }

                let path_str = normalized.to_string_lossy().to_string();
                if is_workspace && normalized.starts_with(&watched_root) {
                    changed_paths.push(path_str.clone());
                }

                if is_markdown_extension(&normalized) && normalized.is_file() {
                    let mtime_ms = file_mtime_ms(&normalized);
                    let _ = app_handle.emit(
                        "fs:active-file-modified",
                        ActiveFileModifiedPayload {
                            path: path_str,
                            mtime_ms,
                        },
                    );
                }
            }

            if is_workspace && !changed_paths.is_empty() {
                let _ = app_handle.emit(
                    "fs:tree-changed",
                    TreeChangedPayload {
                        root: watched_root.to_string_lossy().to_string(),
                        paths: changed_paths,
                    },
                );
            }
        })
        .map_err(|e| format!("Failed to initialize file watcher: {e}"))?;

        let mode = if is_workspace {
            RecursiveMode::Recursive
        } else {
            RecursiveMode::NonRecursive
        };

        debouncer
            .watcher()
            .watch(&root, mode)
            .map_err(|e| format!("Failed to watch directory: {e}"))?;

        let mut guard = lock_or_recover(&self.watchers);
        guard.insert(
            window_label,
            ActiveWatcher {
                root,
                is_workspace,
                extra_parents: HashSet::new(),
                debouncer,
            },
        );

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_vcs_build_and_temp_paths() {
        assert!(should_ignore_path(Path::new("/repo/.git/index")));
        assert!(should_ignore_path(Path::new("/repo/node_modules/pkg/a.md")));
        assert!(should_ignore_path(Path::new("/repo/notes/.tmpAbCd12")));
        assert!(should_ignore_path(Path::new("/repo/.DS_Store")));
        assert!(!should_ignore_path(Path::new("/repo/notes/chapter-1.md")));
    }

    #[test]
    fn unwatch_window_is_safe_and_isolated_by_label() {
        let manager = WatcherManager::new();
        assert_eq!(manager.active_watcher_count(), 0);
        manager.unwatch_window("non-existent");
        assert_eq!(manager.active_watcher_count(), 0);
    }
}
