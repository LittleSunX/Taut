use ignore::WalkBuilder;
use percent_encoding::percent_decode_str;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

use crate::commands::fs_ops::atomic_write_bytes;
use crate::state::AppState;

static IMAGE_SEQ: AtomicU64 = AtomicU64::new(1);
const MAX_IMAGE_BYTES: usize = 20 * 1024 * 1024; // 20 MB per pasted image cap
const MAX_SCAN_IMAGES: usize = 5_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ImageSaveStrategy {
    Assets,
    SameNameAssets,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveImageResult {
    pub relative_path: String,
    pub asset_token: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnusedImageEntry {
    pub path: String,
    pub relative_path: String,
    pub file_name: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnusedImagesReport {
    pub scope_root: String,
    pub scanned_markdown_files: usize,
    pub total_images: usize,
    pub unused: Vec<UnusedImageEntry>,
    pub total_unused_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashImagesResult {
    pub trashed_count: usize,
    pub freed_bytes: u64,
}

pub fn sanitize_image_ext(ext: &str) -> Result<&'static str, String> {
    let clean = ext.trim().trim_start_matches('.').to_ascii_lowercase();
    match clean.as_str() {
        "png" => Ok("png"),
        "jpg" | "jpeg" => Ok("jpg"),
        "gif" => Ok("gif"),
        "webp" => Ok("webp"),
        "avif" => Ok("avif"),
        "bmp" => Ok("bmp"),
        "svg" => Ok("svg"),
        _ => Err(format!("Unsupported image extension: {ext}")),
    }
}

fn is_supported_image_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| sanitize_image_ext(ext).is_ok())
}

fn is_markdown_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| {
            matches!(
                ext.to_ascii_lowercase().as_str(),
                "md" | "markdown" | "mdown" | "mkd"
            )
        })
}

fn sanitize_folder_segment(stem: &str) -> String {
    let cleaned: String = stem
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\0' => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "assets".to_string()
    } else {
        format!("{trimmed}.assets")
    }
}

fn is_assets_folder_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower == "assets" || (lower.ends_with(".assets") && lower.len() > ".assets".len())
}

fn is_inside_assets_dir(root: &Path, candidate: &Path) -> bool {
    let Ok(rel) = candidate.strip_prefix(root) else {
        return false;
    };
    let Some(parent) = rel.parent() else {
        return false;
    };
    parent.components().any(|comp| {
        if let Component::Normal(part) = comp {
            part.to_str().is_some_and(is_assets_folder_name)
        } else {
            false
        }
    })
}

fn normalize_relative_image_ref(raw: &str) -> Option<String> {
    let trimmed = raw
        .trim()
        .trim_start_matches('<')
        .trim_end_matches('>')
        .trim();
    if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with("//") {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("data:")
        || lower.starts_with("blob:")
        || lower.starts_with("mailto:")
        || lower.starts_with("taut-img:")
    {
        return None;
    }
    let without_suffix = trimmed.split(['?', '#']).next().unwrap_or("").trim();
    if without_suffix.is_empty() {
        return None;
    }
    let decoded = percent_decode_str(without_suffix)
        .decode_utf8()
        .map(|cow| cow.into_owned())
        .unwrap_or_else(|_| without_suffix.to_string());
    Some(decoded.replace('\\', "/"))
}

/// Parses Markdown inline images `![alt](target)` supporting nested brackets in alt text
/// (e.g. `![badge [v2]](./assets/badge.png)`), angle-bracket targets (`<./a b.png>`),
/// and balanced parentheses inside filenames (`./assets/shot(1).png`).
fn extract_inline_md_image_targets(content: &str, out: &mut Vec<String>) {
    let bytes = content.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;

    while i + 3 < len {
        if bytes[i] == b'!' && bytes[i + 1] == b'[' {
            // Find matching closing `]` allowing nested `[...]` inside alt text.
            let mut j = i + 2;
            let mut bracket_depth = 1usize;
            while j < len && bracket_depth > 0 {
                if bytes[j] == b'\\' && j + 1 < len {
                    j += 2;
                    continue;
                }
                if bytes[j] == b'[' {
                    bracket_depth += 1;
                } else if bytes[j] == b']' {
                    bracket_depth -= 1;
                }
                j += 1;
            }
            if bracket_depth == 0 && j < len && bytes[j] == b'(' {
                let mut k = j + 1;
                while k < len && matches!(bytes[k], b' ' | b'\t') {
                    k += 1;
                }
                if k < len && bytes[k] == b'<' {
                    let start = k + 1;
                    let mut end = start;
                    while end < len
                        && bytes[end] != b'>'
                        && bytes[end] != b'\n'
                        && bytes[end] != b'\r'
                    {
                        end += 1;
                    }
                    if end < len && bytes[end] == b'>' {
                        if let Some(norm) = normalize_relative_image_ref(&content[start..end]) {
                            out.push(norm);
                        }
                    }
                    i = end;
                    continue;
                } else {
                    let start = k;
                    let mut end = start;
                    let mut paren_depth = 0usize;
                    while end < len {
                        let b = bytes[end];
                        if b == b'\\' && end + 1 < len {
                            end += 2;
                            continue;
                        }
                        if b == b'\n' || b == b'\r' {
                            break;
                        }
                        if b == b'(' {
                            paren_depth += 1;
                            end += 1;
                            continue;
                        }
                        if b == b')' {
                            if paren_depth == 0 {
                                break;
                            }
                            paren_depth -= 1;
                            end += 1;
                            continue;
                        }
                        if paren_depth == 0 && matches!(b, b' ' | b'\t') {
                            break;
                        }
                        end += 1;
                    }
                    if end > start {
                        if let Some(norm) = normalize_relative_image_ref(&content[start..end]) {
                            out.push(norm);
                        }
                    }
                    i = end;
                    continue;
                }
            }
        }
        i += 1;
    }
}

fn extract_markdown_image_refs(content: &str) -> Vec<String> {
    static REF_DEF_RE: OnceLock<Regex> = OnceLock::new();
    static HTML_IMG_RE: OnceLock<Regex> = OnceLock::new();
    static HTML_SRCSET_RE: OnceLock<Regex> = OnceLock::new();

    // Reference-style definitions: `[logo]: ./assets/logo.png "Title"` or `[logo]: <./assets/my logo.png>`
    let ref_def_re = REF_DEF_RE.get_or_init(|| {
        Regex::new(r#"(?m)^[ \t]{0,3}\[[^\]]+\]:[ \t]*(?:<([^>\r\n]+)>|([^\s\r\n]+))"#).unwrap()
    });
    let html_img_re = HTML_IMG_RE.get_or_init(|| {
        Regex::new(r#"(?i)<img\b[^>]*\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)')"#).unwrap()
    });
    let html_srcset_re = HTML_SRCSET_RE.get_or_init(|| {
        Regex::new(r#"(?i)<(?:img|source)\b[^>]*\ssrcset\s*=\s*(?:"([^"]+)"|'([^']+)')"#).unwrap()
    });

    let mut refs = Vec::new();
    extract_inline_md_image_targets(content, &mut refs);

    for cap in ref_def_re.captures_iter(content) {
        if let Some(m) = cap.get(1).or_else(|| cap.get(2)) {
            if let Some(norm) = normalize_relative_image_ref(m.as_str()) {
                refs.push(norm);
            }
        }
    }
    for cap in html_img_re.captures_iter(content) {
        if let Some(m) = cap.get(1).or_else(|| cap.get(2)) {
            if let Some(norm) = normalize_relative_image_ref(m.as_str()) {
                refs.push(norm);
            }
        }
    }
    for cap in html_srcset_re.captures_iter(content) {
        if let Some(m) = cap.get(1).or_else(|| cap.get(2)) {
            for candidate in m.as_str().split(',') {
                if let Some(url_token) = candidate.split_whitespace().next() {
                    if let Some(norm) = normalize_relative_image_ref(url_token) {
                        refs.push(norm);
                    }
                }
            }
        }
    }
    refs
}

fn resolve_scope(
    state: &AppState,
    scope_path: &Path,
) -> Result<(PathBuf, Option<PathBuf>), String> {
    if !state.is_path_authorized(scope_path) {
        return Err("Access denied: scan scope is outside authorized workspace".to_string());
    }
    let canonical = scope_path
        .canonicalize()
        .map_err(|e| format!("Failed to resolve scope path: {e}"))?;
    if canonical.is_dir() {
        Ok((canonical, None))
    } else if canonical.is_file() {
        let parent = canonical
            .parent()
            .ok_or_else(|| "Document has no parent directory".to_string())?
            .to_path_buf();
        Ok((parent, Some(canonical)))
    } else {
        Err("Scope path does not exist on disk".to_string())
    }
}

fn allowed_single_doc_asset_dirs(doc_parent: &Path, doc_file: &Path) -> Vec<PathBuf> {
    let mut dirs = vec![doc_parent.join("assets")];
    if let Some(stem) = doc_file.file_stem().and_then(|s| s.to_str()) {
        let same_name = sanitize_folder_segment(stem);
        if same_name != "assets" {
            dirs.push(doc_parent.join(same_name));
        }
    }
    dirs
}

fn collect_images_in_dir(dir: &Path, out: &mut Vec<PathBuf>) {
    if !dir.is_dir() || out.len() >= MAX_SCAN_IMAGES {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= MAX_SCAN_IMAGES {
            break;
        }
        let path = entry.path();
        if path.is_dir() {
            collect_images_in_dir(&path, out);
        } else if path.is_file() && is_supported_image_file(&path) {
            if let Ok(canon) = path.canonicalize() {
                out.push(canon);
            }
        }
    }
}

fn scan_unused_images_inner(
    state: &AppState,
    scope_path: &Path,
) -> Result<UnusedImagesReport, String> {
    let (scope_dir, single_doc) = resolve_scope(state, scope_path)?;

    let mut markdown_files: Vec<PathBuf> = Vec::new();
    let mut asset_images: Vec<PathBuf> = Vec::new();

    if let Some(ref doc_file) = single_doc {
        let asset_dirs = allowed_single_doc_asset_dirs(&scope_dir, doc_file);
        let scans_shared_assets = asset_dirs.iter().any(|d| {
            d.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.eq_ignore_ascii_case("assets"))
                && d.is_dir()
        });

        // CRITICAL SAFETY: When scanning the shared sibling `./assets/` directory from a single
        // document, scan ALL sibling Markdown files in `scope_dir` so active images used by other
        // documents in the same directory are NEVER falsely flagged for deletion!
        if scans_shared_assets {
            if let Ok(entries) = fs::read_dir(&scope_dir) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.is_file() && is_markdown_file(&p) {
                        markdown_files.push(p);
                    }
                }
            }
        }
        if !markdown_files.iter().any(|p| p == doc_file) {
            markdown_files.push(doc_file.clone());
        }
        for asset_dir in asset_dirs {
            collect_images_in_dir(&asset_dir, &mut asset_images);
        }
    } else {
        let walker = WalkBuilder::new(&scope_dir)
            .hidden(true)
            .git_ignore(false)
            .git_global(false)
            .git_exclude(false)
            .filter_entry(|entry| {
                let name = entry.file_name().to_string_lossy();
                !matches!(
                    name.as_ref(),
                    ".git" | "node_modules" | "target" | "dist" | "build"
                )
            })
            .build();

        for entry in walker.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            if is_markdown_file(path) {
                markdown_files.push(path.to_path_buf());
            } else if is_supported_image_file(path) && asset_images.len() < MAX_SCAN_IMAGES {
                if let Ok(canon) = path.canonicalize() {
                    if canon.starts_with(&scope_dir) && is_inside_assets_dir(&scope_dir, &canon) {
                        asset_images.push(canon);
                    }
                }
            }
        }
    }

    // Build canonical set of all referenced images across scanned Markdown files.
    let mut referenced: HashSet<PathBuf> = HashSet::new();
    for md_path in &markdown_files {
        let Ok(content) = fs::read_to_string(md_path) else {
            continue;
        };
        let md_dir = md_path.parent().unwrap_or(&scope_dir);
        for rel_ref in extract_markdown_image_refs(&content) {
            let trimmed = rel_ref.trim_start_matches("./");
            let candidate = if let Some(stripped_root) = trimmed.strip_prefix('/') {
                scope_dir.join(stripped_root)
            } else {
                md_dir.join(trimmed)
            };
            if let Ok(canon) = candidate.canonicalize() {
                referenced.insert(canon);
            }
        }
    }

    // Deduplicate candidate asset images and collect those not referenced anywhere.
    let mut seen_images: HashSet<PathBuf> = HashSet::new();
    let mut total_images = 0usize;
    let mut unused: Vec<UnusedImageEntry> = Vec::new();
    let mut total_unused_bytes = 0u64;

    for img_path in asset_images {
        if !seen_images.insert(img_path.clone()) {
            continue;
        }
        total_images += 1;
        if referenced.contains(&img_path) {
            continue;
        }
        let size_bytes = fs::metadata(&img_path).map(|m| m.len()).unwrap_or(0);
        let relative_path = img_path
            .strip_prefix(&scope_dir)
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_else(|_| img_path.to_string_lossy().to_string());
        let file_name = img_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("image")
            .to_string();
        total_unused_bytes += size_bytes;
        unused.push(UnusedImageEntry {
            path: img_path.to_string_lossy().to_string(),
            relative_path,
            file_name,
            size_bytes,
        });
    }

    unused.sort_by(|a, b| a.relative_path.cmp(&b.relative_path));

    Ok(UnusedImagesReport {
        scope_root: scope_dir.to_string_lossy().to_string(),
        scanned_markdown_files: markdown_files.len(),
        total_images,
        unused,
        total_unused_bytes,
    })
}

fn validate_trashable_asset_image(
    scope_dir: &Path,
    single_doc: Option<&Path>,
    raw_path: &Path,
) -> Result<PathBuf, String> {
    let canonical = raw_path
        .canonicalize()
        .map_err(|e| format!("Failed to resolve image path: {e}"))?;
    if !canonical.is_file() {
        return Err("Target path is not a file".to_string());
    }
    if !canonical.starts_with(scope_dir) {
        return Err("Access denied: image path escapes authorized scope".to_string());
    }
    if !is_inside_assets_dir(scope_dir, &canonical) {
        return Err(
            "Access denied: only images inside assets directories may be trashed".to_string(),
        );
    }
    if !is_supported_image_file(&canonical) {
        return Err("Access denied: target is not a supported image file".to_string());
    }
    if let Some(doc_file) = single_doc {
        let allowed_dirs: Vec<PathBuf> = allowed_single_doc_asset_dirs(scope_dir, doc_file)
            .into_iter()
            .filter_map(|d| d.canonicalize().ok())
            .collect();
        if !allowed_dirs.iter().any(|dir| canonical.starts_with(dir)) {
            return Err(
                "Access denied: image is outside the current document's assets directory"
                    .to_string(),
            );
        }
    }
    Ok(canonical)
}

fn trash_unused_images_inner(
    state: &AppState,
    scope_path: &Path,
    image_paths: &[String],
) -> Result<TrashImagesResult, String> {
    let (scope_dir, single_doc) = resolve_scope(state, scope_path)?;
    let mut validated: Vec<(PathBuf, u64)> = Vec::with_capacity(image_paths.len());

    // Validate EVERY requested path before trashing anything so a bad request never partially deletes.
    for raw in image_paths {
        let canonical =
            validate_trashable_asset_image(&scope_dir, single_doc.as_deref(), Path::new(raw))?;
        let size = fs::metadata(&canonical).map(|m| m.len()).unwrap_or(0);
        validated.push((canonical, size));
    }

    let mut trashed_count = 0usize;
    let mut freed_bytes = 0u64;
    for (canonical, size) in validated {
        state.record_self_write(&canonical);
        trash::delete(&canonical)
            .map_err(|e| format!("Failed to move image to recycle bin: {e}"))?;
        trashed_count += 1;
        freed_bytes += size;
    }

    Ok(TrashImagesResult {
        trashed_count,
        freed_bytes,
    })
}

fn resolve_local_doc_image_for_trash(
    state: &AppState,
    doc_path: &Path,
    relative_src: &str,
) -> Result<PathBuf, String> {
    let (doc_parent, single_doc) = resolve_scope(state, doc_path)?;
    let doc_file = single_doc.ok_or_else(|| "Expected a Markdown document path".to_string())?;
    let clean_rel = normalize_relative_image_ref(relative_src)
        .ok_or_else(|| "Image path is not a relative local asset".to_string())?;

    let mut clean_buf = PathBuf::new();
    for comp in Path::new(&clean_rel).components() {
        match comp {
            Component::Normal(part) => clean_buf.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err("Access denied: path traversal rejected".to_string());
            }
        }
    }
    if clean_buf.as_os_str().is_empty() {
        return Err("Empty relative image path".to_string());
    }

    let candidate = doc_parent.join(clean_buf);
    validate_trashable_asset_image(&doc_parent, Some(&doc_file), &candidate)
}

fn save_pasted_image_inner(
    state: &AppState,
    doc_path: &Path,
    data: &[u8],
    ext: &str,
    strategy: ImageSaveStrategy,
) -> Result<SaveImageResult, String> {
    if data.is_empty() {
        return Err("Image payload is empty".to_string());
    }
    if data.len() > MAX_IMAGE_BYTES {
        return Err(format!(
            "Image is too large ({:.1} MB). Maximum supported image size is {} MB.",
            data.len() as f64 / (1024.0 * 1024.0),
            MAX_IMAGE_BYTES / (1024 * 1024)
        ));
    }
    if !state.is_path_authorized(doc_path) {
        return Err("Access denied: document path is outside authorized scope".to_string());
    }

    let safe_ext = sanitize_image_ext(ext)?;
    let canonical_doc = doc_path
        .canonicalize()
        .map_err(|e| format!("Failed to resolve document path: {e}"))?;
    let parent = canonical_doc
        .parent()
        .ok_or_else(|| "Document has no parent directory".to_string())?;

    let folder_name = match strategy {
        ImageSaveStrategy::Assets => "assets".to_string(),
        ImageSaveStrategy::SameNameAssets => {
            let stem = canonical_doc
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("document");
            sanitize_folder_segment(stem)
        }
    };

    let assets_dir = parent.join(&folder_name);
    fs::create_dir_all(&assets_dir)
        .map_err(|e| format!("Failed to create image directory: {e}"))?;

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = IMAGE_SEQ.fetch_add(1, Ordering::Relaxed);
    let file_name = format!("img-{ts}-{seq}.{safe_ext}");
    let target = assets_dir.join(&file_name);

    state.record_self_write(&target);
    atomic_write_bytes(&target, data)?;
    let canonical_target = target.canonicalize().unwrap_or(target);
    state.record_self_write(&canonical_target);

    let asset_token = state.register_asset_root(parent)?;
    let relative_path = format!("./{folder_name}/{file_name}");

    Ok(SaveImageResult {
        relative_path,
        asset_token,
    })
}

#[tauri::command]
pub async fn save_pasted_image(
    app: AppHandle,
    doc_path: String,
    data: Vec<u8>,
    ext: String,
    strategy: ImageSaveStrategy,
) -> Result<SaveImageResult, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        save_pasted_image_inner(&state, Path::new(&doc_path), &data, &ext, strategy)
    })
    .await
    .map_err(|e| format!("Image save task failed: {e}"))?
}

#[tauri::command]
pub async fn scan_unused_images(
    app: AppHandle,
    scope_path: String,
) -> Result<UnusedImagesReport, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        scan_unused_images_inner(&state, Path::new(&scope_path))
    })
    .await
    .map_err(|e| format!("Image scan task failed: {e}"))?
}

#[tauri::command]
pub async fn trash_unused_images(
    app: AppHandle,
    scope_path: String,
    image_paths: Vec<String>,
) -> Result<TrashImagesResult, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        trash_unused_images_inner(&state, Path::new(&scope_path), &image_paths)
    })
    .await
    .map_err(|e| format!("Image cleanup task failed: {e}"))?
}

#[tauri::command]
pub async fn reveal_local_image(
    app: AppHandle,
    asset_token: String,
    relative_path: String,
) -> Result<(), String> {
    let clean_rel = normalize_relative_image_ref(&relative_path)
        .ok_or_else(|| "Image path is not a relative local asset".to_string())?;
    let state = app.state::<AppState>();
    let resolved = state
        .resolve_asset_path(&asset_token, &clean_rel)
        .map_err(|_| "Local image could not be found inside authorized asset root".to_string())?;
    app.opener()
        .reveal_item_in_dir(&resolved)
        .map_err(|e| format!("Failed to reveal image in file manager: {e}"))
}

#[tauri::command]
pub async fn trash_local_image(
    app: AppHandle,
    doc_path: String,
    relative_path: String,
) -> Result<(), String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let canonical =
            resolve_local_doc_image_for_trash(&state, Path::new(&doc_path), &relative_path)?;
        state.record_self_write(&canonical);
        trash::delete(&canonical).map_err(|e| format!("Failed to move image to recycle bin: {e}"))
    })
    .await
    .map_err(|e| format!("Image trash task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn saves_pasted_images_under_both_strategies_and_resolves_via_protocol_token() {
        let dir = tempdir().expect("create tempdir");
        let doc = dir.path().join("my-article.md");
        fs::write(&doc, "# Test").expect("write doc");

        let state = AppState::new();
        // Unauthorized doc rejected
        assert!(save_pasted_image_inner(
            &state,
            &doc,
            b"fake-png",
            "png",
            ImageSaveStrategy::Assets
        )
        .is_err());

        state.authorize_file(&doc).expect("authorize doc");

        // Disallowed extension rejected
        assert!(save_pasted_image_inner(
            &state,
            &doc,
            b"<script>",
            "html",
            ImageSaveStrategy::Assets
        )
        .is_err());

        // Strategy 1: ./assets
        let res1 = save_pasted_image_inner(
            &state,
            &doc,
            b"png-bytes-1",
            ".PNG",
            ImageSaveStrategy::Assets,
        )
        .expect("save assets strategy");
        assert!(res1.relative_path.starts_with("./assets/img-"));
        assert!(res1.relative_path.ends_with(".png"));
        let resolved1 = state
            .resolve_asset_path(&res1.asset_token, &res1.relative_path)
            .expect("protocol resolves saved image");
        assert_eq!(fs::read(resolved1).expect("read image 1"), b"png-bytes-1");

        // Strategy 2: ./${filename}.assets
        let res2 = save_pasted_image_inner(
            &state,
            &doc,
            b"webp-bytes-2",
            "webp",
            ImageSaveStrategy::SameNameAssets,
        )
        .expect("save same-name strategy");
        assert!(res2.relative_path.starts_with("./my-article.assets/img-"));
        assert!(res2.relative_path.ends_with(".webp"));
        let resolved2 = state
            .resolve_asset_path(&res2.asset_token, &res2.relative_path)
            .expect("protocol resolves same-name image");
        assert_eq!(fs::read(resolved2).expect("read image 2"), b"webp-bytes-2");

        // Oversized image (> 20MB) must be rejected cleanly
        let huge = vec![0u8; MAX_IMAGE_BYTES + 1];
        assert!(
            save_pasted_image_inner(&state, &doc, &huge, "png", ImageSaveStrategy::Assets).is_err()
        );
    }

    #[test]
    fn scans_unused_images_accurately_and_enforces_assets_trash_boundary() {
        let dir = tempdir().expect("create tempdir");
        let assets = dir.path().join("assets");
        let doc_assets = dir.path().join("note.assets");
        let outside_assets = dir.path().join("photos");
        fs::create_dir_all(&assets).expect("create assets");
        fs::create_dir_all(&doc_assets).expect("create doc assets");
        fs::create_dir_all(&outside_assets).expect("create photos");

        let used_width = assets.join("used-width.png");
        let used_encoded = assets.join("my photo.png");
        let used_html = doc_assets.join("diagram.svg");
        let orphan_1 = assets.join("orphan-1.png");
        let orphan_2 = doc_assets.join("orphan-2.webp");
        let non_asset_photo = outside_assets.join("keep-me.png");
        let non_image_in_assets = assets.join("notes.txt");

        fs::write(&used_width, b"1234").expect("write used1");
        fs::write(&used_encoded, b"12345").expect("write used2");
        fs::write(&used_html, b"<svg/>").expect("write used3");
        fs::write(&orphan_1, b"abcdef").expect("write orphan1");
        fs::write(&orphan_2, b"ghijklm").expect("write orphan2");
        fs::write(&non_asset_photo, b"photo").expect("write photo");
        fs::write(&non_image_in_assets, b"text").expect("write txt");

        let doc = dir.path().join("note.md");
        fs::write(
            &doc,
            [
                "# References",
                "![resized](./assets/used-width.png#w=50%)",
                "![encoded](./assets/my%20photo.png?v=2)",
                r#"<img src="./note.assets/diagram.svg" alt="svg" />"#,
                "![external](https://example.com/pic.png)",
            ]
            .join("\n"),
        )
        .expect("write doc");

        let state = AppState::new();
        // Unauthorized scope must be rejected
        assert!(scan_unused_images_inner(&state, dir.path()).is_err());

        // Authorize workspace root and scan
        state.authorize_root(dir.path()).expect("authorize root");
        let report = scan_unused_images_inner(&state, dir.path()).expect("scan workspace");
        assert_eq!(report.scanned_markdown_files, 1);
        assert_eq!(report.total_images, 5);
        assert_eq!(report.unused.len(), 2);
        assert_eq!(report.total_unused_bytes, 6 + 7);
        let unused_names: Vec<&str> = report.unused.iter().map(|u| u.file_name.as_str()).collect();
        assert!(unused_names.contains(&"orphan-1.png"));
        assert!(unused_names.contains(&"orphan-2.webp"));

        // Security boundary validation for trashing:
        // 1. Valid orphan inside assets passes validation
        let canon_scope = dir.path().canonicalize().expect("canon scope");
        assert!(validate_trashable_asset_image(&canon_scope, None, &orphan_1).is_ok());
        // 2. Photo outside assets/ or *.assets/ MUST be blocked
        assert!(validate_trashable_asset_image(&canon_scope, None, &non_asset_photo).is_err());
        // 3. Non-image file inside assets/ MUST be blocked
        assert!(validate_trashable_asset_image(&canon_scope, None, &non_image_in_assets).is_err());
        // 4. Traversal escaping document assets MUST be blocked
        assert!(resolve_local_doc_image_for_trash(&state, &doc, "../photos/keep-me.png").is_err());
        assert!(resolve_local_doc_image_for_trash(&state, &doc, "./photos/keep-me.png").is_err());
        // 5. Valid relative image inside document assets resolves cleanly even with #w=50%
        let resolved_for_trash =
            resolve_local_doc_image_for_trash(&state, &doc, "./assets/orphan-1.png#w=50%")
                .expect("valid local asset");
        assert_eq!(
            resolved_for_trash,
            orphan_1.canonicalize().expect("canon orphan1")
        );
    }

    #[test]
    fn protects_sibling_doc_shared_assets_and_detects_srcset_refs_parens_and_nested_alt() {
        let dir = tempdir().expect("create tempdir");
        let assets = dir.path().join("assets");
        fs::create_dir_all(&assets).expect("create assets");

        let img_dark = assets.join("macos-dark.svg");
        let img_parens = assets.join("shot(1).png");
        let img_nested = assets.join("badge.png");
        let img_ref = assets.join("logo.png");
        let img_sibling = assets.join("other-doc-pic.png");
        let img_true_orphan = assets.join("actually-unused.png");

        for f in [
            &img_dark,
            &img_parens,
            &img_nested,
            &img_ref,
            &img_sibling,
            &img_true_orphan,
        ] {
            fs::write(f, b"img").expect("write img");
        }

        // Document A uses <picture><source srcset>, parens in filename, nested brackets in alt, and ref-style link
        let doc_a = dir.path().join("doc-a.md");
        fs::write(
            &doc_a,
            [
                r#"<picture><source media="(prefers-color-scheme: dark)" srcset="./assets/macos-dark.svg 1x"></picture>"#,
                "![shot](./assets/shot(1).png)",
                "![badge [v2]](./assets/badge.png)",
                "![logo][brand]",
                "",
                "[brand]: ./assets/logo.png",
            ]
            .join("\n"),
        )
        .expect("write doc a");

        // Sibling Document B in the SAME directory uses `./assets/other-doc-pic.png`
        let doc_b = dir.path().join("doc-b.mkd");
        fs::write(&doc_b, "![sibling](./assets/other-doc-pic.png)\n").expect("write doc b");

        let state = AppState::new();
        state.authorize_file(&doc_a).expect("authorize doc a");

        // Scanning from SINGLE FILE `doc_a` MUST still scan sibling `doc_b.mkd` for shared `./assets/`
        // so `other-doc-pic.png` is NOT falsely flagged as unused!
        let report = scan_unused_images_inner(&state, &doc_a).expect("scan single doc");
        assert_eq!(report.scanned_markdown_files, 2);
        assert_eq!(report.total_images, 6);
        assert_eq!(report.unused.len(), 1);
        assert_eq!(report.unused[0].file_name, "actually-unused.png");
    }
}
