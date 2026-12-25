import {
  ArrowUpCircle,
  Check,
  Download,
  ExternalLink,
  FolderOpen,
  History,
  Image,
  Keyboard,
  Languages,
  Layers,
  Palette,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { LocaleSetting, TranslationKey } from "@/i18n";
import { useI18n } from "@/i18n/useI18n";
import {
  detectPandoc,
  isTauriRuntime,
  listUserThemes,
  openThemesDir,
  scanUnusedImages,
  trashUnusedImages,
  type ImageSaveStrategy,
  type PandocInfo,
  type UnusedImagesReport,
  type UserThemeMeta,
} from "@/services/tauri-api";
import { BUILTIN_THEMES, type BuiltinThemeId } from "@/services/theme-manager";
import {
  checkForAppUpdates,
  clearSkippedUpdateVersion,
  downloadAndInstallUpdate,
  openReleasesPage,
  skipCurrentAvailableUpdate,
} from "@/services/updater-actions";
import { useEditorStore } from "@/stores/editorStore";
import { ALLOWED_AUTOSAVE_DELAYS, useSettingsStore } from "@/stores/settingsStore";
import { computeDownloadPercent, formatBytes, useUpdaterStore } from "@/stores/updaterStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";

const LANGUAGE_OPTIONS: {
  value: LocaleSetting;
  labelKey: "language.system" | "language.zhCN" | "language.en";
}[] = [
  { value: "system", labelKey: "language.system" },
  { value: "zh-CN", labelKey: "language.zhCN" },
  { value: "en", labelKey: "language.en" },
];

const BUILTIN_THEME_LABELS: Record<
  BuiltinThemeId,
  "theme.tautLight" | "theme.tautDark" | "theme.newsprint"
> = {
  "taut-light": "theme.tautLight",
  "taut-dark": "theme.tautDark",
  newsprint: "theme.newsprint",
};

const SHORTCUT_GROUPS: readonly {
  titleKey: TranslationKey;
  items: readonly { labelKey: TranslationKey; keys: string }[];
}[] = [
  {
    titleKey: "shortcuts.groupFile",
    items: [
      { labelKey: "menu.newDocument", keys: "{mod}+N" },
      { labelKey: "menu.newWindow", keys: "{mod}+Shift+N" },
      { labelKey: "menu.open", keys: "{mod}+O" },
      { labelKey: "menu.openFolder", keys: "{mod}+Shift+O" },
      { labelKey: "menu.quickOpen", keys: "{mod}+E" },
      { labelKey: "tabs.closeTab", keys: "{mod}+W" },
      { labelKey: "tabs.reopenClosedTab", keys: "{mod}+Shift+T" },
      { labelKey: "tabs.nextTab", keys: "{mod}+Tab" },
      { labelKey: "menu.save", keys: "{mod}+S" },
      { labelKey: "menu.saveAs", keys: "{mod}+Shift+S" },
      { labelKey: "menu.exportPdf", keys: "{mod}+P" },
      { labelKey: "menu.preferences", keys: "{mod}+," },
    ],
  },
  {
    titleKey: "shortcuts.groupEdit",
    items: [
      { labelKey: "menu.undo", keys: "{mod}+Z" },
      { labelKey: "menu.redo", keys: "{mod}+Shift+Z" },
      { labelKey: "menu.copyAsMarkdown", keys: "{mod}+Shift+C" },
      { labelKey: "menu.moveBlockUp", keys: "Alt+↑" },
      { labelKey: "menu.moveBlockDown", keys: "Alt+↓" },
      { labelKey: "menu.find", keys: "{mod}+F" },
      { labelKey: "menu.replace", keys: "{mod}+H" },
      { labelKey: "menu.searchWorkspace", keys: "{mod}+Shift+F" },
    ],
  },
  {
    titleKey: "shortcuts.groupParagraph",
    items: [
      { labelKey: "menu.heading1", keys: "{mod}+1" },
      { labelKey: "menu.heading2", keys: "{mod}+2" },
      { labelKey: "menu.heading3", keys: "{mod}+3" },
      { labelKey: "menu.paragraph", keys: "{mod}+0" },
      { labelKey: "menu.upgradeHeading", keys: "{mod}+=" },
      { labelKey: "menu.downgradeHeading", keys: "{mod}+-" },
      { labelKey: "menu.insertTable", keys: "{mod}+T" },
      { labelKey: "menu.codeBlock", keys: "{mod}+Shift+K" },
      { labelKey: "menu.mathBlock", keys: "{mod}+Shift+M" },
      { labelKey: "menu.blockquote", keys: "{mod}+Shift+Q" },
      { labelKey: "menu.orderedList", keys: "{mod}+Shift+[" },
      { labelKey: "menu.bulletList", keys: "{mod}+Shift+]" },
      { labelKey: "menu.taskList", keys: "{mod}+Shift+X" },
    ],
  },
  {
    titleKey: "shortcuts.groupFormat",
    items: [
      { labelKey: "menu.bold", keys: "{mod}+B" },
      { labelKey: "menu.italic", keys: "{mod}+I" },
      { labelKey: "menu.strikethrough", keys: "Alt+Shift+5" },
      { labelKey: "menu.inlineCode", keys: "{mod}+Shift+`" },
      { labelKey: "menu.link", keys: "{mod}+K" },
      { labelKey: "menu.image", keys: "{mod}+Shift+I" },
      { labelKey: "menu.clearFormat", keys: "{mod}+\\" },
    ],
  },
  {
    titleKey: "shortcuts.groupView",
    items: [
      { labelKey: "menu.sourceMode", keys: "{mod}+/" },
      { labelKey: "menu.showSidebar", keys: "{mod}+Shift+L" },
    ],
  },
];

export function SettingsModal() {
  const settingsOpen = useSettingsStore((s) => s.settingsOpen);
  const closeSettings = useSettingsStore((s) => s.closeSettings);
  const activeTab = useSettingsStore((s) => s.settingsTab);
  const setActiveTab = useSettingsStore((s) => s.setSettingsTab);
  const autoSaveEnabled = useSettingsStore((s) => s.autoSaveEnabled);
  const autoSaveDelayMs = useSettingsStore((s) => s.autoSaveDelayMs);
  const themeId = useSettingsStore((s) => s.themeId);
  const imageSaveStrategy = useSettingsStore((s) => s.imageSaveStrategy);
  const editorFontSize = useSettingsStore((s) => s.editorFontSize);
  const editorMaxWidth = useSettingsStore((s) => s.editorMaxWidth);
  const pandocPath = useSettingsStore((s) => s.pandocPath);
  const autoCheckUpdates = useSettingsStore((s) => s.autoCheckUpdates);
  const restoreLastSession = useSettingsStore((s) => s.restoreLastSession);
  const openFilesInNewTab = useSettingsStore((s) => s.openFilesInNewTab);
  const skippedUpdateVersion = useSettingsStore((s) => s.skippedUpdateVersion);
  const setAutoSaveEnabled = useSettingsStore((s) => s.setAutoSaveEnabled);
  const setAutoSaveDelayMs = useSettingsStore((s) => s.setAutoSaveDelayMs);
  const setThemeId = useSettingsStore((s) => s.setThemeId);
  const setImageSaveStrategy = useSettingsStore((s) => s.setImageSaveStrategy);
  const setEditorFontSize = useSettingsStore((s) => s.setEditorFontSize);
  const setEditorMaxWidth = useSettingsStore((s) => s.setEditorMaxWidth);
  const setPandocPath = useSettingsStore((s) => s.setPandocPath);
  const setAutoCheckUpdates = useSettingsStore((s) => s.setAutoCheckUpdates);
  const setRestoreLastSession = useSettingsStore((s) => s.setRestoreLastSession);
  const setOpenFilesInNewTab = useSettingsStore((s) => s.setOpenFilesInNewTab);
  const platform = useEditorStore((s) => s.platform);
  const activeFilePath = useEditorStore((s) => s.filePath);
  const workspaceRoot = useWorkspaceStore((s) => s.rootPath);
  const { t, localeSetting, setLocaleSetting } = useI18n();

  const currentVersion = useUpdaterStore((s) => s.currentVersion);
  const updateStatus = useUpdaterStore((s) => s.status);
  const availableVersion = useUpdaterStore((s) => s.availableVersion);
  const releaseNotes = useUpdaterStore((s) => s.releaseNotes);
  const downloadedBytes = useUpdaterStore((s) => s.downloadedBytes);
  const totalBytes = useUpdaterStore((s) => s.totalBytes);
  const downloadedReady = useUpdaterStore((s) => s.downloadedReady);
  const updateError = useUpdaterStore((s) => s.errorMessage);

  const [userThemes, setUserThemes] = useState<UserThemeMeta[]>([]);
  const [pandocDraft, setPandocDraft] = useState(pandocPath);
  const [pandocInfo, setPandocInfo] = useState<PandocInfo | null>(null);
  const [checkingPandoc, setCheckingPandoc] = useState(false);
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
      setSelectedUnusedPaths(new Set(report.unused.map((u) => u.path)));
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
      setSelectedUnusedPaths(new Set(nextReport.unused.map((u) => u.path)));
    } catch (err) {
      setImageScanError(err instanceof Error ? err.message : String(err));
    } finally {
      setTrashingImages(false);
    }
  };

  const modKey = platform === "macos" ? "⌘" : "Ctrl";
  const downloadPercent = computeDownloadPercent(downloadedBytes, totalBytes);
  const downloadProgressText =
    downloadPercent !== null
      ? `${downloadPercent}% (${formatBytes(downloadedBytes)} / ${formatBytes(totalBytes ?? 0)})`
      : formatBytes(downloadedBytes);
  const isUpdateBusy =
    updateStatus === "checking" || updateStatus === "downloading" || updateStatus === "installing";

  const loadCustomThemes = () => {
    void listUserThemes()
      .then(setUserThemes)
      .catch(() => setUserThemes([]));
  };

  const runPandocCheck = (pathOverride?: string) => {
    setCheckingPandoc(true);
    void detectPandoc(pathOverride ?? pandocDraft)
      .then(setPandocInfo)
      .finally(() => setCheckingPandoc(false));
  };

  useEffect(() => {
    if (!settingsOpen) return;
    setPandocDraft(pandocPath);
    loadCustomThemes();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeSettings();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeSettings, pandocPath, settingsOpen]);

  useEffect(() => {
    if (settingsOpen && activeTab === "export" && !pandocInfo) {
      runPandocCheck(pandocPath);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, settingsOpen]);

  if (!settingsOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("settings.title")}
      onClick={closeSettings}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[480px] w-[650px] max-w-[94vw] flex-col overflow-hidden rounded-xl border shadow-2xl"
        style={{
          backgroundColor: "var(--taut-bg)",
          borderColor: "var(--taut-border)",
          color: "var(--taut-text)",
        }}
      >
        <div
          className="flex h-11 shrink-0 items-center justify-between border-b px-4"
          style={{ borderColor: "var(--taut-border)" }}
        >
          <span className="text-sm font-semibold">{t("settings.title")}</span>
          <button
            type="button"
            aria-label={t("settings.close")}
            onClick={closeSettings}
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-80"
            style={{ color: "var(--taut-text-muted)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <nav
            className="w-40 shrink-0 space-y-1 border-r p-2.5"
            style={{
              backgroundColor: "var(--taut-bg-subtle)",
              borderColor: "var(--taut-border)",
            }}
          >
            {(
              [
                { id: "general", icon: SlidersHorizontal, label: t("settings.sectionGeneral") },
                { id: "appearance", icon: Palette, label: t("settings.sectionAppearance") },
                { id: "images", icon: Image, label: t("settings.sectionImages") },
                { id: "export", icon: Download, label: t("settings.sectionExport") },
                { id: "shortcuts", icon: Keyboard, label: t("settings.sectionShortcuts") },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  style={{
                    backgroundColor: isActive ? "var(--taut-bg-hover)" : "transparent",
                    color: isActive ? "var(--taut-text)" : "var(--taut-text-muted)",
                  }}
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors"
                >
                  <Icon className="h-3.5 w-3.5 opacity-80" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <section className="flex-1 space-y-5 overflow-y-auto p-5">
            {activeTab === "general" && (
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
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--taut-text-muted)" }}
                    >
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
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--taut-text-muted)" }}
                      >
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
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--taut-text-muted)" }}
                    >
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
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--taut-text-muted)" }}
                    >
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
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--taut-text-muted)" }}
                      >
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
                        <span>
                          {t("settings.updateSkippedHint", { version: skippedUpdateVersion })}
                        </span>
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
                            <div
                              className="text-[11px]"
                              style={{ color: "var(--taut-text-muted)" }}
                            >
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
            )}

            {activeTab === "appearance" && (
              <div className="space-y-5">
                <div className="space-y-2.5">
                  <div className="text-sm font-medium">{t("settings.themeBuiltinTitle")}</div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {BUILTIN_THEMES.map((item) => {
                      const active = themeId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void setThemeId(item.id)}
                          style={{
                            borderColor: active ? "var(--taut-accent)" : "var(--taut-border)",
                            backgroundColor: "var(--taut-bg-subtle)",
                          }}
                          className="flex flex-col overflow-hidden rounded-lg border-2 text-left transition-all"
                        >
                          <div
                            className="flex h-12 w-full flex-col justify-between p-2"
                            style={{ backgroundColor: item.previewBg }}
                          >
                            <div
                              className="h-2 w-10 rounded-sm"
                              style={{ backgroundColor: item.previewAccent }}
                            />
                            <div className="space-y-1">
                              <div
                                className="h-1.5 w-full rounded-sm opacity-75"
                                style={{ backgroundColor: item.previewText }}
                              />
                              <div
                                className="h-1.5 w-2/3 rounded-sm opacity-45"
                                style={{ backgroundColor: item.previewText }}
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between px-2.5 py-1.5 text-xs font-medium">
                            <span className="truncate">{t(BUILTIN_THEME_LABELS[item.id])}</span>
                            {active && (
                              <Check
                                className="h-3.5 w-3.5 shrink-0"
                                style={{ color: "var(--taut-accent)" }}
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="border-t" style={{ borderColor: "var(--taut-border)" }} />

                {/* Typography size & content width */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <label htmlFor="taut-font-size" className="text-xs font-medium">
                      {t("settings.fontSizeLabel")}
                    </label>
                    <div className="flex items-center gap-2.5">
                      <input
                        id="taut-font-size"
                        type="range"
                        min={13}
                        max={22}
                        step={1}
                        value={editorFontSize}
                        onChange={(e) => void setEditorFontSize(Number(e.target.value))}
                        className="w-32"
                      />
                      <span className="w-10 text-right font-mono text-xs opacity-75">
                        {editorFontSize}px
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <label htmlFor="taut-max-width" className="text-xs font-medium">
                      {t("settings.contentWidthLabel")}
                    </label>
                    <div className="flex items-center gap-2.5">
                      <input
                        id="taut-max-width"
                        type="range"
                        min={620}
                        max={1040}
                        step={20}
                        value={editorMaxWidth}
                        onChange={(e) => void setEditorMaxWidth(Number(e.target.value))}
                        className="w-32"
                      />
                      <span className="w-12 text-right font-mono text-xs opacity-75">
                        {editorMaxWidth}px
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t" style={{ borderColor: "var(--taut-border)" }} />

                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{t("settings.themeCustomTitle")}</div>
                      <p className="text-xs" style={{ color: "var(--taut-text-muted)" }}>
                        {t("settings.themeCustomDesc")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={loadCustomThemes}
                        title={t("tree.refresh")}
                        className="taut-hover flex h-7 w-7 shrink-0 items-center justify-center rounded-md border"
                        style={{ borderColor: "var(--taut-border)" }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openThemesDir()}
                        className="taut-hover flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs"
                        style={{ borderColor: "var(--taut-border)" }}
                      >
                        <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                        <span>{t("settings.openThemesFolder")}</span>
                      </button>
                    </div>
                  </div>

                  {userThemes.length === 0 ? (
                    <div
                      className="rounded-md border border-dashed p-3 text-center text-xs"
                      style={{
                        borderColor: "var(--taut-border)",
                        color: "var(--taut-text-muted)",
                      }}
                    >
                      {t("settings.noCustomThemes")}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {userThemes.map((ut) => {
                        const active = themeId === ut.id;
                        return (
                          <button
                            key={ut.id}
                            type="button"
                            onClick={() => void setThemeId(ut.id)}
                            style={{
                              borderColor: active ? "var(--taut-accent)" : "var(--taut-border)",
                              backgroundColor: active ? "var(--taut-bg-hover)" : "transparent",
                            }}
                            className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-xs"
                          >
                            <span className="font-medium">{ut.name}</span>
                            <span className="opacity-60">{ut.fileName}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "images" && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <label htmlFor="taut-image-strategy" className="text-sm font-medium">
                    {t("settings.imageStrategyLabel")}
                  </label>
                  <p
                    className="text-xs leading-relaxed"
                    style={{ color: "var(--taut-text-muted)" }}
                  >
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
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--taut-text-muted)" }}
                      >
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
                                setSelectedUnusedPaths(
                                  new Set(unusedReport.unused.map((u) => u.path)),
                                );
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
            )}

            {activeTab === "export" && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <label htmlFor="taut-pandoc-path" className="text-sm font-medium">
                    {t("settings.pandocPathLabel")}
                  </label>
                  <p
                    className="text-xs leading-relaxed"
                    style={{ color: "var(--taut-text-muted)" }}
                  >
                    {t("settings.pandocPathDesc")}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    id="taut-pandoc-path"
                    type="text"
                    value={pandocDraft}
                    onChange={(e) => setPandocDraft(e.target.value)}
                    onBlur={() => void setPandocPath(pandocDraft.trim())}
                    placeholder="pandoc"
                    style={{
                      backgroundColor: "var(--taut-bg)",
                      borderColor: "var(--taut-border)",
                      color: "var(--taut-text)",
                    }}
                    className="h-8 flex-1 rounded-md border px-2.5 font-mono text-xs outline-none"
                  />
                  <button
                    type="button"
                    disabled={checkingPandoc}
                    onClick={() => {
                      void setPandocPath(pandocDraft.trim());
                      runPandocCheck(pandocDraft.trim());
                    }}
                    style={{ borderColor: "var(--taut-border)" }}
                    className="h-8 rounded-md border px-3 text-xs font-medium"
                  >
                    {checkingPandoc ? t("settings.pandocChecking") : t("settings.pandocDetect")}
                  </button>
                </div>

                {pandocInfo && (
                  <div
                    style={{ color: "var(--taut-text)" }}
                    className={`rounded-md border p-3 text-xs ${
                      pandocInfo.available
                        ? "border-emerald-500/35 bg-emerald-500/10"
                        : "border-amber-500/35 bg-amber-500/10"
                    }`}
                  >
                    {pandocInfo.available ? (
                      <div>
                        {t("settings.pandocAvailable", {
                          version: pandocInfo.version ?? "pandoc",
                        })}
                      </div>
                    ) : (
                      <div>{pandocInfo.error ?? t("export.pandocMissing")}</div>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === "shortcuts" && (
              <div className="space-y-4">
                {SHORTCUT_GROUPS.map((group) => (
                  <div key={group.titleKey} className="space-y-1.5">
                    <div
                      className="text-xs font-semibold"
                      style={{ color: "var(--taut-text-muted)" }}
                    >
                      {t(group.titleKey)}
                    </div>
                    <div
                      className="divide-y rounded-md border"
                      style={{ borderColor: "var(--taut-border)" }}
                    >
                      {group.items.map((item) => (
                        <div
                          key={item.labelKey}
                          className="flex items-center justify-between px-3 py-1.5 text-xs"
                        >
                          <span>{t(item.labelKey)}</span>
                          <kbd
                            className="rounded border px-1.5 py-0.5 font-mono text-[11px]"
                            style={{
                              backgroundColor: "var(--taut-bg-subtle)",
                              borderColor: "var(--taut-border)",
                              color: "var(--taut-text-muted)",
                            }}
                          >
                            {item.keys.replace("{mod}", modKey)}
                          </kbd>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
