use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const MAX_THEME_CSS_BYTES: u64 = 2 * 1024 * 1024; // 2 MB custom theme CSS safety limit

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UserThemeMeta {
    pub id: String,
    pub name: String,
    pub file_name: String,
}

fn validate_theme_file_name(file_name: &str) -> Result<String, String> {
    let trimmed = file_name.trim();
    if trimmed.is_empty()
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.contains('\0')
    {
        return Err("Invalid theme filename".to_string());
    }
    if !trimmed.to_ascii_lowercase().ends_with(".css") {
        return Err("Theme file must have a .css extension".to_string());
    }
    Ok(trimmed.to_string())
}

fn extract_theme_display_name(css: &str, stem: &str) -> String {
    for line in css.lines().take(12) {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("/*") {
            let inner = rest.trim_end_matches("*/").trim();
            if let Some(name) = inner.strip_prefix("@name:") {
                let display = name.trim();
                if !display.is_empty() {
                    return display.to_string();
                }
            }
        }
    }

    stem.split(['-', '_'])
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn list_themes_in_dir(dir: &Path) -> Result<Vec<UserThemeMeta>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let entries = fs::read_dir(dir).map_err(|e| format!("Failed to read themes directory: {e}"))?;
    let mut themes = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !file_name.to_ascii_lowercase().ends_with(".css") {
            continue;
        }
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("custom");
        if fs::metadata(&path).map(|m| m.len()).unwrap_or(u64::MAX) > MAX_THEME_CSS_BYTES {
            continue;
        }
        let css_head = fs::read_to_string(&path).unwrap_or_default();
        let name = extract_theme_display_name(&css_head, stem);

        themes.push(UserThemeMeta {
            id: format!("custom:{file_name}"),
            name,
            file_name: file_name.to_string(),
        });
    }

    themes.sort_by_key(|a| a.name.to_lowercase());
    Ok(themes)
}

fn read_theme_in_dir(dir: &Path, file_name: &str) -> Result<String, String> {
    let safe_name = validate_theme_file_name(file_name)?;
    let canonical_dir = dir
        .canonicalize()
        .map_err(|e| format!("Themes directory is unavailable: {e}"))?;
    let candidate = canonical_dir.join(&safe_name);
    let canonical_file = candidate
        .canonicalize()
        .map_err(|e| format!("Theme file not found: {e}"))?;

    if !canonical_file.starts_with(&canonical_dir) || !canonical_file.is_file() {
        return Err("Access denied: theme file escapes themes directory".to_string());
    }
    let meta =
        fs::metadata(&canonical_file).map_err(|e| format!("Failed to stat theme CSS: {e}"))?;
    if meta.len() > MAX_THEME_CSS_BYTES {
        return Err("Theme CSS file exceeds the 2 MB safety limit".to_string());
    }

    fs::read_to_string(&canonical_file).map_err(|e| format!("Failed to read theme CSS: {e}"))
}

fn resolve_user_themes_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed to resolve app config dir: {e}"))?
        .join("themes");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create themes directory: {e}"))?;
    Ok(dir)
}

#[tauri::command]
pub async fn list_user_themes(app: AppHandle) -> Result<Vec<UserThemeMeta>, String> {
    let dir = resolve_user_themes_dir(&app)?;
    list_themes_in_dir(&dir)
}

#[tauri::command]
pub async fn read_theme_css(app: AppHandle, file_name: String) -> Result<String, String> {
    let dir = resolve_user_themes_dir(&app)?;
    read_theme_in_dir(&dir, &file_name)
}

#[tauri::command]
pub async fn open_themes_dir(app: AppHandle) -> Result<String, String> {
    let dir = resolve_user_themes_dir(&app)?;
    let dir_str = dir.to_string_lossy().to_string();
    app.opener()
        .open_path(dir_str.clone(), None::<&str>)
        .map_err(|e| format!("Failed to open themes directory: {e}"))?;
    Ok(dir_str)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn lists_css_themes_extracts_name_and_blocks_traversal() {
        let dir = tempdir().expect("create tempdir");
        fs::write(
            dir.path().join("solarized-warm.css"),
            "/* @name: Solarized Warm */\n:root { --taut-bg: #fdf6e3; }\n",
        )
        .expect("write css 1");
        fs::write(
            dir.path().join("midnight_ink.css"),
            ":root { --taut-bg: #111; }\n",
        )
        .expect("write css 2");
        fs::write(dir.path().join("ignore.txt"), "not css").expect("write txt");

        let list = list_themes_in_dir(dir.path()).expect("list themes");
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].name, "Midnight Ink");
        assert_eq!(list[1].name, "Solarized Warm");

        let css = read_theme_in_dir(dir.path(), "solarized-warm.css").expect("read css");
        assert!(css.contains("#fdf6e3"));

        assert!(read_theme_in_dir(dir.path(), "../secret.css").is_err());
        assert!(read_theme_in_dir(dir.path(), "sub/theme.css").is_err());
        assert!(read_theme_in_dir(dir.path(), "evil.js").is_err());
    }
}
