import {
  ArrowUpCircle,
  Check,
  ExternalLink,
  History,
  Languages,
  Layers,
  RefreshCw,
  Save,
} from "lucide-react";
import type { LocaleSetting } from "@/i18n";
import { useI18n } from "@/i18n/useI18n";
import {
  checkForAppUpdates,
  clearSkippedUpdateVersion,
  downloadAndInstallUpdate,
  openReleasesPage,
  skipCurrentAvailableUpdate,
} from "@/services/updater-actions";
import { ALLOWED_AUTOSAVE_DELAYS, useSettingsStore } from "@/stores/settingsStore";
import { computeDownloadPercent, formatBytes, useUpdaterStore } from "@/stores/updaterStore";

const LANGUAGE_OPTIONS: {
  value: LocaleSetting;
  labelKey: "language.system" | "language.zhCN" | "language.en";
}[] = [
  { value: "system", labelKey: "language.system" },
  { value: "zh-CN", labelKey: "language.zhCN" },
  { value: "en", labelKey: "language.en" },
];

export function GeneralTab() {
  const autoSaveEnabled = useSettingsStore((s) => s.autoSaveEnabled);
  const autoSaveDelayMs = useSettingsStore((s) => s.autoSaveDelayMs);
  const autoCheckUpdates = useSettingsStore((s) => s.autoCheckUpdates);
  const restoreLastSession = useSettingsStore((s) => s.restoreLastSession);
  const openFilesInNewTab = useSettingsStore((s) => s.openFilesInNewTab);
  const skippedUpdateVersion = useSettingsStore((s) => s.skippedUpdateVersion);
  const setAutoSaveEnabled = useSettingsStore((s) => s.setAutoSaveEnabled);
  const setAutoSaveDelayMs = useSettingsStore((s) => s.setAutoSaveDelayMs);
  const setAutoCheckUpdates = useSettingsStore((s) => s.setAutoCheckUpdates);
  const setRestoreLastSession = useSettingsStore((s) => s.setRestoreLastSession);
  const setOpenFilesInNewTab = useSettingsStore((s) => s.setOpenFilesInNewTab);

  const currentVersion = useUpdaterStore((s) => s.currentVersion);
  const updateStatus = useUpdaterStore((s) => s.status);
  const availableVersion = useUpdaterStore((s) => s.availableVersion);
  const releaseNotes = useUpdaterStore((s) => s.releaseNotes);
  const downloadedBytes = useUpdaterStore((s) => s.downloadedBytes);
  const totalBytes = useUpdaterStore((s) => s.totalBytes);
  const downloadedReady = useUpdaterStore((s) => s.downloadedReady);
  const updateError = useUpdaterStore((s) => s.errorMessage);

  const { t, localeSetting, setLocaleSetting } = useI18n();

  const downloadPercent = computeDownloadPercent(downloadedBytes, totalBytes);
  const downloadProgressText =
    downloadPercent !== null
      ? `${downloadPercent}% (${formatBytes(downloadedBytes)} / ${formatBytes(totalBytes ?? 0)})`
      : formatBytes(downloadedBytes);
  const isUpdateBusy =
    updateStatus === "checking" || updateStatus === "downloading" || updateStatus === "installing";

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <label
            htmlFor="taut-language-select"
            className="flex items-center gap-1.5 text-sm font-medium"
          >
            <Languages className="h-4 w-4 opacity-70" />
            <span>{t("settings.languageLabel")}</span>
          </label>
          <p className="text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
            {t("settings.languageDesc")}
          </p>
        </div>

        <select
          id="taut-language-select"
          value={localeSetting}
          onChange={(e) => void setLocaleSetting(e.target.value as LocaleSetting)}
          className="h-8 shrink-0 rounded-md border px-2.5 text-xs outline-none"
          style={{
            backgroundColor: "var(--taut-bg)",
            borderColor: "var(--taut-border)",
            color: "var(--taut-text)",
          }}
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {t(option.labelKey)}
            </option>
          ))}
        </select>
      </div>

      <div className="border-t" style={{ borderColor: "var(--taut-border)" }} />

      <div className="space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <label
              htmlFor="taut-autosave-toggle"
              className="flex items-center gap-1.5 text-sm font-medium"
            >
              <Save className="h-4 w-4 opacity-70" />
              <span>{t("settings.autoSaveLabel")}</span>
            </label>
            <p className="text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
              {t("settings.autoSaveDesc")}
            </p>
          </div>

          <button
            id="taut-autosave-toggle"
            type="button"
            role="switch"
            aria-checked={autoSaveEnabled}
            onClick={() => void setAutoSaveEnabled(!autoSaveEnabled)}
            className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              autoSaveEnabled ? "bg-blue-600" : "bg-slate-400/60"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                autoSaveEnabled ? "translate-x-4.5" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        {autoSaveEnabled && (
          <div className="flex items-center justify-between gap-4 pl-5">
            <label
              htmlFor="taut-autosave-delay"
              className="text-xs"
              style={{ color: "var(--taut-text-muted)" }}
            >
              {t("settings.autoSaveDelayLabel")}
            </label>
            <select
              id="taut-autosave-delay"
              value={autoSaveDelayMs}
              onChange={(e) => void setAutoSaveDelayMs(Number(e.target.value))}
              className="h-7 rounded-md border px-2 text-xs outline-none"
              style={{
                backgroundColor: "var(--taut-bg)",
                borderColor: "var(--taut-border)",
                color: "var(--taut-text)",
              }}
            >
              {ALLOWED_AUTOSAVE_DELAYS.map((ms) => (
                <option key={ms} value={ms}>
                  {t("settings.seconds", { count: ms / 1000 })}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="border-t" style={{ borderColor: "var(--taut-border)" }} />

      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <label
            htmlFor="taut-restore-session-toggle"
            className="flex items-center gap-1.5 text-sm font-medium"
          >
            <History className="h-4 w-4 opacity-70" />
            <span>{t("settings.restoreSessionLabel")}</span>
          </label>
          <p className="text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
            {t("settings.restoreSessionDesc")}
          </p>
        </div>

        <button
          id="taut-restore-session-toggle"
          type="button"
          role="switch"
          aria-checked={restoreLastSession}
          onClick={() => void setRestoreLastSession(!restoreLastSession)}
          className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            restoreLastSession ? "bg-blue-600" : "bg-slate-400/60"
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              restoreLastSession ? "translate-x-4.5" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <label
            htmlFor="taut-open-tabs-toggle"
            className="flex items-center gap-1.5 text-sm font-medium"
          >
            <Layers className="h-4 w-4 opacity-70" />
            <span>{t("settings.openInNewTabLabel")}</span>
          </label>
          <p className="text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
            {t("settings.openInNewTabDesc")}
          </p>
        </div>

        <button
          id="taut-open-tabs-toggle"
          type="button"
          role="switch"
          aria-checked={openFilesInNewTab}
          onClick={() => void setOpenFilesInNewTab(!openFilesInNewTab)}
          className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            openFilesInNewTab ? "bg-blue-600" : "bg-slate-400/60"
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              openFilesInNewTab ? "translate-x-4.5" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      <div className="border-t" style={{ borderColor: "var(--taut-border)" }} />

      <div className="space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-sm font-medium">
              <ArrowUpCircle className="h-4 w-4 opacity-70" />
              <span>{t("settings.updatesTitle")}</span>
            </div>
            <p className="text-xs" style={{ color: "var(--taut-text-muted)" }}>
              {t("settings.currentVersion", { version: currentVersion })}
            </p>
          </div>

          <button
            type="button"
            disabled={isUpdateBusy}
            onClick={() => void checkForAppUpdates({ silent: false, t })}
            style={{
              borderColor: "var(--taut-border)",
              backgroundColor: "var(--taut-bg-subtle)",
              color: "var(--taut-text)",
            }}
            className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors taut-hover disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${
                updateStatus === "checking" ? "animate-spin" : ""
              }`}
            />
            <span>
              {updateStatus === "checking"
                ? t("settings.checkingUpdates")
                : t("settings.checkUpdatesBtn")}
            </span>
          </button>
        </div>

        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <label htmlFor="taut-auto-updates-toggle" className="text-xs font-medium">
              {t("settings.autoCheckUpdatesLabel")}
            </label>
            <p className="text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
              {t("settings.autoCheckUpdatesDesc")}
            </p>
          </div>

          <button
            id="taut-auto-updates-toggle"
            type="button"
            role="switch"
            aria-checked={autoCheckUpdates}
            onClick={() => void setAutoCheckUpdates(!autoCheckUpdates)}
            className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              autoCheckUpdates ? "bg-blue-600" : "bg-slate-400/60"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                autoCheckUpdates ? "translate-x-4.5" : "translate-x-1"
              }`}
            />
          </button>
        </div>

        {skippedUpdateVersion &&
          updateStatus !== "available" &&
          updateStatus !== "downloading" &&
          updateStatus !== "installing" && (
            <div
              className="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-xs"
              style={{
                borderColor: "var(--taut-border)",
                backgroundColor: "var(--taut-bg-subtle)",
                color: "var(--taut-text-muted)",
              }}
            >
              <span>{t("settings.updateSkippedHint", { version: skippedUpdateVersion })}</span>
              <button
                type="button"
                onClick={() => void clearSkippedUpdateVersion()}
                style={{ color: "var(--taut-accent)" }}
                className="shrink-0 whitespace-nowrap font-medium hover:underline"
              >
                {t("settings.updateClearSkipped")}
              </button>
            </div>
          )}

        {updateStatus === "up-to-date" && (
          <div
            className="flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs"
            style={{
              borderColor: "var(--taut-border)",
              backgroundColor: "var(--taut-bg-subtle)",
              color: "var(--taut-text)",
            }}
          >
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span>{t("settings.updateUpToDate")}</span>
          </div>
        )}

        {(updateStatus === "available" ||
          updateStatus === "downloading" ||
          updateStatus === "installing") &&
          availableVersion && (
            <div
              className="space-y-2.5 rounded-lg border p-3"
              style={{
                borderColor: "var(--taut-accent)",
                backgroundColor: "var(--taut-bg-subtle)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  {t("settings.updateAvailableTitle", { version: availableVersion })}
                </span>
                {updateStatus === "available" && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void skipCurrentAvailableUpdate()}
                      style={{
                        borderColor: "var(--taut-border)",
                        color: "var(--taut-text-muted)",
                      }}
                      className="shrink-0 whitespace-nowrap rounded-md border px-2 py-1 text-xs font-medium transition-colors taut-hover"
                    >
                      {t("settings.updateSkipVersion")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadAndInstallUpdate(t)}
                      style={{ backgroundColor: "var(--taut-accent)" }}
                      className="shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-white transition-opacity hover:opacity-90"
                    >
                      {downloadedReady
                        ? t("settings.updateInstallRestart")
                        : t("settings.updateDownloadInstall")}
                    </button>
                  </div>
                )}
              </div>

              {releaseNotes && (
                <p
                  className="max-h-24 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed"
                  style={{ color: "var(--taut-text-muted)" }}
                >
                  {releaseNotes}
                </p>
              )}

              {updateStatus === "downloading" && (
                <div className="space-y-1.5">
                  <div className="text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
                    {t("settings.updateDownloading", { progress: downloadProgressText })}
                  </div>
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: "var(--taut-border)" }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${downloadPercent ?? 35}%`,
                        backgroundColor: "var(--taut-accent)",
                      }}
                    />
                  </div>
                </div>
              )}

              {updateStatus === "installing" && (
                <div className="text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
                  {t("settings.updateInstalling")}
                </div>
              )}
            </div>
          )}

        {updateStatus === "error" && updateError && (
          <div
            className="space-y-2 rounded-md border px-3 py-2 text-xs"
            style={{
              borderColor: "var(--taut-border)",
              backgroundColor: "var(--taut-bg-subtle)",
            }}
          >
            <p className="break-words text-red-500">
              {t("settings.updateFailed", { error: updateError })}
            </p>
            <button
              type="button"
              onClick={() => void openReleasesPage()}
              style={{ color: "var(--taut-accent)" }}
              className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
            >
              <ExternalLink className="h-3 w-3 shrink-0" />
              <span>{t("settings.openReleases")}</span>
            </button>
          </div>
        )}
      </div>
    </>
  );
}
