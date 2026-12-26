use percent_encoding::percent_decode_str;
use tauri::http::{header, Request, Response, StatusCode};
use tauri::{AppHandle, Manager, UriSchemeResponder};

use crate::state::{AppState, AssetResolveError};

pub const ASSET_SCHEME: &str = "taut-img";
const MAX_SERVED_ASSET_BYTES: u64 = 20 * 1024 * 1024; // 20 MB per asset read safety cap

pub fn parse_asset_request_uri(uri_path: &str) -> Option<(String, String)> {
    let decoded = percent_decode_str(uri_path).decode_utf8().ok()?;
    let trimmed = decoded.trim_start_matches('/');
    let (token, rel_path) = trimmed.split_once('/')?;
    if token.is_empty() || rel_path.is_empty() {
        return None;
    }
    Some((token.to_string(), rel_path.to_string()))
}

pub fn is_allowed_asset_mime(mime: &str) -> bool {
    matches!(
        mime,
        "image/png"
            | "image/jpeg"
            | "image/gif"
            | "image/webp"
            | "image/avif"
            | "image/bmp"
            | "image/x-icon"
            | "image/vnd.microsoft.icon"
            | "image/svg+xml"
    )
}

fn error_response(status: StatusCode, message: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .header("X-Content-Type-Options", "nosniff")
        .body(message.as_bytes().to_vec())
        .expect("valid error response")
}

pub fn build_asset_response(state: &AppState, uri_path: &str) -> Response<Vec<u8>> {
    let Some((token, rel_path)) = parse_asset_request_uri(uri_path) else {
        return error_response(StatusCode::BAD_REQUEST, "Malformed asset URI");
    };

    let resolved = match state.resolve_asset_path(&token, &rel_path) {
        Ok(path) => path,
        Err(AssetResolveError::Forbidden(reason)) => {
            return error_response(StatusCode::FORBIDDEN, reason);
        }
        Err(AssetResolveError::NotFound) => {
            return error_response(StatusCode::NOT_FOUND, "Asset not found");
        }
    };

    let mime = mime_guess::from_path(&resolved)
        .first_raw()
        .unwrap_or("application/octet-stream");

    if !is_allowed_asset_mime(mime) {
        return error_response(StatusCode::FORBIDDEN, "Unsupported asset MIME type");
    }

    let Ok(meta) = std::fs::metadata(&resolved) else {
        return error_response(StatusCode::NOT_FOUND, "Failed to stat asset");
    };
    if meta.len() > MAX_SERVED_ASSET_BYTES {
        return error_response(
            StatusCode::PAYLOAD_TOO_LARGE,
            "Asset exceeds maximum 20 MB size limit",
        );
    }

    let Ok(bytes) = std::fs::read(&resolved) else {
        return error_response(StatusCode::NOT_FOUND, "Failed to read asset");
    };

    let mut builder = Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "no-cache")
        .header("X-Content-Type-Options", "nosniff");

    if mime == "image/svg+xml" {
        builder = builder.header(header::CONTENT_SECURITY_POLICY, "sandbox");
    }

    builder.body(bytes).expect("valid asset response")
}

pub fn handle_asset_request(
    app: AppHandle,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let uri_path = request.uri().path().to_string();

    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let response = build_asset_response(&state, &uri_path);
        responder.respond(response);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn parses_encoded_unicode_and_spaces() {
        let parsed = parse_asset_request_uri("/tok-1/assets/%E6%B5%8B%E8%AF%95%20img.png")
            .expect("should parse valid uri");
        assert_eq!(parsed.0, "tok-1");
        assert_eq!(parsed.1, "assets/测试 img.png");

        assert!(parse_asset_request_uri("/").is_none());
        assert!(parse_asset_request_uri("/tok-1").is_none());
    }

    #[test]
    fn serves_svg_with_sandbox_csp_and_blocks_html() {
        let dir = tempdir().expect("create tempdir");
        let assets = dir.path().join("assets");
        fs::create_dir_all(&assets).expect("create assets");
        fs::write(assets.join("logo.svg"), b"<svg></svg>").expect("write svg");
        fs::write(assets.join("evil.html"), b"<script>alert(1)</script>").expect("write html");

        let state = AppState::new();
        let token = state
            .register_asset_root(dir.path())
            .expect("register root");

        let svg_resp = build_asset_response(&state, &format!("/{token}/assets/logo.svg"));
        assert_eq!(svg_resp.status(), StatusCode::OK);
        assert_eq!(
            svg_resp.headers().get(header::CONTENT_TYPE).unwrap(),
            "image/svg+xml"
        );
        assert_eq!(
            svg_resp
                .headers()
                .get(header::CONTENT_SECURITY_POLICY)
                .unwrap(),
            "sandbox"
        );

        let html_resp = build_asset_response(&state, &format!("/{token}/assets/evil.html"));
        assert_eq!(html_resp.status(), StatusCode::FORBIDDEN);

        let traversal_resp = build_asset_response(&state, &format!("/{token}/../secret.png"));
        assert_eq!(traversal_resp.status(), StatusCode::FORBIDDEN);
    }
}
