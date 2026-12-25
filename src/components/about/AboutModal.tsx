import { ArrowUpCircle, ExternalLink, X } from "lucide-react";
import { useEffect } from "react";
import { useI18n } from "@/i18n/useI18n";
import {
  checkForAppUpdates,
  openExternalLink,
  openReleasesPage,
  REPO_URL,
} from "@/services/updater-actions";
import { useSettingsStore } from "@/stores/settingsStore";
import { useUpdaterStore } from "@/stores/updaterStore";

export function AboutModal() {
  const aboutOpen = useSettingsStore((s) => s.aboutOpen);
  const closeAbout = useSettingsStore((s) => s.closeAbout);
  const openSettings = useSettingsStore((s) => s.openSettings);
  const currentVersion = useUpdaterStore((s) => s.currentVersion);
  const { t } = useI18n();

  useEffect(() => {
    if (!aboutOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeAbout();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [aboutOpen, closeAbout]);

  if (!aboutOpen) {
    return null;
  }

  const handleCheckUpdates = () => {
    closeAbout();
    openSettings("general");
    void checkForAppUpdates({ silent: false, t });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("about.title")}
      onClick={closeAbout}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-[380px] max-w-[92vw] flex-col items-center rounded-xl border px-6 py-6 text-center shadow-2xl"
        style={{
          backgroundColor: "var(--taut-bg)",
          borderColor: "var(--taut-border)",
          color: "var(--taut-text)",
        }}
      >
        <button
          type="button"
          aria-label={t("settings.close")}
          onClick={closeAbout}
          className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-md transition-colors taut-hover"
          style={{ color: "var(--taut-text-muted)" }}
        >
          <X className="h-4 w-4" />
        </button>

        {/* Taut emblem */}
        <svg
          width="56"
          height="56"
          viewBox="0 0 128 128"
          aria-hidden="true"
          className="mb-3 rounded-2xl shadow-md"
        >
          <rect width="128" height="128" rx="28" fill="#181c22" />
          <rect x="28" y="34" width="72" height="14" rx="5" fill="#e8eef5" />
          <rect x="57" y="42" width="14" height="54" rx="5" fill="#e8eef5" />
          <circle cx="93" cy="90" r="7.5" fill="#24c8db" />
        </svg>

        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold tracking-tight">{t("app.name")}</h2>
          <span
            className="rounded-full border px-2 py-0.5 text-[11px] font-medium"
            style={{
              borderColor: "var(--taut-border)",
              backgroundColor: "var(--taut-bg-subtle)",
              color: "var(--taut-text-muted)",
            }}
          >
            v{currentVersion}
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
          {t("about.tagline")}
        </p>

        <p className="mt-2 text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
          Tauri 2.0 · Rust · React 19 · Milkdown · CodeMirror 6
        </p>

        <div className="mt-5 flex w-full flex-col gap-2">
          <button
            type="button"
            onClick={handleCheckUpdates}
            style={{ backgroundColor: "var(--taut-accent)" }}
            className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium text-white transition-opacity hover:opacity-90"
          >
            <ArrowUpCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{t("menu.checkUpdates")}</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void openExternalLink(REPO_URL)}
              style={{
                borderColor: "var(--taut-border)",
                backgroundColor: "var(--taut-bg-subtle)",
                color: "var(--taut-text)",
              }}
              className="flex h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors taut-hover"
            >
              <ExternalLink className="h-3 w-3 shrink-0 opacity-75" />
              <span>{t("about.githubRepo")}</span>
            </button>

            <button
              type="button"
              onClick={() => void openReleasesPage()}
              style={{
                borderColor: "var(--taut-border)",
                backgroundColor: "var(--taut-bg-subtle)",
                color: "var(--taut-text)",
              }}
              className="flex h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors taut-hover"
            >
              <ExternalLink className="h-3 w-3 shrink-0 opacity-75" />
              <span>{t("about.releases")}</span>
            </button>
          </div>
        </div>

        <p className="mt-4 text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
          {t("about.license")}
        </p>
      </div>
    </div>
  );
}
