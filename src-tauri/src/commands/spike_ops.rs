use serde::Serialize;
use std::fs;
use tauri::{AppHandle, Manager, State};

use crate::state::AppState;

const SPIKE_SVG: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 120" width="420" height="120">
  <rect width="420" height="120" rx="14" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5"/>
  <rect x="20" y="24" width="72" height="72" rx="16" fill="#1E242B"/>
  <rect x="36" y="42" width="40" height="8" rx="3" fill="#F8FAFC"/>
  <rect x="52" y="48" width="8" height="32" rx="3" fill="#F8FAFC"/>
  <circle cx="74" cy="76" r="4" fill="#38BDF8"/>
  <text x="112" y="54" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="600" fill="#0F172A">taut-img:// Async Protocol OK</text>
  <text x="112" y="78" font-family="ui-monospace, Consolas, monospace" font-size="12" fill="#475569">Markdown source stays: ./assets/taut-spike.svg</text>
</svg>"##;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpikeAssetDemo {
    pub token: String,
    pub relative_path: String,
}

#[tauri::command]
pub fn init_spike_asset_demo(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SpikeAssetDemo, String> {
    let base_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("Failed to resolve cache dir: {e}"))?
        .join("phase0-spike");
    let assets_dir = base_dir.join("assets");
    fs::create_dir_all(&assets_dir).map_err(|e| format!("Failed to create spike dir: {e}"))?;

    let svg_path = assets_dir.join("taut-spike.svg");
    fs::write(&svg_path, SPIKE_SVG).map_err(|e| format!("Failed to write spike SVG: {e}"))?;

    let token = state.register_asset_root(&base_dir)?;

    Ok(SpikeAssetDemo {
        token,
        relative_path: "./assets/taut-spike.svg".to_string(),
    })
}

#[tauri::command]
pub fn get_pending_open_files(state: State<'_, AppState>) -> Vec<String> {
    state.take_pending_open_files()
}
