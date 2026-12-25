use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, UNIX_EPOCH};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::{
    DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
};
use tempfile::NamedTempFile;

use crate::commands::recent_ops;
use crate::error::TautError;
use crate::state::AppState;

const UTF8_BOM: &[u8; 3] = b"\xEF\xBB\xBF";
const RETRY_DELAYS_MS: [u64; 5] = [20, 40, 80, 120, 200];
const MAX_DOCUMENT_BYTES: u64 = 32 * 1024 * 1024; // 32 MB OOM safety cap

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LineEnding {
    Lf,
    Crlf,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentPayload {
    pub path: String,
    pub file_name: String,
    pub content: String,
    pub mtime_ms: u64,
    pub line_ending: LineEnding,
    pub has_bom: bool,
    pub asset_token: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveResult {
    pub path: String,
    pub file_name: String,
    pub mtime_ms: u64,
    pub asset_token: String,
}

pub fn decode_markdown_bytes(bytes: &[u8]) -> Result<(String, LineEnding, bool), String> {
    let (body, has_bom) = if bytes.starts_with(UTF8_BOM) {
        (&bytes[UTF8_BOM.len()..], true)
    } else {
        (bytes, false)
    };

    let raw = std::str::from_utf8(body).map_err(|e| TautError::InvalidUtf8(e.to_string()))?;

    let crlf_count = raw.matches("\r\n").count();
    let total_lf_count = raw.matches('\n').count();
    let lone_lf_count = total_lf_count.saturating_sub(crlf_count);

    let line_ending = if crlf_count > 0 && crlf_count >= lone_lf_count {
        LineEnding::Crlf
    } else {
        LineEnding::Lf
    };

    let normalized = if crlf_count > 0 {
        raw.replace("\r\n", "\n")
    } else {
        raw.to_string()
    };

    Ok((normalized, line_ending, has_bom))
}

pub fn encode_markdown_bytes(content: &str, line_ending: LineEnding, has_bom: bool) -> Vec<u8> {
    let normalized = content.replace("\r\n", "\n");
    let output_text = match line_ending {
        LineEnding::Lf => normalized,
        LineEnding::Crlf => normalized.replace('\n', "\r\n"),
    };

    let mut bytes = Vec::with_capacity(output_text.len() + if has_bom { 3 } else { 0 });
    if has_bom {
        bytes.extend_from_slice(UTF8_BOM);
    }
    bytes.extend_from_slice(output_text.as_bytes());
    bytes
}

fn file_mtime_ms(path: &Path) -> u64 {
    fs::metadata(path)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|dur| dur.as_millis() as u64)
        .unwrap_or(0)
}

fn file_name_string(path: &Path) -> String {
    path.file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("Untitled.md")
        .to_string()
}

pub fn atomic_write_bytes(target: &Path, data: &[u8]) -> Result<(), String> {
    let real_target = if target
        .symlink_metadata()
        .map(|m| m.file_type().is_symlink())
        .unwrap_or(false)
    {
        target
            .canonicalize()
            .unwrap_or_else(|_| target.to_path_buf())
    } else {
        target.to_path_buf()
    };

    let parent = real_target
        .parent()
        .ok_or_else(|| TautError::InvalidInput("Target file has no parent directory".into()))?;
    if !parent.is_dir() {
        return Err(TautError::NotFound("Parent directory does not exist".into()).into());
    }

    let existing_permissions = fs::metadata(&real_target).ok().map(|m| m.permissions());
    if existing_permissions
        .as_ref()
        .is_some_and(std::fs::Permissions::readonly)
    {
        return Err(TautError::ReadOnlyTarget("Cannot save to a read-only file".into()).into());
    }

    let mut temp_file = NamedTempFile::new_in(parent)
        .map_err(|e| TautError::io("Failed to create temporary file", e))?;
    temp_file
        .write_all(data)
        .map_err(|e| TautError::io("Failed to write temporary file", e))?;
    let _ = temp_file.as_file().sync_all();

    if let Some(perms) = existing_permissions {
        let _ = fs::set_permissions(temp_file.path(), perms);
    }

    let mut attempt = 0usize;
    loop {
        match temp_file.persist(&real_target) {
            Ok(_) => return Ok(()),
            Err(err) => {
                let is_retryable = err.error.kind() == std::io::ErrorKind::PermissionDenied
                    || err.error.raw_os_error() == Some(32)
                    || err.error.raw_os_error() == Some(5);

                if is_retryable && attempt < RETRY_DELAYS_MS.len() {
                    let delay = RETRY_DELAYS_MS[attempt];
                    attempt += 1;
                    temp_file = err.file;
                    std::thread::sleep(Duration::from_millis(delay));
                    continue;
                }

                return Err(format!("Failed to persist file atomically: {}", err.error));
            }
        }
    }
}

fn read_markdown_inner(state: &AppState, path: &Path) -> Result<DocumentPayload, String> {
    if !state.is_path_authorized(path) {
        return Err(TautError::UnauthorizedPath(
            "Access denied: file path is outside authorized scope".into(),
        )
        .into());
    }

    let canonical = path
        .canonicalize()
        .map_err(|e| TautError::io("Failed to resolve file path", e))?;
    let meta = fs::metadata(&canonical).map_err(|e| TautError::io("Failed to stat file", e))?;
    if meta.len() > MAX_DOCUMENT_BYTES {
        return Err(TautError::FileTooLarge {
            size_bytes: meta.len(),
            limit_bytes: MAX_DOCUMENT_BYTES,
        }
        .into());
    }
    let bytes = fs::read(&canonical).map_err(|e| TautError::io("Failed to read file", e))?;
    let (content, line_ending, has_bom) = decode_markdown_bytes(&bytes)?;

    let parent = canonical
        .parent()
        .ok_or_else(|| "Document has no parent directory".to_string())?;
    let asset_token = state.register_asset_root(parent)?;

    Ok(DocumentPayload {
        path: canonical.to_string_lossy().to_string(),
        file_name: file_name_string(&canonical),
        content,
        mtime_ms: file_mtime_ms(&canonical),
        line_ending,
        has_bom,
        asset_token,
    })
}

fn save_markdown_inner(
    state: &AppState,
    path: &Path,
    content: &str,
    line_ending: LineEnding,
    has_bom: bool,
) -> Result<SaveResult, String> {
    if !state.is_save_target_authorized(path) {
        return Err(TautError::UnauthorizedPath(
            "Access denied: save path is outside authorized scope".into(),
        )
        .into());
    }

    let encoded = encode_markdown_bytes(content, line_ending, has_bom);
    state.record_self_write(path);
    atomic_write_bytes(path, &encoded)?;

    let canonical = state.authorize_file(path)?;
    state.record_self_write(&canonical);

    let parent = canonical
        .parent()
        .ok_or_else(|| "Document has no parent directory".to_string())?;
    let asset_token = state.register_asset_root(parent)?;

    Ok(SaveResult {
        path: canonical.to_string_lossy().to_string(),
        file_name: file_name_string(&canonical),
        mtime_ms: file_mtime_ms(&canonical),
        asset_token,
    })
}

#[tauri::command]
pub async fn pick_open_markdown_dialog(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    filter_name: String,
) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title(&title)
        .add_filter(&filter_name, &["md", "markdown", "mdown", "mkd", "txt"])
        .pick_file(move |picked| {
            let _ = tx.send(picked);
        });

    let picked = rx
        .await
        .map_err(|_| "File open dialog channel closed".to_string())?;

    let Some(file_path) = picked else {
        return Ok(None);
    };

    let path_buf: PathBuf = file_path
        .into_path()
        .map_err(|_| "Selected path is not a local filesystem path".to_string())?;
    let canonical = state.authorize_file(&path_buf)?;
    if let Some(parent) = canonical.parent() {
        let _ = state.register_asset_root(parent);
    }

    Ok(Some(canonical.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn pick_save_markdown_dialog(
    app: AppHandle,
    state: State<'_, AppState>,
    title: String,
    filter_name: String,
    default_name: Option<String>,
) -> Result<Option<String>, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let mut builder = app
        .dialog()
        .file()
        .set_title(&title)
        .add_filter(&filter_name, &["md", "markdown"]);

    if let Some(name) = default_name.as_deref() {
        if !name.is_empty() {
            builder = builder.set_file_name(name);
        }
    }

    builder.save_file(move |picked| {
        let _ = tx.send(picked);
    });

    let picked = rx
        .await
        .map_err(|_| "File save dialog channel closed".to_string())?;

    let Some(file_path) = picked else {
        return Ok(None);
    };

    let mut path_buf: PathBuf = file_path
        .into_path()
        .map_err(|_| "Selected save path is not a local filesystem path".to_string())?;

    if path_buf.extension().is_none() {
        path_buf.set_extension("md");
    }

    let authorized = state.authorize_save_target(&path_buf)?;
    if let Some(parent) = authorized.parent() {
        let _ = state.register_asset_root(parent);
    }

    Ok(Some(authorized.to_string_lossy().to_string()))
}

#[tauri::command]
pub async fn confirm_unsaved_changes(
    app: AppHandle,
    title: String,
    message: String,
    save_label: String,
    discard_label: String,
    cancel_label: String,
) -> Result<String, String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let save_cmp = save_label.clone();
    let discard_cmp = discard_label.clone();

    app.dialog()
        .message(&message)
        .title(&title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            save_label,
            discard_label,
            cancel_label,
        ))
        .show_with_result(move |result| {
            let choice = match result {
                MessageDialogResult::Yes => "save",
                MessageDialogResult::No => "discard",
                MessageDialogResult::Custom(label) if label == save_cmp => "save",
                MessageDialogResult::Custom(label) if label == discard_cmp => "discard",
                _ => "cancel",
            };
            let _ = tx.send(choice.to_string());
        });

    rx.await
        .map_err(|_| "Confirmation dialog channel closed".to_string())
}

#[tauri::command]
pub async fn read_markdown(app: AppHandle, path: String) -> Result<DocumentPayload, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let payload = read_markdown_inner(&state, Path::new(&path))?;
        recent_ops::record_recent_file(&app, &payload.path);
        Ok(payload)
    })
    .await
    .map_err(|e| format!("Read task failed: {e}"))?
}

#[tauri::command]
pub async fn save_markdown(
    app: AppHandle,
    path: String,
    content: String,
    line_ending: LineEnding,
    has_bom: bool,
) -> Result<SaveResult, String> {
    tokio::task::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let result = save_markdown_inner(&state, Path::new(&path), &content, line_ending, has_bom)?;
        recent_ops::record_recent_file(&app, &result.path);
        Ok(result)
    })
    .await
    .map_err(|e| format!("Save task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn decodes_and_encodes_lf_crlf_and_bom_losslessly() {
        let crlf_bom = b"\xEF\xBB\xBF# Title\r\n\r\nHello\r\n";
        let (text, ending, bom) = decode_markdown_bytes(crlf_bom).expect("decode crlf bom");
        assert_eq!(text, "# Title\n\nHello\n");
        assert_eq!(ending, LineEnding::Crlf);
        assert!(bom);

        let reencoded = encode_markdown_bytes(&text, ending, bom);
        assert_eq!(reencoded, crlf_bom);

        let lf_plain = b"# Title\n\nWorld\n";
        let (text2, ending2, bom2) = decode_markdown_bytes(lf_plain).expect("decode lf");
        assert_eq!(text2, "# Title\n\nWorld\n");
        assert_eq!(ending2, LineEnding::Lf);
        assert!(!bom2);
        assert_eq!(encode_markdown_bytes(&text2, ending2, bom2), lf_plain);
    }

    #[test]
    fn reads_and_atomically_saves_authorized_files_while_blocking_unauthorized() {
        let dir = tempdir().expect("create tempdir");
        let file = dir.path().join("article.md");
        fs::write(&file, b"\xEF\xBB\xBF# Initial\r\nBody\r\n").expect("write initial");

        let state = AppState::new();

        // Unauthorized read & save must be rejected
        assert!(read_markdown_inner(&state, &file).is_err());
        assert!(save_markdown_inner(&state, &file, "# Hacked", LineEnding::Lf, false).is_err());

        // Authorize file and verify read preserves BOM & CRLF
        state.authorize_file(&file).expect("authorize file");
        let payload = read_markdown_inner(&state, &file).expect("read authorized");
        assert_eq!(payload.content, "# Initial\nBody\n");
        assert_eq!(payload.line_ending, LineEnding::Crlf);
        assert!(payload.has_bom);
        assert_eq!(payload.file_name, "article.md");
        assert!(!payload.asset_token.is_empty());

        // Atomic save preserves CRLF + BOM and leaves no stray temp files
        let saved = save_markdown_inner(
            &state,
            &file,
            "# Updated\nLine 2\n",
            payload.line_ending,
            payload.has_bom,
        )
        .expect("save authorized");
        assert_eq!(saved.file_name, "article.md");
        assert!(state.is_recent_self_write(&file));

        let disk_bytes = fs::read(&file).expect("read back disk");
        assert_eq!(disk_bytes, b"\xEF\xBB\xBF# Updated\r\nLine 2\r\n");

        let dir_entries: Vec<_> = fs::read_dir(dir.path())
            .expect("list dir")
            .filter_map(Result::ok)
            .collect();
        assert_eq!(dir_entries.len(), 1);
    }

    #[test]
    fn allows_saving_brand_new_authorized_target_file() {
        let dir = tempdir().expect("create tempdir");
        let new_file = dir.path().join("new-note.md");

        let state = AppState::new();
        state
            .authorize_save_target(&new_file)
            .expect("authorize save target");

        let res = save_markdown_inner(&state, &new_file, "# Fresh\n", LineEnding::Lf, false)
            .expect("save brand new file");
        assert_eq!(res.file_name, "new-note.md");
        assert_eq!(
            fs::read_to_string(&new_file).expect("read back"),
            "# Fresh\n"
        );
    }

    #[test]
    fn atomically_reads_and_writes_large_5mb_document_with_bom_and_crlf() {
        let dir = tempdir().expect("create tempdir");
        let file = dir.path().join("large-5mb.md");

        // Build ~5MB / 100,000-line Markdown document
        let line = "- Stress test line with中文 and ASCII 1234567890.\n";
        let big_content = line.repeat(100_000);
        assert!(big_content.len() > 4_800_000);

        let state = AppState::new();
        state
            .authorize_save_target(&file)
            .expect("authorize save target");

        let started_write = std::time::Instant::now();
        let saved = save_markdown_inner(&state, &file, &big_content, LineEnding::Crlf, true)
            .expect("save 5mb doc");
        assert!(started_write.elapsed().as_secs() < 5);
        assert_eq!(saved.file_name, "large-5mb.md");

        let started_read = std::time::Instant::now();
        let loaded = read_markdown_inner(&state, &file).expect("read 5mb doc");
        assert!(started_read.elapsed().as_secs() < 5);
        assert!(loaded.has_bom);
        assert_eq!(loaded.line_ending, LineEnding::Crlf);
        assert_eq!(loaded.content.len(), big_content.len());
    }

    #[test]
    fn preserves_bom_only_no_trailing_newline_and_rejects_invalid_utf8() {
        // BOM-only empty file roundtrips byte-for-byte
        let bom_only = b"\xEF\xBB\xBF";
        let (text, ending, bom) = decode_markdown_bytes(bom_only).expect("decode bom-only");
        assert_eq!(text, "");
        assert_eq!(ending, LineEnding::Lf);
        assert!(bom);
        assert_eq!(encode_markdown_bytes(&text, ending, bom), bom_only);

        // Single-line file without trailing newline roundtrips byte-for-byte
        let no_nl = "单行中文标题 — no newline".as_bytes();
        let (text2, ending2, bom2) = decode_markdown_bytes(no_nl).expect("decode no-nl");
        assert_eq!(text2, "单行中文标题 — no newline");
        assert_eq!(ending2, LineEnding::Lf);
        assert!(!bom2);
        assert_eq!(encode_markdown_bytes(&text2, ending2, bom2), no_nl);

        // Complex CRLF + BOM document preserves exact bytes on encode
        let complex =
            "\u{FEFF}---\r\ntitle: 测试\r\n---\r\n\r\n| A | B |\r\n| :--- | ---: |\r\n| $100 | $E=mc^2$ |\r\n";
        let (text3, ending3, bom3) =
            decode_markdown_bytes(complex.as_bytes()).expect("decode complex");
        assert!(bom3);
        assert_eq!(ending3, LineEnding::Crlf);
        assert_eq!(
            encode_markdown_bytes(&text3, ending3, bom3),
            complex.as_bytes()
        );

        // Invalid UTF-8 bytes must fail cleanly instead of panicking or corrupting data
        let invalid_utf8 = &[0xFF, 0xFE, 0x00, 0x23];
        assert!(decode_markdown_bytes(invalid_utf8).is_err());
    }
}
