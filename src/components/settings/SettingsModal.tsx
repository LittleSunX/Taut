import {
  Check,
  FolderOpen,
  Image,
  Languages,
  Palette,
  RefreshCw,
  Save,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { LocaleSetting } from "@/i18n";
import { useI18n } from "@/i18n/useI18n";
import {
  listUserThemes,
  openThemesDir,
  type ImageSaveStrategy,
  type UserThemeMeta,
} from "@/services/tauri-api";
import { BUILTIN_THEMES, type BuiltinThemeId } from "@/services/theme-manager";
import { ALLOWED_AUTOSAVE_DELAYS, useSettingsStore } from "@/stores/settingsStore";

type SettingsTab = "general" | "appearance" | "images";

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

export function SettingsModal() {
  const settingsOpen = useSettingsStore((s) => s.settingsOpen);
  const closeSettings = useSettingsStore((s) => s.closeSettings);
  const autoSaveEnabled = useSettingsStore((s) => s.autoSaveEnabled);
  const autoSaveDelayMs = useSettingsStore((s) => s.autoSaveDelayMs);
  const themeId = useSettingsStore((s) => s.themeId);
  const imageSaveStrategy = useSettingsStore((s) => s.imageSaveStrategy);
  const setAutoSaveEnabled = useSettingsStore((s) => s.setAutoSaveEnabled);
  const setAutoSaveDelayMs = useSettingsStore((s) => s.setAutoSaveDelayMs);
  const setThemeId = useSettingsStore((s) => s.setThemeId);
  const setImageSaveStrategy = useSettingsStore((s) => s.setImageSaveStrategy);
  const { t, localeSetting, setLocaleSetting } = useI18n();

  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [userThemes, setUserThemes] = useState<UserThemeMeta[]>([]);

  const loadCustomThemes = () => {
    void listUserThemes()
      .then(setUserThemes)
      .catch(() => setUserThemes([]));
  };

  useEffect(() => {
    if (!settingsOpen) return;
    loadCustomThemes();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeSettings();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closeSettings, settingsOpen]);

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
        className="flex h-[430px] w-[600px] max-w-[94vw] flex-col overflow-hidden rounded-xl border shadow-2xl"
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
                            className="flex h-14 w-full flex-col justify-between p-2"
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

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium">{t("settings.themeCustomTitle")}</div>
                      <p className="text-xs" style={{ color: "var(--taut-text-muted)" }}>
                        {t("settings.themeCustomDesc")}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={loadCustomThemes}
                        title={t("tree.refresh")}
                        className="flex h-7 w-7 items-center justify-center rounded-md border"
                        style={{ borderColor: "var(--taut-border)" }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openThemesDir()}
                        className="flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs"
                        style={{ borderColor: "var(--taut-border)" }}
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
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
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
