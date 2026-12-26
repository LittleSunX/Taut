import { ArrowUpCircle, History, Languages, Layers, RefreshCw, Save } from "lucide-react";
import type { LocaleSetting } from "@/i18n";
import { useI18n } from "@/i18n/useI18n";
import { clearSkippedUpdateVersion, openUpdateDialogAndCheck } from "@/services/updater-actions";
import { ALLOWED_AUTOSAVE_DELAYS, useSettingsStore } from "@/stores/settingsStore";
import { useUpdaterStore } from "@/stores/updaterStore";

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

  const { t, localeSetting, setLocaleSetting } = useI18n();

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
            onClick={() => openUpdateDialogAndCheck(t)}
            style={{
              borderColor: "var(--taut-border)",
              backgroundColor: "var(--taut-bg-subtle)",
              color: "var(--taut-text)",
            }}
            className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors taut-hover"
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

        {skippedUpdateVersion && (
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
      </div>
    </>
  );
}
