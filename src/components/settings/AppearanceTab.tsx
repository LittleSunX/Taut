import { Check, FolderOpen, RefreshCw } from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { openThemesDir, type UserThemeMeta } from "@/services/tauri-api";
import { BUILTIN_THEMES, type BuiltinThemeId } from "@/services/theme-manager";
import { useSettingsStore } from "@/stores/settingsStore";

const BUILTIN_THEME_LABELS: Record<
  BuiltinThemeId,
  "theme.tautLight" | "theme.tautDark" | "theme.newsprint"
> = {
  "taut-light": "theme.tautLight",
  "taut-dark": "theme.tautDark",
  newsprint: "theme.newsprint",
};

export interface AppearanceTabProps {
  userThemes: UserThemeMeta[];
  onRefreshThemes: () => void;
}

export function AppearanceTab({ userThemes, onRefreshThemes }: AppearanceTabProps) {
  const themeId = useSettingsStore((s) => s.themeId);
  const editorFontSize = useSettingsStore((s) => s.editorFontSize);
  const editorMaxWidth = useSettingsStore((s) => s.editorMaxWidth);
  const setThemeId = useSettingsStore((s) => s.setThemeId);
  const setEditorFontSize = useSettingsStore((s) => s.setEditorFontSize);
  const setEditorMaxWidth = useSettingsStore((s) => s.setEditorMaxWidth);
  const { t } = useI18n();

  return (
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
            <span className="w-10 text-right font-mono text-xs opacity-75">{editorFontSize}px</span>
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
            <span className="w-12 text-right font-mono text-xs opacity-75">{editorMaxWidth}px</span>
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
              onClick={onRefreshThemes}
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
  );
}
