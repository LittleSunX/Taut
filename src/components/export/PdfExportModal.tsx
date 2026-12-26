import { AlertCircle, FileDown, Loader2, Printer, X } from "lucide-react";
import { useEffect, useState } from "react";
import { formatShortcut } from "@/constants/shortcuts";
import type { TranslationKey } from "@/i18n";
import { useI18n } from "@/i18n/useI18n";
import { exportCurrentDocumentNativePdf, exportPrintToPdf } from "@/services/export-actions";
import type {
  PdfExportPreset,
  PdfMarginPreset,
  PdfOrientation,
  PdfPaperSize,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";

const PAPER_OPTIONS: readonly {
  value: PdfPaperSize;
  labelKey: TranslationKey;
  dims: string;
}[] = [
  { value: "a4", labelKey: "export.pdfPaperA4", dims: "210 × 297 mm" },
  { value: "letter", labelKey: "export.pdfPaperLetter", dims: "216 × 279 mm" },
  { value: "legal", labelKey: "export.pdfPaperLegal", dims: "216 × 356 mm" },
];

const ORIENTATION_OPTIONS: readonly {
  value: PdfOrientation;
  labelKey: TranslationKey;
}[] = [
  { value: "portrait", labelKey: "export.pdfOrientationPortrait" },
  { value: "landscape", labelKey: "export.pdfOrientationLandscape" },
];

const MARGIN_OPTIONS: readonly {
  value: PdfMarginPreset;
  labelKey: TranslationKey;
}[] = [
  { value: "default", labelKey: "export.pdfMarginDefault" },
  { value: "compact", labelKey: "export.pdfMarginCompact" },
  { value: "wide", labelKey: "export.pdfMarginWide" },
  { value: "none", labelKey: "export.pdfMarginNone" },
];

/**
 * Focused desktop dialog for configuring layout presets and running silent native PDF export.
 * Persists the chosen preset across sessions and also offers a one-click jump to the OS print dialog.
 */
export function PdfExportModal() {
  const open = useSettingsStore((s) => s.pdfExportOpen);
  const closePdfExport = useSettingsStore((s) => s.closePdfExport);
  const paperSize = useSettingsStore((s) => s.pdfPaperSize);
  const orientation = useSettingsStore((s) => s.pdfOrientation);
  const marginPreset = useSettingsStore((s) => s.pdfMarginPreset);
  const printBackground = useSettingsStore((s) => s.pdfPrintBackground);
  const showHeaderFooter = useSettingsStore((s) => s.pdfShowHeaderFooter);
  const forceLightPaper = useSettingsStore((s) => s.pdfForceLightPaper);
  const updatePdfPreset = useSettingsStore((s) => s.updatePdfPreset);

  const platform = useEditorStore((s) => s.platform);
  const showNotice = useEditorStore((s) => s.showNotice);
  const { t } = useI18n();

  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!exporting) {
          closePdfExport();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [closePdfExport, exporting, open]);

  if (!open) {
    return null;
  }

  const preset: PdfExportPreset = {
    paperSize,
    orientation,
    marginPreset,
    printBackground,
    showHeaderFooter,
    forceLightPaper,
  };

  const activePaper = PAPER_OPTIONS.find((p) => p.value === paperSize) ?? PAPER_OPTIONS[0];
  const isMac = platform === "macos";

  const handleExportPdf = async () => {
    if (exporting) return;
    setErrorMsg(null);
    setExporting(true);
    try {
      const outcome = await exportCurrentDocumentNativePdf(preset, t);
      if (outcome.ok) {
        closePdfExport();
        if (outcome.message) {
          showNotice({ kind: "success", text: outcome.message });
        }
      } else if (outcome.message) {
        setErrorMsg(outcome.message);
      }
    } finally {
      setExporting(false);
    }
  };

  const handleSystemPrint = () => {
    if (exporting) return;
    closePdfExport();
    requestAnimationFrame(() => {
      void exportPrintToPdf(preset);
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("export.pdfModalTitle")}
      onClick={() => {
        if (!exporting) closePdfExport();
      }}
      className="taut-no-print fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-[460px] max-w-[94vw] flex-col overflow-hidden rounded-xl border shadow-2xl"
        style={{
          backgroundColor: "var(--taut-bg)",
          borderColor: "var(--taut-border)",
          color: "var(--taut-text)",
        }}
      >
        {/* Header */}
        <div
          className="flex h-11 shrink-0 items-center justify-between border-b px-4"
          style={{ borderColor: "var(--taut-border)" }}
        >
          <div className="flex items-center gap-2">
            <FileDown className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-semibold">{t("export.pdfModalTitle")}</h2>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={closePdfExport}
            aria-label={t("settings.close")}
            style={{ color: "var(--taut-text-muted)" }}
            className="taut-hover flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-col gap-4 px-5 py-4 text-xs">
          {/* Paper size */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-medium">{t("export.pdfPaperSize")}</span>
              <span className="text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
                {activePaper.dims}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {PAPER_OPTIONS.map((opt) => {
                const selected = paperSize === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={exporting}
                    aria-pressed={selected}
                    onClick={() => void updatePdfPreset({ paperSize: opt.value })}
                    style={{
                      borderColor: selected ? "var(--taut-accent)" : "var(--taut-border)",
                      backgroundColor: selected ? "var(--taut-bg-hover)" : "transparent",
                      color: selected ? "var(--taut-accent)" : "var(--taut-text)",
                    }}
                    className="taut-hover h-8 rounded-md border px-2 font-medium transition-colors"
                  >
                    {t(opt.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Orientation */}
          <div className="flex flex-col gap-1.5">
            <span className="font-medium">{t("export.pdfOrientation")}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {ORIENTATION_OPTIONS.map((opt) => {
                const selected = orientation === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={exporting}
                    aria-pressed={selected}
                    onClick={() => void updatePdfPreset({ orientation: opt.value })}
                    style={{
                      borderColor: selected ? "var(--taut-accent)" : "var(--taut-border)",
                      backgroundColor: selected ? "var(--taut-bg-hover)" : "transparent",
                      color: selected ? "var(--taut-accent)" : "var(--taut-text)",
                    }}
                    className="taut-hover h-8 rounded-md border px-2 font-medium transition-colors"
                  >
                    {t(opt.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Margins */}
          <div className="flex flex-col gap-1.5">
            <span className="font-medium">{t("export.pdfMargins")}</span>
            <div className="grid grid-cols-4 gap-1.5">
              {MARGIN_OPTIONS.map((opt) => {
                const selected = marginPreset === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={exporting}
                    aria-pressed={selected}
                    onClick={() => void updatePdfPreset({ marginPreset: opt.value })}
                    style={{
                      borderColor: selected ? "var(--taut-accent)" : "var(--taut-border)",
                      backgroundColor: selected ? "var(--taut-bg-hover)" : "transparent",
                      color: selected ? "var(--taut-accent)" : "var(--taut-text)",
                    }}
                    className="taut-hover h-8 rounded-md border px-2 font-medium transition-colors"
                  >
                    {t(opt.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Options toggles */}
          <div
            className="flex flex-col gap-2.5 rounded-lg border p-3"
            style={{
              backgroundColor: "var(--taut-bg-subtle)",
              borderColor: "var(--taut-border)",
            }}
          >
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="font-medium">{t("export.pdfForceLightPaper")}</span>
                <span className="text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
                  {t("export.pdfForceLightPaperDesc")}
                </span>
              </div>
              <input
                type="checkbox"
                disabled={exporting}
                checked={forceLightPaper}
                onChange={(e) => void updatePdfPreset({ forceLightPaper: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="font-medium">{t("export.pdfPrintBackground")}</span>
                <span className="text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
                  {t("export.pdfPrintBackgroundDesc")}
                </span>
              </div>
              <input
                type="checkbox"
                disabled={exporting}
                checked={printBackground}
                onChange={(e) => void updatePdfPreset({ printBackground: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="font-medium">{t("export.pdfShowHeaderFooter")}</span>
                <span className="text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
                  {t("export.pdfShowHeaderFooterDesc")}
                </span>
              </div>
              <input
                type="checkbox"
                disabled={exporting}
                checked={showHeaderFooter}
                onChange={(e) => void updatePdfPreset({ showHeaderFooter: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-red-600 dark:text-red-400">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="break-all leading-relaxed">{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between border-t px-4 py-3"
          style={{
            backgroundColor: "var(--taut-bg-subtle)",
            borderColor: "var(--taut-border)",
          }}
        >
          <button
            type="button"
            disabled={exporting}
            onClick={handleSystemPrint}
            style={{ color: "var(--taut-text-muted)" }}
            className="taut-hover flex h-8 items-center gap-1.5 rounded-md px-2 text-xs transition-colors disabled:opacity-45"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>
              {t("export.pdfSystemPrint")} ({formatShortcut("exportPdf", isMac)})
            </span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={closePdfExport}
              style={{ borderColor: "var(--taut-border)", color: "var(--taut-text)" }}
              className="taut-hover h-8 rounded-md border px-3 text-xs font-medium disabled:opacity-45"
            >
              {t("dialog.cancel")}
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportPdf()}
              className="flex h-8 items-center gap-1.5 rounded-md bg-blue-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
            >
              {exporting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t("export.pdfExporting")}</span>
                </>
              ) : (
                <>
                  <FileDown className="h-3.5 w-3.5" />
                  <span>{t("export.pdfAction")}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
