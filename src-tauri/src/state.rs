use std::collections::{HashMap, HashSet};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, RwLock};
use std::time::{Duration, Instant};

const SELF_WRITE_TTL: Duration = Duration::from_millis(500);

#[derive(Debug, PartialEq, Eq)]
pub enum AssetResolveError {
    Forbidden(&'static str),
    NotFound,
}

#[derive(Default)]
pub struct AppState {
    authorized_roots: RwLock<Vec<PathBuf>>,
    authorized_files: RwLock<HashSet<PathBuf>>,
    asset_roots: RwLock<HashMap<String, PathBuf>>,
    self_write_guard: Mutex<HashMap<PathBuf, Instant>>,
    pending_open_files: Mutex<Vec<String>>,
    next_token_id: AtomicU64,
    next_window_id: AtomicU64,
}

impl AppState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn next_window_label(&self) -> String {
        let id = self.next_window_id.fetch_add(1, Ordering::Relaxed) + 1;
        format!("doc-{id}")
    }

    pub fn authorize_root(&self, dir: &Path) -> Result<PathBuf, String> {
        let canonical = dir
            .canonicalize()
            .map_err(|e| format!("Failed to canonicalize directory: {e}"))?;
        if !canonical.is_dir() {
            return Err("Path is not a directory".to_string());
        }
        let mut roots = self.authorized_roots.write().expect("poisoned lock");
        if !roots.iter().any(|existing| existing == &canonical) {
            roots.push(canonical.clone());
        }
        Ok(canonical)
    }

    pub fn authorize_file(&self, file: &Path) -> Result<PathBuf, String> {
        let canonical = file
            .canonicalize()
            .map_err(|e| format!("Failed to canonicalize file: {e}"))?;
        if !canonical.is_file() {
            return Err("Path is not a file".to_string());
        }
        let mut files = self.authorized_files.write().expect("poisoned lock");
        files.insert(canonical.clone());
        Ok(canonical)
    }

    /// Authorizes a target file path chosen via native Save Dialog (file may not exist yet).
    pub fn authorize_save_target(&self, file: &Path) -> Result<PathBuf, String> {
        let parent = file
            .parent()
            .ok_or_else(|| "Save target has no parent directory".to_string())?;
        let file_name = file
            .file_name()
            .ok_or_else(|| "Save target has no file name".to_string())?;
        let canonical_parent = parent
            .canonicalize()
            .map_err(|e| format!("Failed to canonicalize parent directory: {e}"))?;
        if !canonical_parent.is_dir() {
            return Err("Parent path is not a directory".to_string());
        }
        let normalized_target = canonical_parent.join(file_name);
        let mut files = self.authorized_files.write().expect("poisoned lock");
        files.insert(normalized_target.clone());
        Ok(normalized_target)
    }

    pub fn is_path_authorized(&self, path: &Path) -> bool {
        let Ok(canonical) = path.canonicalize() else {
            return false;
        };

        let files = self.authorized_files.read().expect("poisoned lock");
        if files.contains(&canonical) {
            return true;
        }
        drop(files);

        let roots = self.authorized_roots.read().expect("poisoned lock");
        roots.iter().any(|root| canonical.starts_with(root))
    }

    pub fn is_save_target_authorized(&self, path: &Path) -> bool {
        if self.is_path_authorized(path) {
            return true;
        }

        let Some(parent) = path.parent() else {
            return false;
        };
        let Some(file_name) = path.file_name() else {
            return false;
        };
        let Ok(canonical_parent) = parent.canonicalize() else {
            return false;
        };
        let normalized_target = canonical_parent.join(file_name);

        let files = self.authorized_files.read().expect("poisoned lock");
        if files.contains(&normalized_target) {
            return true;
        }
        drop(files);

        let roots = self.authorized_roots.read().expect("poisoned lock");
        roots.iter().any(|root| normalized_target.starts_with(root))
    }

    pub fn record_self_write(&self, path: &Path) {
        let key = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
        let mut guard = self.self_write_guard.lock().expect("poisoned lock");
        let now = Instant::now();
        guard.retain(|_, recorded_at| now.saturating_duration_since(*recorded_at) < SELF_WRITE_TTL);
        guard.insert(key, now);
    }

    pub fn is_recent_self_write(&self, path: &Path) -> bool {
        let key = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
        let mut guard = self.self_write_guard.lock().expect("poisoned lock");
        let now = Instant::now();
        guard.retain(|_, recorded_at| now.saturating_duration_since(*recorded_at) < SELF_WRITE_TTL);
        guard.contains_key(&key)
    }

    /// Registers a directory strictly for read-only `taut-img://` image serving.
    /// Intentionally does NOT escalate the directory into `authorized_roots`, so opening
    /// a single standalone `.md` file never grants read/write access to sibling files.
    pub fn register_asset_root(&self, dir: &Path) -> Result<String, String> {
        let canonical = dir
            .canonicalize()
            .map_err(|e| format!("Failed to canonicalize asset root: {e}"))?;
        if !canonical.is_dir() {
            return Err("Asset root path is not a directory".to_string());
        }
        let mut map = self.asset_roots.write().expect("poisoned lock");
        if let Some((token, _)) = map.iter().find(|(_, existing)| *existing == &canonical) {
            return Ok(token.clone());
        }
        let id = self.next_token_id.fetch_add(1, Ordering::Relaxed) + 1;
        let token = format!("tok-{id}");
        map.insert(token.clone(), canonical);
        Ok(token)
    }

    pub fn resolve_asset_path(
        &self,
        token: &str,
        relative_path: &str,
    ) -> Result<PathBuf, AssetResolveError> {
        if token.is_empty() || relative_path.is_empty() || relative_path.contains('\0') {
            return Err(AssetResolveError::Forbidden("invalid asset request"));
        }

        let root = {
            let map = self.asset_roots.read().expect("poisoned lock");
            map.get(token).cloned()
        }
        .ok_or(AssetResolveError::Forbidden("unregistered asset token"))?;

        let normalized_rel = relative_path.replace('\\', "/");
        let rel = Path::new(&normalized_rel);
        let mut clean_rel = PathBuf::new();

        for component in rel.components() {
            match component {
                Component::Normal(part) => clean_rel.push(part),
                Component::CurDir => {}
                Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                    return Err(AssetResolveError::Forbidden("path traversal rejected"));
                }
            }
        }

        if clean_rel.as_os_str().is_empty() {
            return Err(AssetResolveError::Forbidden("empty relative asset path"));
        }

        let candidate = root.join(clean_rel);
        let canonical = candidate
            .canonicalize()
            .map_err(|_| AssetResolveError::NotFound)?;

        if !canonical.starts_with(&root) {
            return Err(AssetResolveError::Forbidden("resolved path escapes root"));
        }

        if !canonical.is_file() {
            return Err(AssetResolveError::NotFound);
        }

        Ok(canonical)
    }

    pub fn push_pending_open_file(&self, path: String) {
        let mut queue = self.pending_open_files.lock().expect("poisoned lock");
        if !queue.contains(&path) {
            queue.push(path);
        }
    }

    pub fn take_pending_open_files(&self) -> Vec<String> {
        let mut queue = self.pending_open_files.lock().expect("poisoned lock");
        std::mem::take(&mut *queue)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn resolves_valid_relative_asset_and_blocks_traversal() {
        let dir = tempdir().expect("create tempdir");
        let assets = dir.path().join("assets");
        fs::create_dir_all(&assets).expect("create assets dir");
        let img = assets.join("sample.png");
        fs::write(&img, b"png-bytes").expect("write sample");

        let state = AppState::new();
        let token = state
            .register_asset_root(dir.path())
            .expect("register root");

        let resolved = state
            .resolve_asset_path(&token, "./assets/sample.png")
            .expect("valid asset should resolve");
        assert_eq!(resolved, img.canonicalize().expect("canonicalize"));

        assert!(matches!(
            state.resolve_asset_path(&token, "../outside.png"),
            Err(AssetResolveError::Forbidden(_))
        ));
        assert!(matches!(
            state.resolve_asset_path(&token, "assets/../../etc/passwd"),
            Err(AssetResolveError::Forbidden(_))
        ));
        assert!(matches!(
            state.resolve_asset_path(&token, "/absolute/path.png"),
            Err(AssetResolveError::Forbidden(_))
        ));
        assert!(matches!(
            state.resolve_asset_path("unknown-tok", "assets/sample.png"),
            Err(AssetResolveError::Forbidden(_))
        ));
        assert_eq!(
            state.resolve_asset_path(&token, "assets/missing.png"),
            Err(AssetResolveError::NotFound)
        );
    }

    #[test]
    fn tracks_authorized_paths_save_targets_and_self_write_guard() {
        let dir = tempdir().expect("create tempdir");
        let doc = dir.path().join("note.md");
        fs::write(&doc, "# Hello").expect("write note");
        let new_doc = dir.path().join("draft.md");

        let state = AppState::new();
        assert!(!state.is_path_authorized(&doc));
        assert!(!state.is_save_target_authorized(&new_doc));

        state.authorize_file(&doc).expect("authorize file");
        assert!(state.is_path_authorized(&doc));

        state
            .authorize_save_target(&new_doc)
            .expect("authorize save target");
        assert!(state.is_save_target_authorized(&new_doc));

        state.record_self_write(&doc);
        assert!(state.is_recent_self_write(&doc));

        state.push_pending_open_file(doc.to_string_lossy().to_string());
        state.push_pending_open_file(doc.to_string_lossy().to_string());
        let drained = state.take_pending_open_files();
        assert_eq!(drained.len(), 1);
        assert!(state.take_pending_open_files().is_empty());
    }

    #[test]
    fn asset_root_registration_does_not_escalate_sibling_file_authorization() {
        let dir = tempdir().expect("create tempdir");
        let doc = dir.path().join("opened.md");
        let sibling = dir.path().join("secret-sibling.md");
        let assets = dir.path().join("assets");
        fs::create_dir_all(&assets).expect("create assets");
        let img = assets.join("pic.png");
        fs::write(&doc, "# Opened").expect("write doc");
        fs::write(&sibling, "# Secret").expect("write sibling");
        fs::write(&img, b"png").expect("write img");

        let state = AppState::new();
        state.authorize_file(&doc).expect("authorize doc");
        let token = state
            .register_asset_root(dir.path())
            .expect("register asset root");

        assert!(state.is_path_authorized(&doc));
        // Sibling files in the same folder must stay unauthorized!
        assert!(!state.is_path_authorized(&sibling));
        assert!(!state.is_save_target_authorized(&sibling));
        // Read-only image serving under the asset root still works cleanly
        assert!(state.resolve_asset_path(&token, "./assets/pic.png").is_ok());
    }
}
