import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { LazyStore } from "@tauri-apps/plugin-store";
import { create } from "zustand";
import { isValidLocaleSetting, resolveLocale, type Locale, type LocaleSetting } from "@/i18n";
import { isTauriRuntime, syncNativeLocale, type ImageSaveStrategy } from "@/services/tauri-api";
import { applyActiveTheme } from "@/services/theme-manager";

const LOCAL_STORAGE_KEY = "taut.localeSetting";
const LOCAL_AUTOSAVE_KEY = "taut.autoSaveEnabled";
const LOCAL_AUTOSAVE_DELAY_KEY = "taut.autoSaveDelayMs";
const LOCAL_SIDEBAR_WIDTH_KEY = "taut.sidebarWidth";
const LOCAL_SIDEBAR_OPEN_KEY = "taut.sidebarOpen";
const LOCAL_THEME_KEY = "taut.themeId";
const LOCAL_IMAGE_STRATEGY_KEY = "taut.imageSaveStrategy";
const LOCAL_FONT_SIZE_KEY = "taut.editorFontSize";
const LOCAL_MAX_WIDTH_KEY = "taut.editorMaxWidth";
const LOCAL_PANDOC_PATH_KEY = "taut.pandocPath";
const LOCAL_AUTO_CHECK_UPDATES_KEY = "taut.autoCheckUpdates";
const LOCAL_SKIPPED_UPDATE_VERSION_KEY = "taut.skippedUpdateVersion";
const LOCAL_RESTORE_SESSION_KEY = "taut.restoreLastSession";
const LOCAL_OPEN_IN_NEW_TAB_KEY = "taut.openFilesInNewTab";

const STORE_FILE = "settings.json";
const STORE_LOCALE_KEY = "localeSetting";
const STORE_AUTOSAVE_KEY = "autoSaveEnabled";
const STORE_AUTOSAVE_DELAY_KEY = "autoSaveDelayMs";
const STORE_SIDEBAR_WIDTH_KEY = "sidebarWidth";
const STORE_SIDEBAR_OPEN_KEY = "sidebarOpen";
const STORE_THEME_KEY = "themeId";
const STORE_IMAGE_STRATEGY_KEY = "imageSaveStrategy";
const STORE_FONT_SIZE_KEY = "editorFontSize";
const STORE_MAX_WIDTH_KEY = "editorMaxWidth";
const STORE_PANDOC_PATH_KEY = "pandocPath";
const STORE_AUTO_CHECK_UPDATES_KEY = "autoCheckUpdates";
const STORE_SKIPPED_UPDATE_VERSION_KEY = "skippedUpdateVersion";
const STORE_RESTORE_SESSION_KEY = "restoreLastSession";
const STORE_OPEN_IN_NEW_TAB_KEY = "openFilesInNewTab";
const SETTINGS_SYNC_EVENT = "settings:synced";

export type SettingsTab = "general" | "appearance" | "images" | "export" | "shortcuts";

export const ALLOWED_AUTOSAVE_DELAYS = [1000, 1500, 3000, 5000] as const;
const DEFAULT_AUTOSAVE_DELAY_MS = 1500;
const DEFAULT_SIDEBAR_WIDTH = 256;
const DEFAULT_THEME_ID = "taut-light";
const DEFAULT_IMAGE_STRATEGY: ImageSaveStrategy = "assets";
const DEFAULT_FONT_SIZE = 16;
const DEFAULT_MAX_WIDTH = 780;

interface SyncedSettingsPayload {
  localeSetting: LocaleSetting;
  autoSaveEnabled: boolean;
  autoSaveDelayMs: number;
  sidebarWidth: number;
  sidebarOpen: boolean;
  themeId: string;
  imageSaveStrategy: ImageSaveStrategy;
  editorFontSize: number;
  editorMaxWidth: number;
  pandocPath: string;
  autoCheckUpdates: boolean;
  skippedUpdateVersion: string | null;
  restoreLastSession: boolean;
  openFilesInNewTab: boolean;
}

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

function getSafeLocalStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const storage = window.localStorage;
    if (storage && typeof storage.getItem === "function" && typeof storage.setItem === "function") {
      return storage;
    }
  } catch {
    // Ignore environments where localStorage is inaccessible.
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function isValidImageStrategy(value: unknown): value is ImageSaveStrategy {
  return value === "assets" || value === "same-name-assets";
}

function readLocalStorageSetting(): LocaleSetting {
  const storage = getSafeLocalStorage();
  if (!storage) return "system";
  try {
    const saved = storage.getItem(LOCAL_STORAGE_KEY);
    if (isValidLocaleSetting(saved)) return saved;
  } catch {
    // Ignore storage read errors.
  }
  return "system";
}

function readLocalBoolean(key: string, fallback: boolean): boolean {
  const storage = getSafeLocalStorage();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // Ignore storage read errors.
  }
  return fallback;
}

function readLocalNumber(key: string, min: number, max: number, fallback: number): number {
  const storage = getSafeLocalStorage();
  if (!storage) return fallback;
  try {
    const parsed = Number(storage.getItem(key));
    if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
      return parsed;
    }
  } catch {
    // Fallback to default.
  }
  return fallback;
}

function readLocalString(key: string, fallback: string): string {
  const storage = getSafeLocalStorage();
  if (!storage) return fallback;
  try {
    const value = storage.getItem(key);
    if (value !== null) {
      return value;
    }
  } catch {
    // Fallback to default.
  }
  return fallback;
}

function readLocalImageStrategy(): ImageSaveStrategy {
  const raw = readLocalString(LOCAL_IMAGE_STRATEGY_KEY, DEFAULT_IMAGE_STRATEGY);
  return isValidImageStrategy(raw) ? raw : DEFAULT_IMAGE_STRATEGY;
}

function writeLocalSettings(payload: SyncedSettingsPayload): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_STORAGE_KEY, payload.localeSetting);
    storage.setItem(LOCAL_AUTOSAVE_KEY, String(payload.autoSaveEnabled));
    storage.setItem(LOCAL_AUTOSAVE_DELAY_KEY, String(payload.autoSaveDelayMs));
    storage.setItem(LOCAL_SIDEBAR_WIDTH_KEY, String(payload.sidebarWidth));
    storage.setItem(LOCAL_SIDEBAR_OPEN_KEY, String(payload.sidebarOpen));
    storage.setItem(LOCAL_THEME_KEY, payload.themeId);
    storage.setItem(LOCAL_IMAGE_STRATEGY_KEY, payload.imageSaveStrategy);
    storage.setItem(LOCAL_FONT_SIZE_KEY, String(payload.editorFontSize));
    storage.setItem(LOCAL_MAX_WIDTH_KEY, String(payload.editorMaxWidth));
    storage.setItem(LOCAL_PANDOC_PATH_KEY, payload.pandocPath);
    storage.setItem(LOCAL_AUTO_CHECK_UPDATES_KEY, String(payload.autoCheckUpdates));
    storage.setItem(LOCAL_SKIPPED_UPDATE_VERSION_KEY, payload.skippedUpdateVersion ?? "");
    storage.setItem(LOCAL_RESTORE_SESSION_KEY, String(payload.restoreLastSession));
    storage.setItem(LOCAL_OPEN_IN_NEW_TAB_KEY, String(payload.openFilesInNewTab));
  } catch {
    // Ignore storage write errors.
  }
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
      await store.set(STORE_LOCALE_KEY, payload.localeSetting);
      await store.set(STORE_AUTOSAVE_KEY, payload.autoSaveEnabled);
      await store.set(STORE_AUTOSAVE_DELAY_KEY, payload.autoSaveDelayMs);
      await store.set(STORE_SIDEBAR_WIDTH_KEY, payload.sidebarWidth);
      await store.set(STORE_SIDEBAR_OPEN_KEY, payload.sidebarOpen);
      await store.set(STORE_THEME_KEY, payload.themeId);
      await store.set(STORE_IMAGE_STRATEGY_KEY, payload.imageSaveStrategy);
      await store.set(STORE_FONT_SIZE_KEY, payload.editorFontSize);
      await store.set(STORE_MAX_WIDTH_KEY, payload.editorMaxWidth);
      await store.set(STORE_PANDOC_PATH_KEY, payload.pandocPath);
      await store.set(STORE_AUTO_CHECK_UPDATES_KEY, payload.autoCheckUpdates);
      await store.set(STORE_SKIPPED_UPDATE_VERSION_KEY, payload.skippedUpdateVersion ?? "");
      await store.set(STORE_RESTORE_SESSION_KEY, payload.restoreLastSession);
      await store.set(STORE_OPEN_IN_NEW_TAB_KEY, payload.openFilesInNewTab);
      await store.save();
    } catch {
      // Keep localStorage copy even if store persistence fails.
    }
    await emit(SETTINGS_SYNC_EVENT, payload).catch(() => undefined);
    await syncNativeLocale(locale).catch(() => undefined);
  }
}

const initialSetting = readLocalStorageSetting();
const initialLocale = resolveLocale(initialSetting);
const initialAutoSaveEnabled = readLocalBoolean(LOCAL_AUTOSAVE_KEY, false);
const initialAutoSaveDelayMs = readLocalNumber(
  LOCAL_AUTOSAVE_DELAY_KEY,
  500,
  30000,
  DEFAULT_AUTOSAVE_DELAY_MS,
);
const initialSidebarWidth = readLocalNumber(
  LOCAL_SIDEBAR_WIDTH_KEY,
  180,
  480,
  DEFAULT_SIDEBAR_WIDTH,
);
const initialSidebarOpen = readLocalBoolean(LOCAL_SIDEBAR_OPEN_KEY, false);
const initialThemeId = readLocalString(LOCAL_THEME_KEY, DEFAULT_THEME_ID) || DEFAULT_THEME_ID;
const initialImageStrategy = readLocalImageStrategy();
const initialFontSize = readLocalNumber(LOCAL_FONT_SIZE_KEY, 13, 22, DEFAULT_FONT_SIZE);
const initialMaxWidth = readLocalNumber(LOCAL_MAX_WIDTH_KEY, 600, 1100, DEFAULT_MAX_WIDTH);
const initialPandocPath = readLocalString(LOCAL_PANDOC_PATH_KEY, "");
const initialAutoCheckUpdates = readLocalBoolean(LOCAL_AUTO_CHECK_UPDATES_KEY, true);
const initialSkippedUpdateVersion =
  readLocalString(LOCAL_SKIPPED_UPDATE_VERSION_KEY, "").trim() || null;
const initialRestoreLastSession = readLocalBoolean(LOCAL_RESTORE_SESSION_KEY, true);
const initialOpenFilesInNewTab = readLocalBoolean(LOCAL_OPEN_IN_NEW_TAB_KEY, true);

applyDocumentLang(initialLocale);
applyTypographyVars(initialFontSize, initialMaxWidth);
void applyActiveTheme(initialThemeId);

interface SettingsStoreState {
  localeSetting: LocaleSetting;
  locale: Locale;
  autoSaveEnabled: boolean;
  autoSaveDelayMs: number;
  sidebarWidth: number;
  sidebarOpen: boolean;
  themeId: string;
  imageSaveStrategy: ImageSaveStrategy;
  editorFontSize: number;
  editorMaxWidth: number;
  pandocPath: string;
  autoCheckUpdates: boolean;
  skippedUpdateVersion: string | null;
  restoreLastSession: boolean;
  openFilesInNewTab: boolean;
  initialized: boolean;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  aboutOpen: boolean;
  quickOpenOpen: boolean;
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
}

function snapshotSynced(state: SettingsStoreState): SyncedSettingsPayload {
  return {
    localeSetting: state.localeSetting,
    autoSaveEnabled: state.autoSaveEnabled,
    autoSaveDelayMs: state.autoSaveDelayMs,
    sidebarWidth: state.sidebarWidth,
    sidebarOpen: state.sidebarOpen,
    themeId: state.themeId,
    imageSaveStrategy: state.imageSaveStrategy,
    editorFontSize: state.editorFontSize,
    editorMaxWidth: state.editorMaxWidth,
    pandocPath: state.pandocPath,
    autoCheckUpdates: state.autoCheckUpdates,
    skippedUpdateVersion: state.skippedUpdateVersion,
    restoreLastSession: state.restoreLastSession,
    openFilesInNewTab: state.openFilesInNewTab,
  };
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  localeSetting: initialSetting,
  locale: initialLocale,
  autoSaveEnabled: initialAutoSaveEnabled,
  autoSaveDelayMs: initialAutoSaveDelayMs,
  sidebarWidth: initialSidebarWidth,
  sidebarOpen: initialSidebarOpen,
  themeId: initialThemeId,
  imageSaveStrategy: initialImageStrategy,
  editorFontSize: initialFontSize,
  editorMaxWidth: initialMaxWidth,
  pandocPath: initialPandocPath,
  autoCheckUpdates: initialAutoCheckUpdates,
  skippedUpdateVersion: initialSkippedUpdateVersion,
  restoreLastSession: initialRestoreLastSession,
  openFilesInNewTab: initialOpenFilesInNewTab,
  initialized: false,
  settingsOpen: false,
  settingsTab: "general",
  aboutOpen: false,
  quickOpenOpen: false,

  initSettings: async () => {
    const store = getTauriStore();
    let localeSetting = readLocalStorageSetting();
    let autoSaveEnabled = readLocalBoolean(LOCAL_AUTOSAVE_KEY, false);
    let autoSaveDelayMs = readLocalNumber(
      LOCAL_AUTOSAVE_DELAY_KEY,
      500,
      30000,
      DEFAULT_AUTOSAVE_DELAY_MS,
    );
    let sidebarWidth = readLocalNumber(LOCAL_SIDEBAR_WIDTH_KEY, 180, 480, DEFAULT_SIDEBAR_WIDTH);
    let sidebarOpen = readLocalBoolean(LOCAL_SIDEBAR_OPEN_KEY, false);
    let themeId = readLocalString(LOCAL_THEME_KEY, DEFAULT_THEME_ID) || DEFAULT_THEME_ID;
    let imageSaveStrategy = readLocalImageStrategy();
    let editorFontSize = readLocalNumber(LOCAL_FONT_SIZE_KEY, 13, 22, DEFAULT_FONT_SIZE);
    let editorMaxWidth = readLocalNumber(LOCAL_MAX_WIDTH_KEY, 600, 1100, DEFAULT_MAX_WIDTH);
    let pandocPath = readLocalString(LOCAL_PANDOC_PATH_KEY, "");
    let autoCheckUpdates = readLocalBoolean(LOCAL_AUTO_CHECK_UPDATES_KEY, true);
    let skippedUpdateVersion = readLocalString(LOCAL_SKIPPED_UPDATE_VERSION_KEY, "").trim() || null;
    let restoreLastSession = readLocalBoolean(LOCAL_RESTORE_SESSION_KEY, true);
    let openFilesInNewTab = readLocalBoolean(LOCAL_OPEN_IN_NEW_TAB_KEY, true);

    if (store) {
      try {
        const storedLocale = await store.get<unknown>(STORE_LOCALE_KEY);
        if (isValidLocaleSetting(storedLocale)) localeSetting = storedLocale;

        const storedAutoSave = await store.get<unknown>(STORE_AUTOSAVE_KEY);
        if (typeof storedAutoSave === "boolean") autoSaveEnabled = storedAutoSave;

        const storedDelay = await store.get<unknown>(STORE_AUTOSAVE_DELAY_KEY);
        if (typeof storedDelay === "number" && storedDelay >= 500 && storedDelay <= 30000) {
          autoSaveDelayMs = storedDelay;
        }

        const storedWidth = await store.get<unknown>(STORE_SIDEBAR_WIDTH_KEY);
        if (typeof storedWidth === "number" && storedWidth >= 180 && storedWidth <= 480) {
          sidebarWidth = clamp(storedWidth, 180, 480);
        }

        const storedOpen = await store.get<unknown>(STORE_SIDEBAR_OPEN_KEY);
        if (typeof storedOpen === "boolean") sidebarOpen = storedOpen;

        const storedTheme = await store.get<unknown>(STORE_THEME_KEY);
        if (typeof storedTheme === "string" && storedTheme.trim().length > 0) {
          themeId = storedTheme;
        }

        const storedImageStrategy = await store.get<unknown>(STORE_IMAGE_STRATEGY_KEY);
        if (isValidImageStrategy(storedImageStrategy)) {
          imageSaveStrategy = storedImageStrategy;
        }

        const storedFontSize = await store.get<unknown>(STORE_FONT_SIZE_KEY);
        if (typeof storedFontSize === "number" && storedFontSize >= 13 && storedFontSize <= 22) {
          editorFontSize = clamp(storedFontSize, 13, 22);
        }

        const storedMaxWidth = await store.get<unknown>(STORE_MAX_WIDTH_KEY);
        if (typeof storedMaxWidth === "number" && storedMaxWidth >= 600 && storedMaxWidth <= 1100) {
          editorMaxWidth = clamp(storedMaxWidth, 600, 1100);
        }

        const storedPandoc = await store.get<unknown>(STORE_PANDOC_PATH_KEY);
        if (typeof storedPandoc === "string") {
          pandocPath = storedPandoc;
        }

        const storedAutoCheckUpdates = await store.get<unknown>(STORE_AUTO_CHECK_UPDATES_KEY);
        if (typeof storedAutoCheckUpdates === "boolean") {
          autoCheckUpdates = storedAutoCheckUpdates;
        }

        const storedSkippedVersion = await store.get<unknown>(STORE_SKIPPED_UPDATE_VERSION_KEY);
        if (typeof storedSkippedVersion === "string") {
          skippedUpdateVersion = storedSkippedVersion.trim() || null;
        }

        const storedRestoreSession = await store.get<unknown>(STORE_RESTORE_SESSION_KEY);
        if (typeof storedRestoreSession === "boolean") {
          restoreLastSession = storedRestoreSession;
        }

        const storedOpenInNewTab = await store.get<unknown>(STORE_OPEN_IN_NEW_TAB_KEY);
        if (typeof storedOpenInNewTab === "boolean") {
          openFilesInNewTab = storedOpenInNewTab;
        }
      } catch {
        // Fallback to localStorage / defaults.
      }
    }

    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    applyTypographyVars(editorFontSize, editorMaxWidth);
    await applyActiveTheme(themeId);
    writeLocalSettings({
      localeSetting,
      autoSaveEnabled,
      autoSaveDelayMs,
      sidebarWidth,
      sidebarOpen,
      themeId,
      imageSaveStrategy,
      editorFontSize,
      editorMaxWidth,
      pandocPath,
      autoCheckUpdates,
      skippedUpdateVersion,
      restoreLastSession,
      openFilesInNewTab,
    });
    void syncNativeLocale(locale).catch(() => undefined);
    set({
      localeSetting,
      locale,
      autoSaveEnabled,
      autoSaveDelayMs,
      sidebarWidth,
      sidebarOpen,
      themeId,
      imageSaveStrategy,
      editorFontSize,
      editorMaxWidth,
      pandocPath,
      autoCheckUpdates,
      skippedUpdateVersion,
      restoreLastSession,
      openFilesInNewTab,
      initialized: true,
    });
  },

  setLocaleSetting: async (localeSetting) => {
    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    set({ localeSetting, locale });
    await persistAndBroadcast(snapshotSynced(get()), locale);
  },

  setAutoSaveEnabled: async (autoSaveEnabled) => {
    set({ autoSaveEnabled });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setAutoSaveDelayMs: async (autoSaveDelayMs) => {
    set({ autoSaveDelayMs });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setSidebarWidth: (width) => set({ sidebarWidth: clamp(width, 180, 480) }),

  commitSidebarWidth: async (width) => {
    const sidebarWidth = clamp(width, 180, 480);
    set({ sidebarWidth });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setSidebarOpen: async (sidebarOpen) => {
    set({ sidebarOpen });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  toggleSidebarOpen: async () => {
    await get().setSidebarOpen(!get().sidebarOpen);
  },

  setThemeId: async (themeId) => {
    set({ themeId });
    await applyActiveTheme(themeId);
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setImageSaveStrategy: async (imageSaveStrategy) => {
    set({ imageSaveStrategy });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setEditorFontSize: async (size) => {
    const editorFontSize = clamp(size, 13, 22);
    applyTypographyVars(editorFontSize, get().editorMaxWidth);
    set({ editorFontSize });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setEditorMaxWidth: async (width) => {
    const editorMaxWidth = clamp(width, 600, 1100);
    applyTypographyVars(get().editorFontSize, editorMaxWidth);
    set({ editorMaxWidth });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setPandocPath: async (pandocPath) => {
    set({ pandocPath });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setAutoCheckUpdates: async (autoCheckUpdates) => {
    set({ autoCheckUpdates });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setSkippedUpdateVersion: async (version) => {
    const normalized = version && version.trim().length > 0 ? version.trim() : null;
    set({ skippedUpdateVersion: normalized });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setRestoreLastSession: async (restoreLastSession) => {
    set({ restoreLastSession });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  setOpenFilesInNewTab: async (openFilesInNewTab) => {
    set({ openFilesInNewTab });
    await persistAndBroadcast(snapshotSynced(get()), get().locale);
  },

  applyExternalSettings: (payload) => {
    const current = get();
    const localeSetting = isValidLocaleSetting(payload.localeSetting)
      ? payload.localeSetting
      : current.localeSetting;
    const autoSaveEnabled =
      typeof payload.autoSaveEnabled === "boolean"
        ? payload.autoSaveEnabled
        : current.autoSaveEnabled;
    const autoSaveDelayMs =
      typeof payload.autoSaveDelayMs === "number"
        ? payload.autoSaveDelayMs
        : current.autoSaveDelayMs;
    const sidebarWidth =
      typeof payload.sidebarWidth === "number"
        ? clamp(payload.sidebarWidth, 180, 480)
        : current.sidebarWidth;
    const sidebarOpen =
      typeof payload.sidebarOpen === "boolean" ? payload.sidebarOpen : current.sidebarOpen;
    const themeId =
      typeof payload.themeId === "string" && payload.themeId.trim().length > 0
        ? payload.themeId
        : current.themeId;
    const imageSaveStrategy = isValidImageStrategy(payload.imageSaveStrategy)
      ? payload.imageSaveStrategy
      : current.imageSaveStrategy;
    const editorFontSize =
      typeof payload.editorFontSize === "number"
        ? clamp(payload.editorFontSize, 13, 22)
        : current.editorFontSize;
    const editorMaxWidth =
      typeof payload.editorMaxWidth === "number"
        ? clamp(payload.editorMaxWidth, 600, 1100)
        : current.editorMaxWidth;
    const pandocPath =
      typeof payload.pandocPath === "string" ? payload.pandocPath : current.pandocPath;
    const autoCheckUpdates =
      typeof payload.autoCheckUpdates === "boolean"
        ? payload.autoCheckUpdates
        : current.autoCheckUpdates;
    const skippedUpdateVersion =
      payload.skippedUpdateVersion === null
        ? null
        : typeof payload.skippedUpdateVersion === "string"
          ? payload.skippedUpdateVersion.trim() || null
          : current.skippedUpdateVersion;
    const restoreLastSession =
      typeof payload.restoreLastSession === "boolean"
        ? payload.restoreLastSession
        : current.restoreLastSession;
    const openFilesInNewTab =
      typeof payload.openFilesInNewTab === "boolean"
        ? payload.openFilesInNewTab
        : current.openFilesInNewTab;

    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    applyTypographyVars(editorFontSize, editorMaxWidth);
    void applyActiveTheme(themeId);
    writeLocalSettings({
      localeSetting,
      autoSaveEnabled,
      autoSaveDelayMs,
      sidebarWidth,
      sidebarOpen,
      themeId,
      imageSaveStrategy,
      editorFontSize,
      editorMaxWidth,
      pandocPath,
      autoCheckUpdates,
      skippedUpdateVersion,
      restoreLastSession,
      openFilesInNewTab,
    });
    set({
      localeSetting,
      locale,
      autoSaveEnabled,
      autoSaveDelayMs,
      sidebarWidth,
      sidebarOpen,
      themeId,
      imageSaveStrategy,
      editorFontSize,
      editorMaxWidth,
      pandocPath,
      autoCheckUpdates,
      skippedUpdateVersion,
      restoreLastSession,
      openFilesInNewTab,
    });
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
}));

export async function subscribeSettingsChanges(
  handler: (payload: Partial<SyncedSettingsPayload>) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCAL_STORAGE_KEY && isValidLocaleSetting(event.newValue)) {
        handler({ localeSetting: event.newValue });
      } else if (event.key === LOCAL_THEME_KEY && event.newValue) {
        handler({ themeId: event.newValue });
      } else if (event.key === LOCAL_IMAGE_STRATEGY_KEY && isValidImageStrategy(event.newValue)) {
        handler({ imageSaveStrategy: event.newValue });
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
