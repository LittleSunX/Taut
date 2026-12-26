import {
  AlertCircle,
  ArrowRight,
  ArrowUpCircle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  X,
} from "lucide-react";
import { useEffect } from "react";
import { useI18n } from "@/i18n/useI18n";
import {
  checkForAppUpdates,
  downloadAndInstallUpdate,
  openReleasesPage,
  remindLaterUpdate,
  skipCurrentAvailableUpdate,
} from "@/services/updater-actions";
import { computeDownloadPercent, formatBytes, useUpdaterStore } from "@/stores/updaterStore";

/**
 * Focused, native-desktop-style Software Update dialog (inspired by Typora / Sparkle)
 * so checking for updates never drags the user into the Preferences window or requires scrolling.
 */
export function UpdateModal() {
  const modalOpen = useUpdaterStore((s) => s.modalOpen);
  const closeModal = useUpdaterStore((s) => s.closeModal);
  const currentVersion = useUpdaterStore((s) => s.currentVersion);
  const status = useUpdaterStore((s) => s.status);
  const availableVersion = useUpdaterStore((s) => s.availableVersion);
  const releaseNotes = useUpdaterStore((s) => s.releaseNotes);
  const downloadedBytes = useUpdaterStore((s) => s.downloadedBytes);
  const totalBytes = useUpdaterStore((s) => s.totalBytes);
  const downloadedReady = useUpdaterStore((s) => s.downloadedReady);
  const errorMessage = useUpdaterStore((s) => s.errorMessage);

  const { t } = useI18n();

  const canClose = status !== "installing";

  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (canClose) {
          closeModal();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [canClose, closeModal, modalOpen]);

  if (!modalOpen) {
    return null;
  }

  const downloadPercent = computeDownloadPercent(downloadedBytes, totalBytes);
  const downloadProgressText =
    downloadPercent !== null
      ? `${downloadPercent}% (${formatBytes(downloadedBytes)} / ${formatBytes(totalBytes ?? 0)})`
      : formatBytes(downloadedBytes);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("settings.updatesTitle")}
      onClick={() => {
        if (canClose) closeModal();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-[410px] max-w-[92vw] flex-col overflow-hidden rounded-xl border shadow-2xl"
        style={{
          backgroundColor: "var(--taut-bg)",
          borderColor: "var(--taut-border)",
          color: "var(--taut-text)",
        }}
      >
        {/* Header */}
        <div
          className="flex h-11 shrink-0 items-center justify-between border-b px-4"
          style={{ borderColor: "var(--taut-border)" }}
        >
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="h-4 w-4 opacity-75" />
            <span className="text-sm font-semibold">{t("settings.updatesTitle")}</span>
          </div>
          {canClose && (
            <button
              type="button"
              aria-label={t("settings.close")}
              onClick={closeModal}
              className="flex h-7 w-7 items-center justify-center rounded-md transition-colors taut-hover"
              style={{ color: "var(--taut-text-muted)" }}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-5 py-5">
          {status === "checking" && (
            <div className="flex flex-col items-center py-4 text-center">
              <div
                className="mb-3 flex h-11 w-11 items-center justify-center rounded-full"
                style={{ backgroundColor: "var(--taut-bg-subtle)" }}
              >
                <RefreshCw
                  className="h-5 w-5 animate-spin"
                  style={{ color: "var(--taut-accent)" }}
                />
              </div>
              <p className="text-sm font-medium">{t("settings.checkingUpdates")}</p>
              <p className="mt-1 text-xs" style={{ color: "var(--taut-text-muted)" }}>
                {t("updater.checkingDesc")}
              </p>
              <p className="mt-2 text-[11px]" style={{ color: "var(--taut-text-muted)" }}>
                {t("settings.currentVersion", { version: currentVersion })}
              </p>
            </div>
          )}

          {status === "up-to-date" && (
            <div className="flex flex-col items-center py-3 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/12 text-emerald-500">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold">{t("settings.updateUpToDate")}</p>
              <p className="mt-1 text-xs" style={{ color: "var(--taut-text-muted)" }}>
                {t("app.name")} v{currentVersion}
              </p>
            </div>
          )}

          {(status === "available" || status === "downloading" || status === "installing") &&
            availableVersion && (
              <div className="space-y-3.5">
                <div className="flex items-start gap-3">
                  <svg
                    width="40"
                    height="40"
                    viewBox="0 0 128 128"
                    aria-hidden="true"
                    className="shrink-0 rounded-xl shadow-sm"
                  >
                    <rect width="128" height="128" rx="28" fill="#181c22" />
                    <rect x="28" y="34" width="72" height="14" rx="5" fill="#e8eef5" />
                    <rect x="57" y="42" width="14" height="54" rx="5" fill="#e8eef5" />
                    <circle cx="93" cy="90" r="7.5" fill="#24c8db" />
                  </svg>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-sm font-semibold">
                      {t("settings.updateAvailableTitle", { version: availableVersion })}
                    </h3>
                    <div
                      className="inline-flex items-center gap-1.5 text-xs"
                      style={{ color: "var(--taut-text-muted)" }}
                    >
                      <span>v{currentVersion}</span>
                      <ArrowRight className="h-3 w-3 opacity-60" />
                      <span className="font-medium" style={{ color: "var(--taut-accent)" }}>
                        v{availableVersion}
                      </span>
                    </div>
                  </div>
                </div>

                {releaseNotes && (
                  <div className="space-y-1">
                    <div
                      className="text-[11px] font-medium"
                      style={{ color: "var(--taut-text-muted)" }}
                    >
                      {t("updater.releaseNotes")}
                    </div>
                    <div
                      className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border px-3 py-2.5 text-xs leading-relaxed"
                      style={{
                        borderColor: "var(--taut-border)",
                        backgroundColor: "var(--taut-bg-subtle)",
                        color: "var(--taut-text)",
                      }}
                    >
                      {releaseNotes}
                    </div>
                  </div>
                )}

                {status === "downloading" && (
                  <div className="space-y-1.5 pt-1">
                    <div
                      className="flex items-center justify-between text-xs"
                      style={{ color: "var(--taut-text-muted)" }}
                    >
                      <span>
                        {t("settings.updateDownloading", { progress: downloadProgressText })}
                      </span>
                    </div>
                    <div
                      className="h-2 w-full overflow-hidden rounded-full"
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

                {status === "installing" && (
                  <div
                    className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs"
                    style={{
                      borderColor: "var(--taut-border)",
                      backgroundColor: "var(--taut-bg-subtle)",
                      color: "var(--taut-text-muted)",
                    }}
                  >
                    <RefreshCw
                      className="h-3.5 w-3.5 shrink-0 animate-spin"
                      style={{ color: "var(--taut-accent)" }}
                    />
                    <span>{t("settings.updateInstalling")}</span>
                  </div>
                )}
              </div>
            )}

          {status === "error" && (
            <div className="flex flex-col items-center py-2 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-500/10 text-red-500">
                <AlertCircle className="h-6 w-6" />
              </div>
              <p className="break-words text-xs leading-relaxed">
                {t("settings.updateFailed", { error: errorMessage ?? "" })}
              </p>
              <button
                type="button"
                onClick={() => void openReleasesPage()}
                style={{ color: "var(--taut-accent)" }}
                className="mt-3 inline-flex items-center gap-1 text-xs font-medium hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                <span>{t("settings.openReleases")}</span>
              </button>
            </div>
          )}

          {status === "idle" && (
            <div className="flex flex-col items-center py-3 text-center">
              <p className="text-sm font-medium">
                {t("app.name")} v{currentVersion}
              </p>
              <p className="mt-1 text-xs" style={{ color: "var(--taut-text-muted)" }}>
                {t("settings.autoCheckUpdatesDesc")}
              </p>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div
          className="flex items-center justify-between gap-2 border-t px-4 py-3"
          style={{
            borderColor: "var(--taut-border)",
            backgroundColor: "var(--taut-bg-subtle)",
          }}
        >
          {status === "available" && availableVersion ? (
            <>
              <button
                type="button"
                onClick={() => void skipCurrentAvailableUpdate()}
                style={{ color: "var(--taut-text-muted)" }}
                className="rounded-md px-2 py-1.5 text-xs font-medium transition-colors taut-hover"
              >
                {t("settings.updateSkipVersion")}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={remindLaterUpdate}
                  style={{
                    borderColor: "var(--taut-border)",
                    backgroundColor: "var(--taut-bg)",
                    color: "var(--taut-text)",
                  }}
                  className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors taut-hover"
                >
                  {t("updater.remindLater")}
                </button>
                <button
                  type="button"
                  onClick={() => void downloadAndInstallUpdate(t)}
                  style={{ backgroundColor: "var(--taut-accent)" }}
                  className="rounded-md px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                >
                  {downloadedReady
                    ? t("settings.updateInstallRestart")
                    : t("settings.updateDownloadInstall")}
                </button>
              </div>
            </>
          ) : status === "downloading" ? (
            <div className="flex w-full justify-end">
              <button
                type="button"
                onClick={closeModal}
                style={{
                  borderColor: "var(--taut-border)",
                  backgroundColor: "var(--taut-bg)",
                  color: "var(--taut-text)",
                }}
                className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors taut-hover"
              >
                {t("updater.hideInBackground")}
              </button>
            </div>
          ) : status === "installing" ? (
            <div className="flex w-full justify-end">
              <span className="text-xs" style={{ color: "var(--taut-text-muted)" }}>
                {t("settings.updateInstalling")}
              </span>
            </div>
          ) : status === "up-to-date" ? (
            <>
              <button
                type="button"
                onClick={() => void checkForAppUpdates({ silent: false, t })}
                style={{ color: "var(--taut-text-muted)" }}
                className="rounded-md px-2 py-1.5 text-xs font-medium transition-colors taut-hover"
              >
                {t("updater.checkAgain")}
              </button>
              <button
                type="button"
                onClick={closeModal}
                style={{ backgroundColor: "var(--taut-accent)" }}
                className="rounded-md px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
              >
                {t("updater.done")}
              </button>
            </>
          ) : status === "error" ? (
            <>
              <button
                type="button"
                onClick={() => void checkForAppUpdates({ silent: false, t })}
                style={{
                  borderColor: "var(--taut-border)",
                  backgroundColor: "var(--taut-bg)",
                  color: "var(--taut-text)",
                }}
                className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors taut-hover"
              >
                {t("updater.retry")}
              </button>
              <button
                type="button"
                onClick={closeModal}
                style={{ backgroundColor: "var(--taut-accent)" }}
                className="rounded-md px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
              >
                {t("settings.close")}
              </button>
            </>
          ) : status === "checking" ? (
            <div className="flex w-full justify-end">
              <button
                type="button"
                onClick={closeModal}
                style={{
                  borderColor: "var(--taut-border)",
                  backgroundColor: "var(--taut-bg)",
                  color: "var(--taut-text)",
                }}
                className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors taut-hover"
              >
                {t("settings.close")}
              </button>
            </div>
          ) : (
            <div className="flex w-full justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                style={{
                  borderColor: "var(--taut-border)",
                  backgroundColor: "var(--taut-bg)",
                  color: "var(--taut-text)",
                }}
                className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors taut-hover"
              >
                {t("settings.close")}
              </button>
              <button
                type="button"
                onClick={() => void checkForAppUpdates({ silent: false, t })}
                style={{ backgroundColor: "var(--taut-accent)" }}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
              >
                {t("settings.checkUpdatesBtn")}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
