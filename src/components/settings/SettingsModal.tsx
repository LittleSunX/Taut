import { Languages, Save, SlidersHorizontal, X } from "lucide-react";
import { useEffect } from "react";
import type { LocaleSetting } from "@/i18n";
import { useI18n } from "@/i18n/useI18n";
import { ALLOWED_AUTOSAVE_DELAYS, useSettingsStore } from "@/stores/settingsStore";

const LANGUAGE_OPTIONS: {
  value: LocaleSetting;
  labelKey: "language.system" | "language.zhCN" | "language.en";
}[] = [
  { value: "system", labelKey: "language.system" },
  { value: "zh-CN", labelKey: "language.zhCN" },
  { value: "en", labelKey: "language.en" },
];

export function SettingsModal() {
  const settingsOpen = useSettingsStore((s) => s.settingsOpen);
  const closeSettings = useSettingsStore((s) => s.closeSettings);
  const autoSaveEnabled = useSettingsStore((s) => s.autoSaveEnabled);
  const autoSaveDelayMs = useSettingsStore((s) => s.autoSaveDelayMs);
  const setAutoSaveEnabled = useSettingsStore((s) => s.setAutoSaveEnabled);
  const setAutoSaveDelayMs = useSettingsStore((s) => s.setAutoSaveDelayMs);
  const { t, localeSetting, setLocaleSetting } = useI18n();

  useEffect(() => {
    if (!settingsOpen) return;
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[380px] w-[540px] max-w-[92vw] flex-col overflow-hidden rounded-xl border shadow-2xl"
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
            className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-black/5"
            style={{ color: "var(--taut-text-muted)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <nav
            className="w-40 shrink-0 border-r p-2.5"
            style={{
              backgroundColor: "var(--taut-bg-subtle)",
              borderColor: "var(--taut-border)",
            }}
          >
            <div className="flex items-center gap-2 rounded-md bg-black/5 px-2.5 py-1.5 text-xs font-medium">
              <SlidersHorizontal className="h-3.5 w-3.5 opacity-75" />
              <span>{t("settings.sectionGeneral")}</span>
            </div>
          </nav>

          <section className="flex-1 space-y-5 overflow-y-auto p-5">
            {/* Language setting */}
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
                className="h-8 shrink-0 rounded-md border px-2.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/30"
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

            {/* Auto-Save setting */}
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
                    autoSaveEnabled ? "bg-blue-600" : "bg-slate-300"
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
                    className="h-7 rounded-md border px-2 text-xs outline-none focus:ring-2 focus:ring-blue-500/30"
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
          </section>
        </div>
      </div>
    </div>
  );
}
