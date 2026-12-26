use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use serde::Serialize;
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

use crate::state::AppState;
use crate::sync_ext::lock_or_recover;

const DEBOUNCE_DURATION: Duration = Duration::from_millis(300);
pub const DEFAULT_MAX_EXTRA_STANDALONE_PARENTS: usize = 64;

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

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveFileModifiedPayload {
    pub path: String,
    pub mtime_ms: u64,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WatchFileResult {
    pub path: String,
    pub mtime_ms: u64,
    pub asset_token: Option<String>,
    pub evicted_dir: Option<String>,
    pub watched_extra_count: usize,
    pub max_extra_parents: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WatchParentOutcome {
    pub evicted_dir: Option<PathBuf>,
    pub watched_extra_count: usize,
    pub max_extra_parents: usize,
}

/// Manages independent filesystem watchers per document window label so opening a
/// second window or standalone file never tears down another window's workspace watcher.
pub struct WatcherManager {
    watchers: Mutex<HashMap<String, ActiveWatcher>>,
    max_extra_parents: usize,
}

impl Default for WatcherManager {
    fn default() -> Self {
        Self::with_max_extra_parents(DEFAULT_MAX_EXTRA_STANDALONE_PARENTS)
    }
}

struct ActiveWatcher {
    root: PathBuf,
    is_workspace: bool,
    /// Ordered by recency (oldest at front, most recently used at back) for deterministic LRU eviction.
    extra_parents: VecDeque<PathBuf>,
    debouncer: Debouncer<RecommendedWatcher>,
}

type WatcherEventCallback =
    Arc<dyn Fn(Vec<ActiveFileModifiedPayload>, Vec<String>) + Send + Sync + 'static>;

pub fn should_ignore_path(path: &Path) -> bool {
    if let Some(file_name) = path.file_name().and_then(|n| n.to_str()) {
        // Ignore temp files created during atomic writes (e.g. `.tmpXXXXXX`) and OS metadata files.
        if file_name.starts_with(".tmp") || file_name == ".DS_Store" || file_name == "Thumbs.db" {
            return true;
        }
    }
    for component in path.components() {
        if let std::path::Component::Normal(os_name) = component {
            if let Some(name) = os_name.to_str() {
                if IGNORED_DIRS.contains(&name) {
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

pub fn file_mtime_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|dur| dur.as_millis() as u64)
        .unwrap_or(0)
}

impl ActiveWatcher {
    fn start(
        root: PathBuf,
        is_workspace: bool,
        is_self_write: Arc<dyn Fn(&Path) -> bool + Send + Sync + 'static>,
        on_events: WatcherEventCallback,
    ) -> Result<Self, String> {
        let watched_root = root.clone();

        let mut debouncer = new_debouncer(DEBOUNCE_DURATION, move |res: DebounceEventResult| {
            let Ok(events) = res else {
                return;
            };

            let mut seen = HashSet::new();
            let mut changed_paths = Vec::new();
            let mut modified_files = Vec::new();

            for event in events {
                let raw_path = event.path;
                if should_ignore_path(&raw_path) {
                    continue;
                }

                let normalized = raw_path.canonicalize().unwrap_or(raw_path);
                if !seen.insert(normalized.clone()) {
                    continue;
                }

                if is_self_write(&normalized) {
                    continue;
                }

                let path_str = normalized.to_string_lossy().to_string();
                if is_workspace && normalized.starts_with(&watched_root) {
                    changed_paths.push(path_str.clone());
                }

                if is_markdown_extension(&normalized) && normalized.is_file() {
                    modified_files.push(ActiveFileModifiedPayload {
                        path: path_str,
                        mtime_ms: file_mtime_ms(&normalized),
                    });
                }
            }

            if !modified_files.is_empty() || !changed_paths.is_empty() {
                on_events(modified_files, changed_paths);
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

        Ok(Self {
            root,
            is_workspace,
            extra_parents: VecDeque::new(),
            debouncer,
        })
    }

    /// Watches an additional standalone parent directory with deterministic LRU eviction
    /// instead of silently dropping directories once `max_extra_parents` is reached.
    fn watch_additional_parent(
        &mut self,
        parent: PathBuf,
        max_extra_parents: usize,
    ) -> Result<WatchParentOutcome, String> {
        if self.is_workspace && parent.starts_with(&self.root) {
            return Ok(WatchParentOutcome {
                evicted_dir: None,
                watched_extra_count: self.extra_parents.len(),
                max_extra_parents,
            });
        }
        if self.root == parent {
            return Ok(WatchParentOutcome {
                evicted_dir: None,
                watched_extra_count: self.extra_parents.len(),
                max_extra_parents,
            });
        }

        if let Some(pos) = self.extra_parents.iter().position(|p| p == &parent) {
            if let Some(existing) = self.extra_parents.remove(pos) {
                self.extra_parents.push_back(existing);
            }
            return Ok(WatchParentOutcome {
                evicted_dir: None,
                watched_extra_count: self.extra_parents.len(),
                max_extra_parents,
            });
        }

        if max_extra_parents == 0 {
            return Err("Standalone watcher limit is configured to zero".to_string());
        }

        // Watch the new directory BEFORE evicting an older slot so an OS error never
        // drops a healthy existing watch.
        self.debouncer
            .watcher()
            .watch(&parent, RecursiveMode::NonRecursive)
            .map_err(|e| format!("Failed to watch standalone directory: {e}"))?;

        let evicted_dir = if self.extra_parents.len() >= max_extra_parents {
            let oldest = self.extra_parents.pop_front();
            if let Some(ref stale) = oldest {
                let _ = self.debouncer.watcher().unwatch(stale);
            }
            oldest
        } else {
            None
        };

        self.extra_parents.push_back(parent);

        Ok(WatchParentOutcome {
            evicted_dir,
            watched_extra_count: self.extra_parents.len(),
            max_extra_parents,
        })
    }

    /// Unwatches any extra standalone directories that no longer back an open tab.
    fn sync_extra_parents(&mut self, keep_parents: &HashSet<PathBuf>) -> usize {
        let mut removed = 0usize;
        let mut retained = VecDeque::with_capacity(self.extra_parents.len());
        while let Some(dir) = self.extra_parents.pop_front() {
            if keep_parents.contains(&dir) {
                retained.push_back(dir);
            } else {
                let _ = self.debouncer.watcher().unwatch(&dir);
                removed += 1;
            }
        }
        self.extra_parents = retained;
        removed
    }
}

impl WatcherManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_max_extra_parents(max_extra_parents: usize) -> Self {
        Self {
            watchers: Mutex::new(HashMap::new()),
            max_extra_parents,
        }
    }

    pub fn watch_workspace(
        &self,
        app: &AppHandle,
        window_label: String,
        root: PathBuf,
    ) -> Result<(), String> {
        let preserved_extra: Vec<PathBuf> = {
            let guard = lock_or_recover(&self.watchers);
            if let Some(prev) = guard.get(&window_label) {
                let mut carry = Vec::new();
                if !prev.is_workspace && !prev.root.starts_with(&root) {
                    carry.push(prev.root.clone());
                }
                for dir in &prev.extra_parents {
                    if !dir.starts_with(&root) {
                        carry.push(dir.clone());
                    }
                }
                carry
            } else {
                Vec::new()
            }
        };

        self.start_watching(app, window_label.clone(), root, true)?;

        if !preserved_extra.is_empty() {
            let mut guard = lock_or_recover(&self.watchers);
            if let Some(active) = guard.get_mut(&window_label) {
                for dir in preserved_extra {
                    let _ = active.watch_additional_parent(dir, self.max_extra_parents);
                }
            }
        }
        Ok(())
    }

    pub fn watch_standalone_parent(
        &self,
        app: &AppHandle,
        window_label: String,
        parent: PathBuf,
    ) -> Result<WatchParentOutcome, String> {
        {
            let mut guard = lock_or_recover(&self.watchers);
            if let Some(active) = guard.get_mut(&window_label) {
                return active.watch_additional_parent(parent, self.max_extra_parents);
            }
        }
        self.start_watching(app, window_label, parent, false)?;
        Ok(WatchParentOutcome {
            evicted_dir: None,
            watched_extra_count: 0,
            max_extra_parents: self.max_extra_parents,
        })
    }

    pub fn sync_standalone_parents(
        &self,
        window_label: &str,
        keep_parents: &HashSet<PathBuf>,
    ) -> usize {
        let mut guard = lock_or_recover(&self.watchers);
        let Some(active) = guard.get_mut(window_label) else {
            return 0;
        };
        active.sync_extra_parents(keep_parents)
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
        let app_for_self_write = app.clone();
        let app_for_emit = app.clone();
        let root_str = root.to_string_lossy().to_string();

        let watcher = ActiveWatcher::start(
            root,
            is_workspace,
            Arc::new(move |normalized| {
                let state = app_for_self_write.state::<AppState>();
                state.is_recent_self_write(normalized)
            }),
            Arc::new(move |modified_files, changed_paths| {
                for payload in modified_files {
                    let _ = app_for_emit.emit("fs:active-file-modified", payload);
                }
                if is_workspace && !changed_paths.is_empty() {
                    let _ = app_for_emit.emit(
                        "fs:tree-changed",
                        TreeChangedPayload {
                            root: root_str.clone(),
                            paths: changed_paths,
                        },
                    );
                }
            }),
        )?;

        let mut guard = lock_or_recover(&self.watchers);
        guard.insert(window_label, watcher);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::fs_ops::atomic_write_bytes;
    use std::sync::mpsc;
    use tempfile::tempdir;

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

    #[test]
    fn real_watcher_detects_external_modification_and_suppresses_self_writes() {
        let dir = tempdir().expect("create tempdir");
        let root = dir.path().canonicalize().expect("canonicalize tempdir");
        let file = root.join("note.md");
        fs::write(&file, "# Initial\n").expect("write initial");

        let app_state = Arc::new(AppState::new());
        let state_for_check = Arc::clone(&app_state);
        let (tx, rx) = mpsc::channel::<ActiveFileModifiedPayload>();

        let _watcher = ActiveWatcher::start(
            root.clone(),
            false,
            Arc::new(move |p| state_for_check.is_recent_self_write(p)),
            Arc::new(move |modified, _| {
                for item in modified {
                    let _ = tx.send(item);
                }
            }),
        )
        .expect("start real watcher");

        // 1. Self-write recorded in AppState must NOT trigger a false-positive conflict event.
        app_state.record_self_write(&file);
        atomic_write_bytes(&file, b"# Self Saved\n").expect("atomic self write");
        assert!(
            rx.recv_timeout(Duration::from_millis(650)).is_err(),
            "self-write should be suppressed by watcher"
        );

        // 2. Wait for self-write suppression window (~1.5s) or write a different file externally.
        let external_file = root.join("external.md");
        fs::write(&external_file, "# Created externally\n").expect("write external file");
        std::thread::sleep(Duration::from_millis(50));
        fs::write(&external_file, "# Modified externally v2\n").expect("modify external file");

        let received = rx
            .recv_timeout(Duration::from_secs(3))
            .expect("watcher should emit event for external markdown edit");
        let received_canon = PathBuf::from(&received.path)
            .canonicalize()
            .unwrap_or_else(|_| PathBuf::from(&received.path));
        let expected_canon = external_file
            .canonicalize()
            .expect("canonicalize external file");
        assert_eq!(received_canon, expected_canon);
        assert!(received.mtime_ms > 0);
    }

    #[test]
    fn real_watcher_evicts_lru_beyond_32_directories_and_still_detects_edits_in_35th_dir() {
        let base = tempdir().expect("create base tempdir");
        let base_canon = base.path().canonicalize().expect("canonicalize base");

        let mut dirs = Vec::new();
        for i in 0..35 {
            let sub = base_canon.join(format!("dir-{i:02}"));
            fs::create_dir(&sub).expect("create sub dir");
            dirs.push(sub);
        }

        let (tx, rx) = mpsc::channel::<ActiveFileModifiedPayload>();
        let mut watcher = ActiveWatcher::start(
            dirs[0].clone(),
            false,
            Arc::new(|_| false),
            Arc::new(move |modified, _| {
                for item in modified {
                    let _ = tx.send(item);
                }
            }),
        )
        .expect("start watcher on dir-00");

        // Fill all 32 extra slots (dir-01 .. dir-32): zero evictions yet.
        for dir in &dirs[1..=32] {
            let outcome = watcher
                .watch_additional_parent(dir.clone(), 32)
                .expect("watch dir within cap");
            assert_eq!(outcome.evicted_dir, None);
        }
        assert_eq!(watcher.extra_parents.len(), 32);

        // Adding 33rd extra dir (dir-33) MUST evict LRU dir-01 cleanly instead of silently failing!
        let evict_1 = watcher
            .watch_additional_parent(dirs[33].clone(), 32)
            .expect("watch 33rd extra dir with LRU eviction");
        assert_eq!(evict_1.evicted_dir, Some(dirs[1].clone()));
        assert_eq!(evict_1.watched_extra_count, 32);

        // Re-touching dir-02 promotes it to MRU, so adding dir-34 MUST evict dir-03 (not dir-02)!
        let touch_2 = watcher
            .watch_additional_parent(dirs[2].clone(), 32)
            .expect("promote dir-02 to MRU");
        assert_eq!(touch_2.evicted_dir, None);

        let evict_2 = watcher
            .watch_additional_parent(dirs[34].clone(), 32)
            .expect("watch 34th extra dir (35th total directory)");
        assert_eq!(evict_2.evicted_dir, Some(dirs[3].clone()));
        assert!(watcher.extra_parents.contains(&dirs[2]));
        assert!(watcher.extra_parents.contains(&dirs[34]));

        // Verify the 35th directory (dir-34) is genuinely live on the OS watcher!
        let target_md = dirs[34].join("fresh.md");
        fs::write(&target_md, "# External edit in 35th directory\n").expect("write 35th dir file");

        let event = rx
            .recv_timeout(Duration::from_secs(3))
            .expect("35th directory must still emit real OS modification events");
        let got = PathBuf::from(&event.path)
            .canonicalize()
            .unwrap_or_else(|_| PathBuf::from(&event.path));
        assert_eq!(got, target_md.canonicalize().expect("canon target"));
    }

    #[test]
    fn sync_extra_parents_unwatches_closed_directories_and_reclaims_slots() {
        let base = tempdir().expect("create base tempdir");
        let base_canon = base.path().canonicalize().expect("canonicalize base");
        let dirs: Vec<PathBuf> = (0..6)
            .map(|i| {
                let p = base_canon.join(format!("slot-{i}"));
                fs::create_dir(&p).expect("create slot dir");
                p
            })
            .collect();

        let mut watcher = ActiveWatcher::start(
            dirs[0].clone(),
            false,
            Arc::new(|_| false),
            Arc::new(|_, _| {}),
        )
        .expect("start watcher");

        for dir in &dirs[1..=4] {
            watcher
                .watch_additional_parent(dir.clone(), 4)
                .expect("watch slot");
        }
        assert_eq!(watcher.extra_parents.len(), 4);

        // Close tabs in slot-1 and slot-2 -> keep only slot-3 and slot-4.
        let keep: HashSet<PathBuf> = [dirs[3].clone(), dirs[4].clone()].into_iter().collect();
        let removed = watcher.sync_extra_parents(&keep);
        assert_eq!(removed, 2);
        assert_eq!(watcher.extra_parents.len(), 2);

        // Now adding slot-5 succeeds with NO eviction because slots were reclaimed.
        let outcome = watcher
            .watch_additional_parent(dirs[5].clone(), 4)
            .expect("watch slot-5 into reclaimed space");
        assert_eq!(outcome.evicted_dir, None);
        assert_eq!(outcome.watched_extra_count, 3);
    }
}
