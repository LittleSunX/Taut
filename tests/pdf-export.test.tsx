// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PdfExportModal } from "@/components/export/PdfExportModal";
import { buildPdfDynamicPageCss, exportPrintToPdf } from "@/services/export-actions";
import { getDefaultSettings, mergeSettingsPatch } from "@/stores/settings-schema";
import { useSettingsStore } from "@/stores/settingsStore";

afterEach(() => {
  cleanup();
  useSettingsStore.setState({
    pdfExportOpen: false,
    pdfPaperSize: "a4",
    pdfOrientation: "portrait",
    pdfMarginPreset: "default",
    pdfPrintBackground: true,
    pdfShowHeaderFooter: false,
    pdfForceLightPaper: true,
  });
  document.documentElement.classList.remove("taut-exporting-pdf");
  delete document.documentElement.dataset.pdfLightPaper;
  document.getElementById("taut-pdf-page-style")?.remove();
});

beforeEach(() => {
  useSettingsStore.setState({
    localeSetting: "en",
    locale: "en",
    pdfExportOpen: false,
  });
});

describe("Native PDF export presets & modal", () => {
  it("generates accurate dynamic @page print CSS for paper sizes, orientations, and margins", () => {
    const css = buildPdfDynamicPageCss({
      paperSize: "letter",
      orientation: "landscape",
      marginPreset: "wide",
      printBackground: false,
      showHeaderFooter: false,
      forceLightPaper: true,
    });
    expect(css).toContain("size: Letter landscape;");
    expect(css).toContain("margin: 25.4mm;");
    expect(css).toContain("print-color-adjust: economy !important;");

    const compactA4 = buildPdfDynamicPageCss({
      paperSize: "a4",
      orientation: "portrait",
      marginPreset: "compact",
      printBackground: true,
      showHeaderFooter: true,
      forceLightPaper: false,
    });
    expect(compactA4).toContain("size: A4 portrait;");
    expect(compactA4).toContain("margin: 12mm 10mm;");
    expect(compactA4).toContain("print-color-adjust: exact !important;");
  });

  it("validates and merges PDF preset settings while falling back safely on invalid values", () => {
    const defaults = getDefaultSettings();
    const merged = mergeSettingsPatch(defaults, {
      pdfPaperSize: "legal",
      pdfOrientation: "landscape",
      pdfMarginPreset: "none",
      pdfPrintBackground: false,
      pdfShowHeaderFooter: true,
      pdfForceLightPaper: false,
    });
    expect(merged.pdfPaperSize).toBe("legal");
    expect(merged.pdfOrientation).toBe("landscape");
    expect(merged.pdfMarginPreset).toBe("none");
    expect(merged.pdfPrintBackground).toBe(false);
    expect(merged.pdfShowHeaderFooter).toBe(true);
    expect(merged.pdfForceLightPaper).toBe(false);

    const sanitized = mergeSettingsPatch(defaults, {
      pdfPaperSize: "a3-invalid",
      pdfOrientation: "diagonal",
      pdfMarginPreset: "huge",
    });
    expect(sanitized.pdfPaperSize).toBe("a4");
    expect(sanitized.pdfOrientation).toBe("portrait");
    expect(sanitized.pdfMarginPreset).toBe("default");
  });

  it("renders PdfExportModal, updates persisted presets, handles desktop-only notice, and closes on Escape", async () => {
    useSettingsStore.getState().openPdfExport();
    render(<PdfExportModal />);

    const dialog = screen.getByRole("dialog", { name: "Export PDF" });
    expect(dialog).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Letter" }));
    fireEvent.click(screen.getByRole("button", { name: "Landscape" }));
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));

    await waitFor(() => {
      const s = useSettingsStore.getState();
      expect(s.pdfPaperSize).toBe("letter");
      expect(s.pdfOrientation).toBe("landscape");
      expect(s.pdfMarginPreset).toBe("compact");
    });

    // Clicking Export PDF outside Tauri desktop surfaces clear desktop-only notice inside modal
    fireEvent.click(screen.getByRole("button", { name: "Export PDF…" }));
    await waitFor(() => {
      expect(screen.getByText(/desktop application/i)).toBeTruthy();
    });

    // Escape closes the modal cleanly
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(useSettingsStore.getState().pdfExportOpen).toBe(false);
    });
  });

  it("applies light-paper override during system print and restores dark theme cleanly afterward", async () => {
    document.documentElement.dataset.theme = "taut-dark";
    let themeDuringPrint = "";
    let lightFlagDuringPrint = "";
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {
      themeDuringPrint = document.documentElement.dataset.theme ?? "";
      lightFlagDuringPrint = document.documentElement.dataset.pdfLightPaper ?? "";
    });

    try {
      await exportPrintToPdf({
        paperSize: "a4",
        orientation: "portrait",
        marginPreset: "default",
        printBackground: true,
        showHeaderFooter: false,
        forceLightPaper: true,
      });
      expect(printSpy).toHaveBeenCalledTimes(1);
      expect(themeDuringPrint).toBe("taut-light");
      expect(lightFlagDuringPrint).toBe("true");
      expect(document.documentElement.dataset.theme).toBe("taut-dark");
      expect(document.documentElement.dataset.pdfLightPaper).toBeUndefined();
      expect(document.getElementById("taut-pdf-page-style")).toBeNull();
    } finally {
      printSpy.mockRestore();
      delete document.documentElement.dataset.theme;
    }
  });
});
