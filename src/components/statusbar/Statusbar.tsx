import { ArrowUpCircle } from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { computeDownloadPercent, formatBytes, useUpdaterStore } from "@/stores/updaterStore";

export function Statusbar() {
  const wordCount = useEditorStore((s) => s.wordCount);
  const lineCount = useEditorStore((s) => s.lineCount);
  const lineEnding = useEditorStore((s) => s.lineEnding);
  const hasBom = useEditorStore((s) => s.hasBom);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const saveError = useEditorStore((s) => s.saveError);
  const mode = useEditorStore((s) => s.mode);
  const setLineEnding = useEditorStore((s) => s.setLineEnding);
  const toggleMode = useEditorStore((s) => s.toggleMode);
  const openSettings = useSettingsStore((s) => s.openSettings);
  const skippedUpdateVersion = useSettingsStore((s) => s.skippedUpdateVersion);

  const updateStatus = useUpdaterStore((s) => s.status);
  const availableVersion = useUpdaterStore((s) => s.availableVersion);
  const dismissedVersion = useUpdaterStore((s) => s.dismissedVersion);
  const downloadedBytes = useUpdaterStore((s) => s.downloadedBytes);
  const totalBytes = useUpdaterStore((s) => s.totalBytes);

  const { t } = useI18n();

  const showUpdateBadge =
    (updateStatus === "available" &&
      Boolean(availableVersion) &&
      dismissedVersion !== availableVersion &&
      skippedUpdateVersion !== availableVersion) ||
    updateStatus === "downloading" ||
    updateStatus === "installing";

  const downloadPercent = computeDownloadPercent(downloadedBytes, totalBytes);
  const downloadProgressLabel =
    downloadPercent !== null ? `${downloadPercent}%` : formatBytes(downloadedBytes);

  const handleToggleLineEnding = () => {
    setLineEnding(lineEnding === "lf" ? "crlf" : "lf");
  };

  return (
    <footer
      className="flex h-6 shrink-0 select-none items-center justify-between border-t px-3 text-[11px]"
      style={{
        backgroundColor: "var(--taut-bg-subtle)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text-muted)",
      }}
    >
      <div className="flex items-center gap-3">
        <span>{t("status.words", { count: wordCount })}</span>
        <span>{t("status.lines", { count: lineCount })}</span>
        {saveStatus === "saving" && <span className="opacity-75">{t("status.saving")}</span>}
        {saveStatus === "saved" && <span className="opacity-75">{t("status.saved")}</span>}
        {saveStatus === "error" && (
          <span title={saveError ?? undefined} className="text-red-600">
            {t("status.saveError")}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {showUpdateBadge && availableVersion && (
          <button
            type="button"
            title={t("status.updateAvailableTitle", { version: availableVersion })}
            onClick={() => openSettings("general")}
            style={{
              color: "var(--taut-accent)",
              backgroundColor: "var(--taut-bg-hover)",
            }}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-opacity hover:opacity-85"
          >
            <ArrowUpCircle className="h-3 w-3 shrink-0" />
            <span>
              {updateStatus === "downloading"
                ? t("status.updateDownloading", { progress: downloadProgressLabel })
                : t("status.updateAvailable", { version: availableVersion })}
            </span>
          </button>
        )}

        {hasBom && <span className="opacity-70">{t("status.bomIndicator")}</span>}

        <button
          type="button"
          title={t("status.toggleLineEnding")}
          onClick={handleToggleLineEnding}
          className="rounded px-1.5 py-0.5 uppercase transition-colors taut-hover"
        >
          {lineEnding}
        </button>

        <button
          type="button"
          onClick={toggleMode}
          className="rounded px-1.5 py-0.5 transition-colors taut-hover"
        >
          {mode === "wysiwyg" ? t("status.modeWysiwyg") : t("status.modeSource")}
        </button>
      </div>
    </footer>
  );
}
