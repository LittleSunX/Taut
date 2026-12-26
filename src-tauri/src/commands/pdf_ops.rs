use serde::Deserialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{State, WebviewWindow};

use crate::state::AppState;

#[cfg(target_os = "macos")]
use crate::commands::fs_ops::atomic_write_bytes;

#[cfg(any(target_os = "windows", target_os = "linux", test))]
use std::fs;
#[cfg(any(target_os = "windows", target_os = "linux", test))]
use std::time::{SystemTime, UNIX_EPOCH};

const MM_PER_INCH: f64 = 25.4;
const PDF_EXPORT_TIMEOUT_SECS: u64 = 30;
const MAX_HEADER_TITLE_CHARS: usize = 120;

static PDF_EXPORT_IN_PROGRESS: AtomicBool = AtomicBool::new(false);

struct PdfExportGuard;

impl PdfExportGuard {
    fn acquire() -> Result<Self, String> {
        PDF_EXPORT_IN_PROGRESS
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map(|_| Self)
            .map_err(|_| "Another PDF export is already in progress".to_string())
    }
}

impl Drop for PdfExportGuard {
    fn drop(&mut self) {
        PDF_EXPORT_IN_PROGRESS.store(false, Ordering::Release);
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PdfPaperSize {
    A4,
    Letter,
    Legal,
}

impl PdfPaperSize {
    pub fn dimensions_mm(self) -> (f64, f64) {
        match self {
            Self::A4 => (210.0, 297.0),
            Self::Letter => (215.9, 279.4),
            Self::Legal => (215.9, 355.6),
        }
    }

    pub fn dimensions_inches(self) -> (f64, f64) {
        let (w_mm, h_mm) = self.dimensions_mm();
        (w_mm / MM_PER_INCH, h_mm / MM_PER_INCH)
    }

    pub fn pwg_name(self) -> &'static str {
        match self {
            Self::A4 => "iso_a4",
            Self::Letter => "na_letter",
            Self::Legal => "na_legal",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PdfOrientation {
    Portrait,
    Landscape,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PdfMarginPreset {
    Default,
    Compact,
    Wide,
    None,
}

impl PdfMarginPreset {
    /// Returns `(top_mm, right_mm, bottom_mm, left_mm)`.
    pub fn margins_mm(self) -> (f64, f64, f64, f64) {
        match self {
            Self::Default => (18.0, 16.0, 18.0, 16.0),
            Self::Compact => (12.0, 10.0, 12.0, 10.0),
            Self::Wide => (25.4, 25.4, 25.4, 25.4),
            Self::None => (0.0, 0.0, 0.0, 0.0),
        }
    }

    /// Returns `(top_in, right_in, bottom_in, left_in)`.
    pub fn margins_inches(self) -> (f64, f64, f64, f64) {
        let (top, right, bottom, left) = self.margins_mm();
        (
            top / MM_PER_INCH,
            right / MM_PER_INCH,
            bottom / MM_PER_INCH,
            left / MM_PER_INCH,
        )
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfExportOptions {
    pub output_path: String,
    pub paper_size: PdfPaperSize,
    pub orientation: PdfOrientation,
    pub margin_preset: PdfMarginPreset,
    pub print_background: bool,
    pub show_header_footer: bool,
    pub header_title: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ResolvedPdfGeometry {
    pub width_inches: f64,
    pub height_inches: f64,
    pub margins_mm: (f64, f64, f64, f64),
    pub margins_inches: (f64, f64, f64, f64),
    pub pwg_paper_name: &'static str,
    pub is_landscape: bool,
    pub print_background: bool,
    pub show_header_footer: bool,
    pub header_title: String,
}

impl PdfExportOptions {
    pub fn resolve_geometry(&self) -> ResolvedPdfGeometry {
        let (width_inches, height_inches) = self.paper_size.dimensions_inches();
        let header_title = if self.show_header_footer {
            sanitize_header_title(self.header_title.as_deref())
        } else {
            String::new()
        };
        ResolvedPdfGeometry {
            width_inches,
            height_inches,
            margins_mm: self.margin_preset.margins_mm(),
            margins_inches: self.margin_preset.margins_inches(),
            pwg_paper_name: self.paper_size.pwg_name(),
            is_landscape: matches!(self.orientation, PdfOrientation::Landscape),
            print_background: self.print_background,
            show_header_footer: self.show_header_footer,
            header_title,
        }
    }
}

impl ResolvedPdfGeometry {
    pub fn validate(&self) -> Result<(), String> {
        if !self.width_inches.is_finite()
            || self.width_inches <= 0.0
            || !self.height_inches.is_finite()
            || self.height_inches <= 0.0
        {
            return Err("Invalid PDF paper dimensions".to_string());
        }
        let (t_mm, r_mm, b_mm, l_mm) = self.margins_mm;
        let (t_in, r_in, b_in, l_in) = self.margins_inches;
        if [t_mm, r_mm, b_mm, l_mm, t_in, r_in, b_in, l_in]
            .iter()
            .any(|v| !v.is_finite() || *v < 0.0)
        {
            return Err("Invalid PDF margin dimensions".to_string());
        }
        if self.pwg_paper_name.is_empty() {
            return Err("Invalid PDF paper identifier".to_string());
        }
        if self.header_title.chars().count() > MAX_HEADER_TITLE_CHARS {
            return Err("PDF header title exceeds maximum length".to_string());
        }
        // Touch orientation & flag fields uniformly across all platform targets.
        let _flags = (
            self.is_landscape,
            self.print_background,
            self.show_header_footer,
        );
        Ok(())
    }
}

pub fn sanitize_header_title(raw: Option<&str>) -> String {
    let cleaned: String = raw
        .unwrap_or("")
        .chars()
        .map(|ch| if ch.is_control() { ' ' } else { ch })
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(MAX_HEADER_TITLE_CHARS).collect()
}

fn validate_pdf_output_path(state: &AppState, raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("PDF output path cannot be empty".to_string());
    }
    let path = PathBuf::from(trimmed);
    let is_pdf = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false);
    if !is_pdf {
        return Err("PDF output file must use the .pdf extension".to_string());
    }
    if !state.is_save_target_authorized(&path) {
        return Err("Access denied: PDF output path is outside authorized scope".to_string());
    }
    if path.exists() {
        if let Ok(meta) = std::fs::metadata(&path) {
            if meta.permissions().readonly() {
                return Err(format!(
                    "Cannot overwrite read-only file: {}",
                    path.display()
                ));
            }
        }
    }
    Ok(path)
}

#[cfg(any(target_os = "windows", target_os = "linux", test))]
fn build_temp_pdf_path(target: &Path) -> Result<PathBuf, String> {
    let parent = target
        .parent()
        .ok_or_else(|| "PDF output path has no parent directory".to_string())?;
    if !parent.exists() {
        return Err(format!(
            "Target directory does not exist: {}",
            parent.display()
        ));
    }
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    Ok(parent.join(format!(".taut-pdf-{pid}-{nanos}.tmp.pdf")))
}

#[cfg(any(target_os = "windows", target_os = "linux", test))]
fn commit_temp_pdf(tmp: &Path, target: &Path) -> Result<(), String> {
    if !tmp.is_file() {
        return Err("PDF renderer did not produce an output file".to_string());
    }
    let meta = fs::metadata(tmp).map_err(|e| format!("Failed to inspect generated PDF: {e}"))?;
    if meta.len() == 0 {
        let _ = fs::remove_file(tmp);
        return Err("Generated PDF file was empty".to_string());
    }

    if target.exists() {
        if let Ok(target_meta) = fs::metadata(target) {
            if target_meta.permissions().readonly() {
                let _ = fs::remove_file(tmp);
                return Err(format!(
                    "Cannot overwrite read-only file: {}",
                    target.display()
                ));
            }
        }
    }

    let mut last_err: Option<std::io::Error> = None;
    for attempt in 0..4u32 {
        #[cfg(target_os = "windows")]
        if target.exists() {
            let _ = fs::remove_file(target);
        }
        match fs::rename(tmp, target) {
            Ok(()) => return Ok(()),
            Err(err) => {
                last_err = Some(err);
                if attempt < 3 {
                    std::thread::sleep(Duration::from_millis(45 * u64::from(attempt + 1)));
                }
            }
        }
    }

    let _ = fs::remove_file(tmp);
    Err(format!(
        "Failed to finalize PDF file at {}: {}",
        target.display(),
        last_err
            .map(|e| e.to_string())
            .unwrap_or_else(|| "unknown I/O error".to_string())
    ))
}

#[cfg(any(target_os = "linux", test))]
fn path_to_file_uri(path: &Path) -> String {
    use percent_encoding::{utf8_percent_encode, AsciiSet, CONTROLS};

    // Keep POSIX path separators and unreserved URI characters intact; percent-encode spaces/Unicode.
    const PATH_ENCODE_SET: &AsciiSet = &CONTROLS
        .add(b' ')
        .add(b'"')
        .add(b'#')
        .add(b'%')
        .add(b'<')
        .add(b'>')
        .add(b'?')
        .add(b'`')
        .add(b'{')
        .add(b'}')
        .add(b'[')
        .add(b']')
        .add(b'^')
        .add(b'|');

    let raw = path.to_string_lossy().replace('\\', "/");
    let encoded = utf8_percent_encode(&raw, PATH_ENCODE_SET).to_string();
    if encoded.starts_with('/') {
        format!("file://{encoded}")
    } else {
        format!("file:///{encoded}")
    }
}

#[cfg(target_os = "windows")]
async fn render_native_pdf_platform(
    window: WebviewWindow,
    target_path: PathBuf,
    geometry: ResolvedPdfGeometry,
) -> Result<(), String> {
    use std::sync::Mutex;
    use tokio::sync::oneshot;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Environment6, ICoreWebView2_7, COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE,
        COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
    };
    use webview2_com::PrintToPdfCompletedHandler;
    use windows_core::{Interface, HSTRING};

    let tmp_path = build_temp_pdf_path(&target_path)?;
    let tmp_for_webview = tmp_path.clone();
    let (tx, rx) = oneshot::channel::<Result<(), String>>();
    let tx_slot = std::sync::Arc::new(Mutex::new(Some(tx)));
    let tx_dispatch = tx_slot.clone();

    let schedule_res = window.with_webview(move |wv| {
        let invoke_result: Result<(), String> = (|| unsafe {
            let core_webview = wv
                .controller()
                .CoreWebView2()
                .map_err(|e| format!("Failed to access WebView2 instance: {e}"))?;
            let webview7: ICoreWebView2_7 = core_webview
                .cast()
                .map_err(|e| format!("WebView2 runtime does not support PrintToPdf: {e}"))?;
            let env6: ICoreWebView2Environment6 = wv
                .environment()
                .cast()
                .map_err(|e| format!("WebView2 runtime does not support PrintSettings: {e}"))?;

            let settings = env6
                .CreatePrintSettings()
                .map_err(|e| format!("Failed to create WebView2 print settings: {e}"))?;

            let orientation = if geometry.is_landscape {
                COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE
            } else {
                COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT
            };
            settings
                .SetOrientation(orientation)
                .map_err(|e| format!("Failed to set PDF orientation: {e}"))?;
            settings
                .SetPageWidth(geometry.width_inches)
                .map_err(|e| format!("Failed to set PDF page width: {e}"))?;
            settings
                .SetPageHeight(geometry.height_inches)
                .map_err(|e| format!("Failed to set PDF page height: {e}"))?;

            let (top_in, right_in, bottom_in, left_in) = geometry.margins_inches;
            settings
                .SetMarginTop(top_in)
                .map_err(|e| format!("Failed to set top margin: {e}"))?;
            settings
                .SetMarginRight(right_in)
                .map_err(|e| format!("Failed to set right margin: {e}"))?;
            settings
                .SetMarginBottom(bottom_in)
                .map_err(|e| format!("Failed to set bottom margin: {e}"))?;
            settings
                .SetMarginLeft(left_in)
                .map_err(|e| format!("Failed to set left margin: {e}"))?;
            settings
                .SetShouldPrintBackgrounds(geometry.print_background)
                .map_err(|e| format!("Failed to set PDF background printing: {e}"))?;
            settings
                .SetShouldPrintHeaderAndFooter(geometry.show_header_footer)
                .map_err(|e| format!("Failed to set PDF header/footer option: {e}"))?;

            if geometry.show_header_footer {
                let title_h = HSTRING::from(geometry.header_title.as_str());
                let empty_footer = HSTRING::from("");
                let _ = settings.SetHeaderTitle(&title_h);
                let _ = settings.SetFooterUri(&empty_footer);
            }

            let tx_cb = tx_dispatch.clone();
            let handler = PrintToPdfCompletedHandler::create(Box::new(move |hr, is_successful| {
                let outcome = match hr {
                    Ok(()) if is_successful => Ok(()),
                    Ok(()) => Err("WebView2 reported PDF export failure".to_string()),
                    Err(err) => Err(format!("WebView2 PrintToPdf failed: {err}")),
                };
                if let Some(sender) = crate::sync_ext::lock_or_recover(&tx_cb).take() {
                    let _ = sender.send(outcome);
                }
                Ok(())
            }));

            let tmp_h = HSTRING::from(tmp_for_webview.as_os_str());
            webview7
                .PrintToPdf(&tmp_h, &settings, &handler)
                .map_err(|e| format!("Failed to invoke WebView2 PrintToPdf: {e}"))?;

            Ok(())
        })();

        if let Err(err) = invoke_result {
            if let Some(sender) = crate::sync_ext::lock_or_recover(&tx_dispatch).take() {
                let _ = sender.send(Err(err));
            }
        }
    });

    if let Err(err) = schedule_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed to schedule WebView2 PDF export: {err}"));
    }

    let render_outcome = tokio::time::timeout(Duration::from_secs(PDF_EXPORT_TIMEOUT_SECS), rx)
        .await
        .map_err(|_| "Timed out waiting for native PDF export".to_string())
        .and_then(|res| {
            res.map_err(|_| "PDF export channel closed unexpectedly".to_string())
                .and_then(|inner| inner)
        });

    if let Err(err) = render_outcome {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }

    tokio::task::spawn_blocking(move || commit_temp_pdf(&tmp_path, &target_path))
        .await
        .map_err(|e| format!("PDF finalization task failed: {e}"))?
}

#[cfg(target_os = "macos")]
async fn render_native_pdf_platform(
    window: WebviewWindow,
    target_path: PathBuf,
    _geometry: ResolvedPdfGeometry,
) -> Result<(), String> {
    use block2::RcBlock;
    use objc2_foundation::{NSData, NSError};
    use objc2_web_kit::WKWebView;
    use std::sync::Mutex;
    use tokio::sync::oneshot;

    let (tx, rx) = oneshot::channel::<Result<Vec<u8>, String>>();
    let tx_slot = std::sync::Arc::new(Mutex::new(Some(tx)));
    let tx_dispatch = tx_slot.clone();

    let schedule_res = window.with_webview(move |wv| {
        let tx_cb = tx_dispatch.clone();
        let block = RcBlock::new(move |data: *mut NSData, error: *mut NSError| {
            let outcome = unsafe {
                if !error.is_null() {
                    let desc = (&*error).localizedDescription().to_string();
                    Err(format!("WKWebView PDF export failed: {desc}"))
                } else if !data.is_null() {
                    Ok((&*data).to_vec())
                } else {
                    Err("WKWebView returned empty PDF data".to_string())
                }
            };
            if let Some(sender) = crate::sync_ext::lock_or_recover(&tx_cb).take() {
                let _ = sender.send(outcome);
            }
        });

        unsafe {
            let wk_webview: &WKWebView = &*wv.inner().cast();
            wk_webview.createPDFWithConfiguration_completionHandler(None, &block);
        }
    });

    if let Err(err) = schedule_res {
        return Err(format!("Failed to schedule macOS PDF export: {err}"));
    }

    let bytes = tokio::time::timeout(Duration::from_secs(PDF_EXPORT_TIMEOUT_SECS), rx)
        .await
        .map_err(|_| "Timed out waiting for macOS PDF export".to_string())
        .and_then(|res| {
            res.map_err(|_| "PDF export channel closed unexpectedly".to_string())
                .and_then(|inner| inner)
        })?;

    if bytes.is_empty() {
        return Err("Generated PDF file was empty".to_string());
    }

    tokio::task::spawn_blocking(move || atomic_write_bytes(&target_path, &bytes))
        .await
        .map_err(|e| format!("PDF save task failed: {e}"))?
}

#[cfg(target_os = "linux")]
async fn render_native_pdf_platform(
    window: WebviewWindow,
    target_path: PathBuf,
    geometry: ResolvedPdfGeometry,
) -> Result<(), String> {
    use std::sync::{Arc, Mutex};
    use tokio::sync::oneshot;
    use webkit2gtk::{PrintOperation, PrintOperationExt};

    let tmp_path = build_temp_pdf_path(&target_path)?;
    let tmp_uri = path_to_file_uri(&tmp_path);
    let (tx, rx) = oneshot::channel::<Result<(), String>>();
    let tx_slot: Arc<Mutex<Option<oneshot::Sender<Result<(), String>>>>> =
        Arc::new(Mutex::new(Some(tx)));

    let tx_dispatch = tx_slot.clone();
    let schedule_res = window.with_webview(move |wv| {
        let wk_webview = wv.inner();
        let print_op = PrintOperation::new(&wk_webview);

        let page_setup = gtk::PageSetup::new();
        let paper_size = gtk::PaperSize::new(Some(geometry.pwg_paper_name));
        page_setup.set_paper_size(&paper_size);
        page_setup.set_orientation(if geometry.is_landscape {
            gtk::PageOrientation::Landscape
        } else {
            gtk::PageOrientation::Portrait
        });
        let (top_mm, right_mm, bottom_mm, left_mm) = geometry.margins_mm;
        page_setup.set_top_margin(top_mm, gtk::Unit::Mm);
        page_setup.set_right_margin(right_mm, gtk::Unit::Mm);
        page_setup.set_bottom_margin(bottom_mm, gtk::Unit::Mm);
        page_setup.set_left_margin(left_mm, gtk::Unit::Mm);
        print_op.set_page_setup(&page_setup);

        let settings = gtk::PrintSettings::new();
        settings.set_printer("Print to File");
        settings.set("output-file-format", Some("pdf"));
        settings.set("output-uri", Some(&tmp_uri));
        print_op.set_print_settings(&settings);

        let tx_failed = tx_dispatch.clone();
        print_op.connect_failed(move |_op, err| {
            if let Some(sender) = crate::sync_ext::lock_or_recover(&tx_failed).take() {
                let _ = sender.send(Err(format!("WebKitGTK PDF export failed: {err}")));
            }
        });

        let tx_finished = tx_dispatch.clone();
        print_op.connect_finished(move |_op| {
            if let Some(sender) = crate::sync_ext::lock_or_recover(&tx_finished).take() {
                let _ = sender.send(Ok(()));
            }
        });

        print_op.print();
    });

    if let Err(err) = schedule_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("Failed to schedule WebKitGTK PDF export: {err}"));
    }

    let render_outcome = tokio::time::timeout(Duration::from_secs(PDF_EXPORT_TIMEOUT_SECS), rx)
        .await
        .map_err(|_| "Timed out waiting for Linux PDF export".to_string())
        .and_then(|res| {
            res.map_err(|_| "PDF export channel closed unexpectedly".to_string())
                .and_then(|inner| inner)
        });

    if let Err(err) = render_outcome {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }

    tokio::task::spawn_blocking(move || commit_temp_pdf(&tmp_path, &target_path))
        .await
        .map_err(|e| format!("PDF finalization task failed: {e}"))?
}

#[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
async fn render_native_pdf_platform(
    _window: WebviewWindow,
    _target_path: PathBuf,
    _geometry: ResolvedPdfGeometry,
) -> Result<(), String> {
    Err("Silent native PDF export is not supported on this platform".to_string())
}

#[tauri::command]
pub async fn export_native_pdf(
    window: WebviewWindow,
    state: State<'_, AppState>,
    options: PdfExportOptions,
) -> Result<String, String> {
    let _guard = PdfExportGuard::acquire()?;
    let target_path = validate_pdf_output_path(&state, &options.output_path)?;
    let geometry = options.resolve_geometry();
    geometry.validate()?;

    render_native_pdf_platform(window, target_path.clone(), geometry).await?;
    Ok(target_path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn computes_paper_dimensions_margins_and_sanitizes_header_title() {
        let opts = PdfExportOptions {
            output_path: "demo.pdf".to_string(),
            paper_size: PdfPaperSize::A4,
            orientation: PdfOrientation::Portrait,
            margin_preset: PdfMarginPreset::Default,
            print_background: true,
            show_header_footer: true,
            header_title: Some("  Taut\n\tGuide \x07  v1  ".to_string()),
        };
        let geo = opts.resolve_geometry();
        assert!((geo.width_inches - (210.0 / 25.4)).abs() < 1e-6);
        assert!((geo.height_inches - (297.0 / 25.4)).abs() < 1e-6);
        assert_eq!(geo.margins_mm, (18.0, 16.0, 18.0, 16.0));
        assert_eq!(geo.pwg_paper_name, "iso_a4");
        assert_eq!(geo.header_title, "Taut Guide v1");

        assert_eq!(PdfPaperSize::Letter.dimensions_mm(), (215.9, 279.4));
        assert_eq!(PdfPaperSize::Legal.dimensions_mm(), (215.9, 355.6));
        assert_eq!(
            PdfMarginPreset::Compact.margins_mm(),
            (12.0, 10.0, 12.0, 10.0)
        );
        assert_eq!(PdfMarginPreset::Wide.margins_mm(), (25.4, 25.4, 25.4, 25.4));
        assert_eq!(PdfMarginPreset::None.margins_mm(), (0.0, 0.0, 0.0, 0.0));

        let long_title = "a".repeat(200);
        assert_eq!(sanitize_header_title(Some(&long_title)).len(), 120);
    }

    #[test]
    fn encodes_file_uris_safely_for_spaces_and_unicode() {
        let uri = path_to_file_uri(Path::new("/tmp/my notes/测试 文档#1.pdf"));
        assert!(uri.starts_with("file:///tmp/my%20notes/"));
        assert!(uri.contains("%231.pdf"));
        assert!(!uri.contains(' '));
    }

    #[test]
    fn enforces_pdf_extension_authorization_and_atomic_commit() {
        let dir = tempdir().expect("tempdir");
        let state = AppState::new();
        let target = dir.path().join("report.pdf");
        let bad_ext = dir.path().join("report.txt");

        // Unauthorized target is rejected
        assert!(validate_pdf_output_path(&state, &target.to_string_lossy()).is_err());

        // Authorized wrong extension is rejected
        state.authorize_save_target(&bad_ext).expect("auth");
        assert!(validate_pdf_output_path(&state, &bad_ext.to_string_lossy()).is_err());

        // Authorized .pdf target succeeds
        state.authorize_save_target(&target).expect("auth");
        let validated =
            validate_pdf_output_path(&state, &target.to_string_lossy()).expect("valid pdf");
        assert_eq!(validated, target);

        // Atomic commit replaces existing file and cleans up temp file
        let tmp = build_temp_pdf_path(&target).expect("tmp path");
        fs::write(&tmp, b"%PDF-1.4\n%Taut test\n").expect("write tmp");
        commit_temp_pdf(&tmp, &target).expect("commit");
        assert!(!tmp.exists());
        assert_eq!(fs::read(&target).expect("read"), b"%PDF-1.4\n%Taut test\n");

        // Empty temp PDF is rejected and removed
        let empty_tmp = build_temp_pdf_path(&target).expect("empty tmp");
        fs::write(&empty_tmp, b"").expect("write empty");
        assert!(commit_temp_pdf(&empty_tmp, &target).is_err());
        assert!(!empty_tmp.exists());
    }
}
