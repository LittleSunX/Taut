import { Download, Image, Keyboard, Palette, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { listUserThemes, type UserThemeMeta } from "@/services/tauri-api";
import { useSettingsStore } from "@/stores/settingsStore";
import { AppearanceTab } from "./AppearanceTab";
import { ExportTab } from "./ExportTab";
import { GeneralTab } from "./GeneralTab";
import { ImagesTab } from "./ImagesTab";
import { ShortcutsTab } from "./ShortcutsTab";

export function SettingsModal() {
  const settingsOpen = useSettingsStore((s) => s.settingsOpen);
  const closeSettings = useSettingsStore((s) => s.closeSettings);
  const activeTab = useSettingsStore((s) => s.settingsTab);
  const setActiveTab = useSettingsStore((s) => s.setSettingsTab);
  const { t } = useI18n();

  const [userThemes, setUserThemes] = useState<UserThemeMeta[]>([]);

  const loadCustomThemes = useCallback(() => {
    void listUserThemes()
      .then(setUserThemes)
      .catch(() => setUserThemes([]));
  }, []);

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
  }, [closeSettings, loadCustomThemes, settingsOpen]);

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
            {activeTab === "general" && <GeneralTab />}
            {activeTab === "appearance" && (
              <AppearanceTab userThemes={userThemes} onRefreshThemes={loadCustomThemes} />
            )}
            {activeTab === "images" && <ImagesTab />}
            {activeTab === "export" && <ExportTab />}
            {activeTab === "shortcuts" && <ShortcutsTab />}
          </section>
        </div>
      </div>
    </div>
  );
}
