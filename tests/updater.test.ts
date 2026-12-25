import { beforeEach, describe, expect, it } from "vitest";
import {
  clearSkippedUpdateVersion,
  shouldNotifyUpdate,
  skipCurrentAvailableUpdate,
} from "@/services/updater-actions";
import { useSettingsStore } from "@/stores/settingsStore";
import { computeDownloadPercent, formatBytes, useUpdaterStore } from "@/stores/updaterStore";

describe("updater helpers & state machine", () => {
  beforeEach(() => {
    useUpdaterStore.getState().reset();
  });

  it("computes clamped download percentages and handles missing totals", () => {
    expect(computeDownloadPercent(0, null)).toBeNull();
    expect(computeDownloadPercent(500, 0)).toBeNull();
    expect(computeDownloadPercent(0, 1000)).toBe(0);
    expect(computeDownloadPercent(456, 1000)).toBe(46);
    expect(computeDownloadPercent(1500, 1000)).toBe(100);
    expect(computeDownloadPercent(-50, 1000)).toBe(0);
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(12.5 * 1024 * 1024)).toBe("12.5 MB");
  });

  it("transitions through checking, available, downloading, ready, installing, and error states", () => {
    const store = useUpdaterStore.getState();
    expect(store.status).toBe("idle");

    store.setChecking();
    expect(useUpdaterStore.getState().status).toBe("checking");

    store.setAvailable({
      version: "0.2.0",
      notes: "Signed auto-updater release",
      date: "2026-12-25T00:00:00Z",
    });
    expect(useUpdaterStore.getState().status).toBe("available");
    expect(useUpdaterStore.getState().availableVersion).toBe("0.2.0");
    expect(useUpdaterStore.getState().releaseNotes).toBe("Signed auto-updater release");

    store.setDownloading(512, 1024);
    expect(useUpdaterStore.getState().status).toBe("downloading");
    expect(useUpdaterStore.getState().downloadedBytes).toBe(512);
    expect(useUpdaterStore.getState().totalBytes).toBe(1024);

    store.setDownloadedReady();
    expect(useUpdaterStore.getState().status).toBe("available");
    expect(useUpdaterStore.getState().downloadedReady).toBe(true);

    store.setInstalling();
    expect(useUpdaterStore.getState().status).toBe("installing");

    store.setError("Network timeout");
    expect(useUpdaterStore.getState().status).toBe("error");
    expect(useUpdaterStore.getState().downloadedReady).toBe(false);
    expect(useUpdaterStore.getState().errorMessage).toBe("Network timeout");
  });

  it("preserves dismissed version on silent re-check and clears it on manual re-check", () => {
    const store = useUpdaterStore.getState();
    store.setAvailable({ version: "0.2.0", notes: null, date: null });
    store.dismissVersion("0.2.0");
    expect(useUpdaterStore.getState().dismissedVersion).toBe("0.2.0");

    store.setAvailable({ version: "0.2.0", notes: null, date: null, clearDismissed: false });
    expect(useUpdaterStore.getState().dismissedVersion).toBe("0.2.0");

    store.setAvailable({ version: "0.2.0", notes: null, date: null, clearDismissed: true });
    expect(useUpdaterStore.getState().dismissedVersion).toBeNull();
  });

  it("enables automatic startup update checks by default and syncs settings tab", async () => {
    expect(useSettingsStore.getState().autoCheckUpdates).toBe(true);

    await useSettingsStore.getState().setAutoCheckUpdates(false);
    expect(useSettingsStore.getState().autoCheckUpdates).toBe(false);

    useSettingsStore.getState().openSettings("appearance");
    expect(useSettingsStore.getState().settingsOpen).toBe(true);
    expect(useSettingsStore.getState().settingsTab).toBe("appearance");

    useSettingsStore.getState().openSettings("general");
    expect(useSettingsStore.getState().settingsTab).toBe("general");

    // Restore default for subsequent tests
    await useSettingsStore.getState().setAutoCheckUpdates(true);
    useSettingsStore.getState().closeSettings();
  });

  it("persists skipped update version, suppresses silent check for that version only, and allows manual/newer checks", async () => {
    expect(shouldNotifyUpdate("0.2.0", null, true)).toBe(true);
    expect(shouldNotifyUpdate("0.2.0", "0.2.0", true)).toBe(false);
    expect(shouldNotifyUpdate("0.2.1", "0.2.0", true)).toBe(true);
    expect(shouldNotifyUpdate("0.2.0", "0.2.0", false)).toBe(true);

    useUpdaterStore.getState().setAvailable({
      version: "0.2.0",
      notes: "Optional update",
      date: "2026-12-25T00:00:00Z",
    });

    await skipCurrentAvailableUpdate();
    expect(useSettingsStore.getState().skippedUpdateVersion).toBe("0.2.0");
    expect(useUpdaterStore.getState().status).toBe("idle");
    expect(useUpdaterStore.getState().dismissedVersion).toBe("0.2.0");

    await clearSkippedUpdateVersion();
    expect(useSettingsStore.getState().skippedUpdateVersion).toBeNull();
  });
});
