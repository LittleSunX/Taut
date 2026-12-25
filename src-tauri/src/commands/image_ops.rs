use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

use crate::commands::fs_ops::atomic_write_bytes;
use crate::state::AppState;

static IMAGE_SEQ: AtomicU64 = AtomicU64::new(1);
const MAX_IMAGE_BYTES: usize = 20 * 1024 * 1024; // 20 MB per pasted image cap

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
}
