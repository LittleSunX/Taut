import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import type { TranslationKey } from "@/i18n";
import { confirmCloseWindowWithDirtyTabs } from "@/services/document-actions";
import { isTauriRuntime } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useUpdaterStore } from "@/stores/updaterStore";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export const REPO_URL = "https://github.com/LittleSunX/Taut";
export const RELEASES_URL = "https://github.com/LittleSunX/Taut/releases";
export const ISSUES_URL = "https://github.com/LittleSunX/Taut/issues";
const UPDATE_CHECK_TIMEOUT_MS = 15_000;

export function getDocumentationUrl(locale: "zh-CN" | "en"): string {
  return locale === "zh-CN"
    ? "https://github.com/LittleSunX/Taut/blob/main/README.zh-CN.md"
    : "https://github.com/LittleSunX/Taut#readme";
}

export function shouldNotifyUpdate(
  version: string,
  skippedVersion: string | null,
  silent: boolean,
): boolean {
  if (!silent) return true;
  return !skippedVersion || version !== skippedVersion;
}

let activeUpdate: Update | null = null;

async function disposeActiveUpdate(): Promise<void> {
  if (!activeUpdate) return;
  const prev = activeUpdate;
  activeUpdate = null;
  await prev.close().catch(() => undefined);
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err.trim().length > 0) return err;
  return "Unknown error";
}

export async function initAppVersion(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const version = await getVersion();
    if (version) {
      useUpdaterStore.getState().setCurrentVersion(version);
    }
  } catch {
    // Keep fallback version from store.
  }
}

export async function openExternalLink(url: string): Promise<void> {
  if (isTauriRuntime()) {
    await openUrl(url).catch(() => undefined);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function openReleasesPage(): Promise<void> {
  await openExternalLink(RELEASES_URL);
}

export async function checkForAppUpdates(options?: {
  silent?: boolean;
  t?: TranslateFn;
}): Promise<boolean> {
  const silent = options?.silent ?? false;
  const store = useUpdaterStore.getState();

  if (
    store.status === "checking" ||
    store.status === "downloading" ||
    store.status === "installing"
  ) {
    return false;
  }

  if (!isTauriRuntime()) {
    if (!silent) {
      store.setError(
        options?.t
          ? options.t("settings.updateDesktopOnly")
          : "Automatic updates are only available in the Taut desktop app.",
      );
    }
    return false;
  }

  if (!silent) {
    store.setChecking();
  }

  try {
    const update = await check({ timeout: UPDATE_CHECK_TIMEOUT_MS });
    if (update) {
      const skippedVersion = useSettingsStore.getState().skippedUpdateVersion;
      if (!shouldNotifyUpdate(update.version, skippedVersion, silent)) {
        await update.close().catch(() => undefined);
        return false;
      }

      await disposeActiveUpdate();
      activeUpdate = update;
      useUpdaterStore.getState().setAvailable({
        version: update.version,
        notes: update.body ?? null,
        date: update.date ?? null,
        clearDismissed: !silent,
      });
      return true;
    }

    await disposeActiveUpdate();
    if (!silent) {
      useUpdaterStore.getState().setUpToDate();
    }
    return false;
  } catch (err) {
    if (!silent) {
      useUpdaterStore.getState().setError(formatErrorMessage(err));
    }
    return false;
  }
}

export function openUpdateDialogAndCheck(t?: TranslateFn): void {
  const store = useUpdaterStore.getState();
  store.openModal();

  if (store.status === "idle" || store.status === "up-to-date" || store.status === "error") {
    void checkForAppUpdates({ silent: false, t });
  }
}

export function remindLaterUpdate(): void {
  const { availableVersion, dismissVersion, closeModal } = useUpdaterStore.getState();
  if (availableVersion) {
    dismissVersion(availableVersion);
  }
  closeModal();
}

export async function skipCurrentAvailableUpdate(): Promise<void> {
  const { availableVersion } = useUpdaterStore.getState();
  if (!availableVersion) return;

  await useSettingsStore.getState().setSkippedUpdateVersion(availableVersion);
  useUpdaterStore.getState().dismissVersion(availableVersion);
  await disposeActiveUpdate();
  useUpdaterStore.getState().setIdle();
  useUpdaterStore.getState().closeModal();
}

export async function clearSkippedUpdateVersion(): Promise<void> {
  await useSettingsStore.getState().setSkippedUpdateVersion(null);
}

export async function downloadAndInstallUpdate(t: TranslateFn): Promise<boolean> {
  const store = useUpdaterStore.getState();
  if (store.status === "downloading" || store.status === "installing") {
    return false;
  }

  if (!isTauriRuntime()) {
    store.setError(t("settings.updateDesktopOnly"));
    return false;
  }

  if (!activeUpdate) {
    const found = await checkForAppUpdates({ silent: false, t });
    if (!found || !activeUpdate) {
      return false;
    }
  }

  // Guard unsaved changes across ALL open tabs (active and background) before download/install
  // so restarting into the new version never silently discards background tab edits.
  if (useEditorStore.getState().hasAnyDirtyTab()) {
    const okToProceed = await confirmCloseWindowWithDirtyTabs(t);
    if (!okToProceed) {
      return false;
    }
  }

  const update = activeUpdate;
  if (!update) return false;

  try {
    if (!useUpdaterStore.getState().downloadedReady) {
      let downloaded = 0;
      let total: number | null = null;
      useUpdaterStore.getState().setDownloading(0, null);

      await update.download((progress) => {
        if (progress.event === "Started") {
          total = progress.data.contentLength ?? null;
          downloaded = 0;
          useUpdaterStore.getState().setDownloading(downloaded, total);
        } else if (progress.event === "Progress") {
          downloaded += progress.data.chunkLength;
          useUpdaterStore.getState().setDownloading(downloaded, total);
        } else if (progress.event === "Finished") {
          useUpdaterStore.getState().setDownloadedReady();
        }
      });

      useUpdaterStore.getState().setDownloadedReady();
    }

    // Re-check all open tabs in case edits occurred while downloading in the background.
    if (useEditorStore.getState().hasAnyDirtyTab()) {
      const okToRestart = await confirmCloseWindowWithDirtyTabs(t);
      if (!okToRestart) {
        return false;
      }
    }

    useUpdaterStore.getState().setInstalling();
    if (useSettingsStore.getState().skippedUpdateVersion === update.version) {
      await useSettingsStore.getState().setSkippedUpdateVersion(null);
    }
    await update.install();
    await relaunch();
    return true;
  } catch (err) {
    useUpdaterStore.getState().setError(formatErrorMessage(err));
    return false;
  }
}
