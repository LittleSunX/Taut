use ignore::{WalkBuilder, WalkState};
use regex::RegexBuilder;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tauri::State;

use crate::state::AppState;

const MAX_SEARCH_RESULTS: usize = 500;
const MAX_LINE_PREVIEW_CHARS: usize = 220;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub relative_path: String,
    pub file_name: String,
    pub line: usize,
    pub column: usize,
    pub match_len: usize,
    pub line_text: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchWorkspaceResult {
    pub matches: Vec<SearchMatch>,
    pub truncated: bool,
    pub elapsed_ms: u64,
    pub scanned_files: usize,
}

fn is_searchable_markdown(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|ext| {
            matches!(
                ext.to_ascii_lowercase().as_str(),
                "md" | "markdown" | "mdown" | "mkd" | "txt"
            )
        })
        .unwrap_or(false)
}

fn truncate_snippet(line: &str) -> String {
    if line.chars().count() <= MAX_LINE_PREVIEW_CHARS {
        return line.to_string();
    }
    let mut out: String = line.chars().take(MAX_LINE_PREVIEW_CHARS).collect();
    out.push('…');
    out
}

pub fn search_workspace_inner(
    root: &Path,
    query: &str,
    case_sensitive: bool,
    use_regex: bool,
    max_results: usize,
) -> Result<SearchWorkspaceResult, String> {
    let started = Instant::now();
    let trimmed_query = query;
    if trimmed_query.is_empty() {
        return Ok(SearchWorkspaceResult {
            matches: Vec::new(),
            truncated: false,
            elapsed_ms: 0,
            scanned_files: 0,
        });
    }

    let pattern = if use_regex {
        trimmed_query.to_string()
    } else {
        regex::escape(trimmed_query)
    };

    let regex = Arc::new(
        RegexBuilder::new(&pattern)
            .case_insensitive(!case_sensitive)
            .build()
            .map_err(|e| format!("Invalid search pattern: {e}"))?,
    );

    let canonical_root = root
        .canonicalize()
        .map_err(|e| format!("Failed to resolve workspace root: {e}"))?;
    if !canonical_root.is_dir() {
        return Err("Search root is not a directory".to_string());
    }

    let matches_buf: Arc<Mutex<Vec<SearchMatch>>> = Arc::new(Mutex::new(Vec::new()));
    let truncated_flag = Arc::new(AtomicBool::new(false));
    let scanned_files = Arc::new(AtomicUsize::new(0));
    let root_arc = Arc::new(canonical_root);

    let threads = std::thread::available_parallelism()
        .map(|n| n.get().clamp(2, 8))
        .unwrap_or(4);

    let walker = WalkBuilder::new(root_arc.as_ref())
        .hidden(true)
        .git_ignore(true)
        .git_global(false)
        .git_exclude(true)
        .threads(threads)
        .filter_entry(|entry| {
            let name = entry.file_name().to_str().unwrap_or("");
            !matches!(
                name,
                ".git" | "node_modules" | "target" | "dist" | ".idea" | ".vscode"
            )
        })
        .build_parallel();

    walker.run(|| {
        let regex = Arc::clone(&regex);
        let matches_buf = Arc::clone(&matches_buf);
        let truncated_flag = Arc::clone(&truncated_flag);
        let scanned_files = Arc::clone(&scanned_files);
        let root_arc = Arc::clone(&root_arc);

        Box::new(move |entry_res| {
            if truncated_flag.load(Ordering::Relaxed) {
                return WalkState::Quit;
            }

            let Ok(entry) = entry_res else {
                return WalkState::Continue;
            };
            let path = entry.path();
            if !entry.file_type().map(|ft| ft.is_file()).unwrap_or(false)
                || !is_searchable_markdown(path)
            {
                return WalkState::Continue;
            }

            scanned_files.fetch_add(1, Ordering::Relaxed);

            let Ok(content) = fs::read_to_string(path) else {
                return WalkState::Continue;
            };

            let mut local_matches = Vec::new();
            let canonical_file = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
            let rel_path = canonical_file
                .strip_prefix(root_arc.as_ref())
                .unwrap_or(&canonical_file)
                .to_string_lossy()
                .replace('\\', "/");
            let file_name = canonical_file
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_string();
            let full_path = canonical_file.to_string_lossy().to_string();

            for (idx, raw_line) in content.lines().enumerate() {
                if let Some(m) = regex.find(raw_line) {
                    let col = raw_line[..m.start()].chars().count();
                    let match_len = m.as_str().chars().count();
                    local_matches.push(SearchMatch {
                        path: full_path.clone(),
                        relative_path: rel_path.clone(),
                        file_name: file_name.clone(),
                        line: idx + 1,
                        column: col,
                        match_len,
                        line_text: truncate_snippet(raw_line),
                    });
                }
            }

            if !local_matches.is_empty() {
                let mut guard = matches_buf.lock().expect("poisoned lock");
                for item in local_matches {
                    if guard.len() >= max_results {
                        truncated_flag.store(true, Ordering::Relaxed);
                        return WalkState::Quit;
                    }
                    guard.push(item);
                }
            }

            WalkState::Continue
        })
    });

    let mut results = Arc::try_unwrap(matches_buf)
        .expect("unique arc")
        .into_inner()
        .expect("poisoned lock");

    results.sort_by(|a, b| {
        a.relative_path
            .to_lowercase()
            .cmp(&b.relative_path.to_lowercase())
            .then_with(|| a.line.cmp(&b.line))
            .then_with(|| a.column.cmp(&b.column))
    });

    Ok(SearchWorkspaceResult {
        matches: results,
        truncated: truncated_flag.load(Ordering::Relaxed),
        elapsed_ms: started.elapsed().as_millis() as u64,
        scanned_files: scanned_files.load(Ordering::Relaxed),
    })
}

#[tauri::command]
pub async fn search_workspace(
    state: State<'_, AppState>,
    root: String,
    query: String,
    case_sensitive: bool,
    use_regex: bool,
) -> Result<SearchWorkspaceResult, String> {
    let root_path = PathBuf::from(&root);
    if !state.is_path_authorized(&root_path) {
        return Err("Access denied: workspace root is outside authorized scope".to_string());
    }

    tokio::task::spawn_blocking(move || {
        search_workspace_inner(
            &root_path,
            &query,
            case_sensitive,
            use_regex,
            MAX_SEARCH_RESULTS,
        )
    })
    .await
    .map_err(|e| format!("Search task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn searches_workspace_with_case_regex_and_exclusions() {
        let dir = tempdir().expect("create tempdir");
        fs::create_dir_all(dir.path().join(".git")).expect("create .git");
        fs::create_dir_all(dir.path().join("notes")).expect("create notes");
        fs::write(dir.path().join(".git/ignored.md"), "Taut secret").expect("write git");
        fs::write(
            dir.path().join("notes/guide.md"),
            "# Taut Guide\nLocal-first Markdown editor.\nFast rust search 2026.\n",
        )
        .expect("write guide");
        fs::write(
            dir.path().join("notes/other.md"),
            "Another taut note with lowercase match.\n",
        )
        .expect("write other");

        // Case-insensitive literal search finds both files, ignores .git
        let res = search_workspace_inner(dir.path(), "taut", false, false, 100).expect("search");
        assert_eq!(res.matches.len(), 2);
        assert_eq!(res.scanned_files, 2);

        // Case-sensitive finds only guide.md
        let sensitive =
            search_workspace_inner(dir.path(), "Taut", true, false, 100).expect("sensitive");
        assert_eq!(sensitive.matches.len(), 1);
        assert_eq!(sensitive.matches[0].line, 1);

        // Regex search
        let regex_res =
            search_workspace_inner(dir.path(), r"search\s+\d{4}", false, true, 100).expect("regex");
        assert_eq!(regex_res.matches.len(), 1);
        assert_eq!(regex_res.matches[0].line, 3);

        // Invalid regex returns clean error
        assert!(search_workspace_inner(dir.path(), "[unclosed", false, true, 100).is_err());
    }
}
