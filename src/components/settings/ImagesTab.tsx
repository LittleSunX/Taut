import { Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import {
  isTauriRuntime,
  scanUnusedImages,
  trashUnusedImages,
  type ImageSaveStrategy,
  type UnusedImagesReport,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { formatBytes } from "@/stores/updaterStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";

export function ImagesTab() {
  const imageSaveStrategy = useSettingsStore((s) => s.imageSaveStrategy);
  const setImageSaveStrategy = useSettingsStore((s) => s.setImageSaveStrategy);
  const activeFilePath = useEditorStore((s) => s.filePath);
  const workspaceRoot = useWorkspaceStore((s) => s.rootPath);
  const { t } = useI18n();

  const [scanningImages, setScanningImages] = useState(false);
  const [trashingImages, setTrashingImages] = useState(false);
  const [unusedReport, setUnusedReport] = useState<UnusedImagesReport | null>(null);
  const [selectedUnusedPaths, setSelectedUnusedPaths] = useState<Set<string>>(new Set());
  const [imageScanNotice, setImageScanNotice] = useState<string | null>(null);
  const [imageScanError, setImageScanError] = useState<string | null>(null);

  const imageScanScope = workspaceRoot ?? activeFilePath;

  const runUnusedImageScan = async () => {
    if (!imageScanScope || !isTauriRuntime()) return;
    setScanningImages(true);
    setImageScanError(null);
    setImageScanNotice(null);
    try {
      const report = await scanUnusedImages(imageScanScope);
      setUnusedReport(report);
      // Require explicit user selection before moving images to Trash (prevents accidental bulk deletion).
      setSelectedUnusedPaths(new Set());
    } catch (err) {
      setImageScanError(err instanceof Error ? err.message : String(err));
      setUnusedReport(null);
      setSelectedUnusedPaths(new Set());
    } finally {
      setScanningImages(false);
    }
  };

  const handleTrashSelectedImages = async () => {
    if (!imageScanScope || selectedUnusedPaths.size === 0 || !isTauriRuntime()) return;
    setTrashingImages(true);
    setImageScanError(null);
    try {
      const paths = Array.from(selectedUnusedPaths);
      const res = await trashUnusedImages(imageScanScope, paths);
      setImageScanNotice(
        t("settings.unusedImagesTrashed", {
          count: res.trashedCount,
          size: formatBytes(res.freedBytes),
        }),
      );
      const nextReport = await scanUnusedImages(imageScanScope);
      setUnusedReport(nextReport);
      setSelectedUnusedPaths(new Set());
    } catch (err) {
      setImageScanError(err instanceof Error ? err.message : String(err));
    } finally {
      setTrashingImages(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="taut-image-strategy" className="text-sm font-medium">
          {t("settings.imageStrategyLabel")}
        </label>
        <p className="text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
          {t("settings.imageStrategyDesc")}
        </p>
      </div>

      <select
        id="taut-image-strategy"
        value={imageSaveStrategy}
        onChange={(e) => void setImageSaveStrategy(e.target.value as ImageSaveStrategy)}
        className="h-9 w-full rounded-md border px-3 text-xs outline-none"
        style={{
          backgroundColor: "var(--taut-bg)",
          borderColor: "var(--taut-border)",
          color: "var(--taut-text)",
        }}
      >
        <option value="assets">{t("settings.imageStrategyAssets")}</option>
        <option value="same-name-assets">{t("settings.imageStrategySameName")}</option>
      </select>

      <div className="border-t" style={{ borderColor: "var(--taut-border)" }} />

      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-sm font-medium">{t("settings.unusedImagesTitle")}</div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
              {t("settings.unusedImagesDesc")}
            </p>
          </div>
          <button
            type="button"
            disabled={!imageScanScope || scanningImages || !isTauriRuntime()}
            onClick={() => void runUnusedImageScan()}
            style={{
              borderColor: "var(--taut-border)",
              backgroundColor: "var(--taut-bg-subtle)",
              color: "var(--taut-text)",
            }}
            className="taut-hover flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium disabled:opacity-45"
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span>
              {scanningImages
                ? t("settings.unusedImagesScanning")
                : t("settings.unusedImagesScanBtn")}
            </span>
          </button>
        </div>

        {!imageScanScope && (
          <div
            className="rounded-md border border-dashed p-3 text-xs"
            style={{
              borderColor: "var(--taut-border)",
              color: "var(--taut-text-muted)",
            }}
          >
            {t("settings.unusedImagesNoScope")}
          </div>
        )}

        {imageScanError && (
          <div className="rounded-md border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-600">
            {imageScanError}
          </div>
        )}

        {imageScanNotice && (
          <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {imageScanNotice}
          </div>
        )}

        {unusedReport && (
          <div
            className="space-y-2 rounded-lg border p-3"
            style={{
              borderColor: "var(--taut-border)",
              backgroundColor: "var(--taut-bg-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span style={{ color: "var(--taut-text-muted)" }}>
                {unusedReport.unused.length === 0
                  ? t("settings.unusedImagesNone", {
                      files: unusedReport.scannedMarkdownFiles,
                      images: unusedReport.totalImages,
                    })
                  : t("settings.unusedImagesSummary", {
                      count: unusedReport.unused.length,
                      size: formatBytes(unusedReport.totalUnusedBytes),
                    })}
              </span>
              {unusedReport.unused.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedUnusedPaths.size === unusedReport.unused.length) {
                      setSelectedUnusedPaths(new Set());
                    } else {
                      setSelectedUnusedPaths(new Set(unusedReport.unused.map((u) => u.path)));
                    }
                  }}
                  style={{ color: "var(--taut-accent)" }}
                  className="shrink-0 font-medium hover:underline"
                >
                  {selectedUnusedPaths.size === unusedReport.unused.length
                    ? t("settings.unusedImagesDeselectAll")
                    : t("settings.unusedImagesSelectAll")}
                </button>
              )}
            </div>

            {unusedReport.unused.length > 0 && (
              <>
                <div
                  className="max-h-36 space-y-1 overflow-y-auto rounded border p-1.5"
                  style={{
                    borderColor: "var(--taut-border)",
                    backgroundColor: "var(--taut-bg)",
                  }}
                >
                  {unusedReport.unused.map((item) => {
                    const checked = selectedUnusedPaths.has(item.path);
                    return (
                      <label
                        key={item.path}
                        className="taut-hover flex cursor-pointer items-center justify-between gap-2 rounded px-1.5 py-1 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSelectedUnusedPaths((prev) => {
                                const next = new Set(prev);
                                if (next.has(item.path)) {
                                  next.delete(item.path);
                                } else {
                                  next.add(item.path);
                                }
                                return next;
                              });
                            }}
                          />
                          <span
                            className="truncate font-mono text-[11px]"
                            title={item.relativePath}
                          >
                            {item.relativePath}
                          </span>
                        </span>
                        <span
                          className="shrink-0 font-mono text-[11px]"
                          style={{ color: "var(--taut-text-muted)" }}
                        >
                          {formatBytes(item.sizeBytes)}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={selectedUnusedPaths.size === 0 || trashingImages}
                    onClick={() => void handleTrashSelectedImages()}
                    className="flex h-7 items-center gap-1.5 rounded-md bg-red-600 px-3 text-xs font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-45"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {t("settings.unusedImagesTrashBtn", {
                        count: selectedUnusedPaths.size,
                      })}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
