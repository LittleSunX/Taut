import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { LazyStore } from "@tauri-apps/plugin-store";
import { create } from "zustand";
import { resolveLocale, type Locale, type LocaleSetting } from "@/i18n";
import {
  isTauriRuntime,
  syncNativeLocale,
  type ImageSaveStrategy,
  type PdfExportPreset,
} from "@/services/tauri-api";
import { applyActiveTheme } from "@/services/theme-manager";
import {
  ALLOWED_AUTOSAVE_DELAYS,
  clampSettingNumber,
  mergeSettingsPatch,
  parseLocalStorageEventPatch,
  readLocalSettings,
  readTauriStoreSettings,
  SETTING_KEYS,
  writeLocalSettings,
  writeTauriStoreSettings,
  type SettingKey,
  type SyncedSettingsPayload,
} from "./settings-schema";

export { ALLOWED_AUTOSAVE_DELAYS };
export type SettingsTab = "general" | "appearance" | "images" | "export" | "shortcuts";

const STORE_FILE = "settings.json";
const SETTINGS_SYNC_EVENT = "settings:synced";

let tauriStore: LazyStore | null = null;

function getTauriStore(): LazyStore | null {
  if (!isTauriRuntime()) {
    return null;
  }
  if (!tauriStore) {
    tauriStore = new LazyStore(STORE_FILE);
  }
  return tauriStore;
}

function applyDocumentLang(locale: Locale): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
  }
}

function applyTypographyVars(fontSize: number, maxWidth: number): void {
  if (typeof document !== "undefined") {
    document.documentElement.style.setProperty("--taut-editor-font-size", `${fontSize}px`);
    document.documentElement.style.setProperty("--taut-editor-max-width", `${maxWidth}px`);
  }
}

async function persistAndBroadcast(payload: SyncedSettingsPayload, locale: Locale): Promise<void> {
  writeLocalSettings(payload);
  const store = getTauriStore();
  if (store) {
    try {
      await writeTauriStoreSettings(store, payload);
    } catch {
      // Keep localStorage copy even if store persistence fails.
    }
    await emit(SETTINGS_SYNC_EVENT, payload).catch(() => undefined);
    await syncNativeLocale(locale).catch(() => undefined);
  }
}

const initialSynced = readLocalSettings();
const initialLocale = resolveLocale(initialSynced.localeSetting);

applyDocumentLang(initialLocale);
applyTypographyVars(initialSynced.editorFontSize, initialSynced.editorMaxWidth);
void applyActiveTheme(initialSynced.themeId);

interface SettingsStoreState extends SyncedSettingsPayload {
  locale: Locale;
  initialized: boolean;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  aboutOpen: boolean;
  quickOpenOpen: boolean;
  pdfExportOpen: boolean;
  initSettings: () => Promise<void>;
  setLocaleSetting: (setting: LocaleSetting) => Promise<void>;
  setAutoSaveEnabled: (enabled: boolean) => Promise<void>;
  setAutoSaveDelayMs: (delayMs: number) => Promise<void>;
  setSidebarWidth: (width: number) => void;
  commitSidebarWidth: (width: number) => Promise<void>;
  setSidebarOpen: (open: boolean) => Promise<void>;
  toggleSidebarOpen: () => Promise<void>;
  setThemeId: (themeId: string) => Promise<void>;
  setImageSaveStrategy: (strategy: ImageSaveStrategy) => Promise<void>;
  setEditorFontSize: (fontSize: number) => Promise<void>;
  setEditorMaxWidth: (maxWidth: number) => Promise<void>;
  setPandocPath: (path: string) => Promise<void>;
  setAutoCheckUpdates: (enabled: boolean) => Promise<void>;
  setSkippedUpdateVersion: (version: string | null) => Promise<void>;
  setRestoreLastSession: (enabled: boolean) => Promise<void>;
  setOpenFilesInNewTab: (enabled: boolean) => Promise<void>;
  updatePdfPreset: (patch: Partial<PdfExportPreset>) => Promise<void>;
  applyExternalSettings: (payload: Partial<SyncedSettingsPayload>) => void;
  openSettings: (tab?: SettingsTab) => void;
  setSettingsTab: (tab: SettingsTab) => void;
  closeSettings: () => void;
  toggleSettings: () => void;
  openAbout: () => void;
  closeAbout: () => void;
  openQuickOpen: () => void;
  closeQuickOpen: () => void;
  toggleQuickOpen: () => void;
  openPdfExport: () => void;
  closePdfExport: () => void;
}

function snapshotSynced(state: SettingsStoreState): SyncedSettingsPayload {
  const out = {} as Record<SettingKey, unknown>;
  for (const key of SETTING_KEYS) {
    out[key] = state[key];
  }
  return out as unknown as SyncedSettingsPayload;
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => {
  const updateSynced = async (patch: Partial<SyncedSettingsPayload>) => {
    set(patch);
    const next = get();
    await persistAndBroadcast(snapshotSynced(next), next.locale);
  };

  return {
    ...initialSynced,
    locale: initialLocale,
    initialized: false,
    settingsOpen: false,
    settingsTab: "general",
    aboutOpen: false,
    quickOpenOpen: false,
    pdfExportOpen: false,

    initSettings: async () => {
      const local = readLocalSettings();
      const store = getTauriStore();
      const resolved = store ? await readTauriStoreSettings(store, local) : local;

      const locale = resolveLocale(resolved.localeSetting);
      applyDocumentLang(locale);
      applyTypographyVars(resolved.editorFontSize, resolved.editorMaxWidth);
      await applyActiveTheme(resolved.themeId);
      writeLocalSettings(resolved);
      void syncNativeLocale(locale).catch(() => undefined);
      set({ ...resolved, locale, initialized: true });
    },

    setLocaleSetting: async (localeSetting) => {
      const locale = resolveLocale(localeSetting);
      applyDocumentLang(locale);
      set({ localeSetting, locale });
      await persistAndBroadcast(snapshotSynced(get()), locale);
    },

    setAutoSaveEnabled: (autoSaveEnabled) => updateSynced({ autoSaveEnabled }),
    setAutoSaveDelayMs: (autoSaveDelayMs) => updateSynced({ autoSaveDelayMs }),

    setSidebarWidth: (width) => set({ sidebarWidth: clampSettingNumber(width, 180, 480) }),
    commitSidebarWidth: (width) =>
      updateSynced({ sidebarWidth: clampSettingNumber(width, 180, 480) }),

    setSidebarOpen: (sidebarOpen) => updateSynced({ sidebarOpen }),
    toggleSidebarOpen: () => get().setSidebarOpen(!get().sidebarOpen),

    setThemeId: async (themeId) => {
      set({ themeId });
      await applyActiveTheme(themeId);
      await persistAndBroadcast(snapshotSynced(get()), get().locale);
    },

    setImageSaveStrategy: (imageSaveStrategy) => updateSynced({ imageSaveStrategy }),

    setEditorFontSize: async (size) => {
      const editorFontSize = clampSettingNumber(size, 13, 22);
      applyTypographyVars(editorFontSize, get().editorMaxWidth);
      await updateSynced({ editorFontSize });
    },

    setEditorMaxWidth: async (width) => {
      const editorMaxWidth = clampSettingNumber(width, 600, 1100);
      applyTypographyVars(get().editorFontSize, editorMaxWidth);
      await updateSynced({ editorMaxWidth });
    },

    setPandocPath: (pandocPath) => updateSynced({ pandocPath }),
    setAutoCheckUpdates: (autoCheckUpdates) => updateSynced({ autoCheckUpdates }),

    setSkippedUpdateVersion: (version) => {
      const normalized = version && version.trim().length > 0 ? version.trim() : null;
      return updateSynced({ skippedUpdateVersion: normalized });
    },

    setRestoreLastSession: (restoreLastSession) => updateSynced({ restoreLastSession }),
    setOpenFilesInNewTab: (openFilesInNewTab) => updateSynced({ openFilesInNewTab }),
    updatePdfPreset: (patch) => {
      const syncedPatch: Partial<SyncedSettingsPayload> = {};
      if (patch.paperSize !== undefined) syncedPatch.pdfPaperSize = patch.paperSize;
      if (patch.orientation !== undefined) syncedPatch.pdfOrientation = patch.orientation;
      if (patch.marginPreset !== undefined) syncedPatch.pdfMarginPreset = patch.marginPreset;
      if (patch.printBackground !== undefined)
        syncedPatch.pdfPrintBackground = patch.printBackground;
      if (patch.showHeaderFooter !== undefined)
        syncedPatch.pdfShowHeaderFooter = patch.showHeaderFooter;
      if (patch.forceLightPaper !== undefined)
        syncedPatch.pdfForceLightPaper = patch.forceLightPaper;
      return updateSynced(syncedPatch);
    },

    applyExternalSettings: (payload) => {
      const merged = mergeSettingsPatch(snapshotSynced(get()), payload);
      const locale = resolveLocale(merged.localeSetting);
      applyDocumentLang(locale);
      applyTypographyVars(merged.editorFontSize, merged.editorMaxWidth);
      void applyActiveTheme(merged.themeId);
      writeLocalSettings(merged);
      set({ ...merged, locale });
    },

    openSettings: (tab) =>
      set((state) => ({
        settingsOpen: true,
        settingsTab: tab ?? state.settingsTab,
      })),
    setSettingsTab: (settingsTab) => set({ settingsTab }),
    closeSettings: () => set({ settingsOpen: false }),
    toggleSettings: () => set((state) => ({ settingsOpen: !state.settingsOpen })),
    openAbout: () => set({ aboutOpen: true }),
    closeAbout: () => set({ aboutOpen: false }),
    openQuickOpen: () => set({ quickOpenOpen: true }),
    closeQuickOpen: () => set({ quickOpenOpen: false }),
    toggleQuickOpen: () => set((state) => ({ quickOpenOpen: !state.quickOpenOpen })),
    openPdfExport: () => set({ pdfExportOpen: true }),
    closePdfExport: () => set({ pdfExportOpen: false }),
  };
});

export async function subscribeSettingsChanges(
  handler: (payload: Partial<SyncedSettingsPayload>) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    const onStorage = (event: StorageEvent) => {
      const patch = parseLocalStorageEventPatch(event.key, event.newValue);
      if (patch) {
        handler(patch);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }

  return listen<Partial<SyncedSettingsPayload>>(SETTINGS_SYNC_EVENT, (event) => {
    if (event.payload && typeof event.payload === "object") {
      handler(event.payload);
    }
  });
}
