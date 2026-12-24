import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { LazyStore } from "@tauri-apps/plugin-store";
import { create } from "zustand";
import { isValidLocaleSetting, resolveLocale, type Locale, type LocaleSetting } from "@/i18n";
import { isTauriRuntime, syncNativeLocale } from "@/services/tauri-api";

const LOCAL_STORAGE_KEY = "taut.localeSetting";
const LOCAL_AUTOSAVE_KEY = "taut.autoSaveEnabled";
const LOCAL_AUTOSAVE_DELAY_KEY = "taut.autoSaveDelayMs";
const LOCAL_SIDEBAR_WIDTH_KEY = "taut.sidebarWidth";
const LOCAL_SIDEBAR_OPEN_KEY = "taut.sidebarOpen";

const STORE_FILE = "settings.json";
const STORE_LOCALE_KEY = "localeSetting";
const STORE_AUTOSAVE_KEY = "autoSaveEnabled";
const STORE_AUTOSAVE_DELAY_KEY = "autoSaveDelayMs";
const STORE_SIDEBAR_WIDTH_KEY = "sidebarWidth";
const STORE_SIDEBAR_OPEN_KEY = "sidebarOpen";
const SETTINGS_SYNC_EVENT = "settings:synced";

export const ALLOWED_AUTOSAVE_DELAYS = [1000, 1500, 3000, 5000] as const;
const DEFAULT_AUTOSAVE_DELAY_MS = 1500;
const DEFAULT_SIDEBAR_WIDTH = 256;

interface SyncedSettingsPayload {
  localeSetting: LocaleSetting;
  autoSaveEnabled: boolean;
  autoSaveDelayMs: number;
  sidebarWidth: number;
  sidebarOpen: boolean;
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

function clampSidebarWidth(width: number): number {
  return Math.min(480, Math.max(180, Math.round(width)));
}

function readLocalStorageSetting(): LocaleSetting {
  const storage = getSafeLocalStorage();
  if (!storage) return "system";
  try {
    const saved = storage.getItem(LOCAL_STORAGE_KEY);
    if (isValidLocaleSetting(saved)) {
      return saved;
    }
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

function writeLocalSettings(payload: SyncedSettingsPayload): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_STORAGE_KEY, payload.localeSetting);
    storage.setItem(LOCAL_AUTOSAVE_KEY, String(payload.autoSaveEnabled));
    storage.setItem(LOCAL_AUTOSAVE_DELAY_KEY, String(payload.autoSaveDelayMs));
    storage.setItem(LOCAL_SIDEBAR_WIDTH_KEY, String(payload.sidebarWidth));
    storage.setItem(LOCAL_SIDEBAR_OPEN_KEY, String(payload.sidebarOpen));
  } catch {
    // Ignore storage write errors.
  }
}

function applyDocumentLang(locale: Locale): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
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
applyDocumentLang(initialLocale);

interface SettingsStoreState {
  localeSetting: LocaleSetting;
  locale: Locale;
  autoSaveEnabled: boolean;
  autoSaveDelayMs: number;
  sidebarWidth: number;
  sidebarOpen: boolean;
  initialized: boolean;
  settingsOpen: boolean;
  initSettings: () => Promise<void>;
  setLocaleSetting: (setting: LocaleSetting) => Promise<void>;
  setAutoSaveEnabled: (enabled: boolean) => Promise<void>;
  setAutoSaveDelayMs: (delayMs: number) => Promise<void>;
  setSidebarWidth: (width: number) => void;
  commitSidebarWidth: (width: number) => Promise<void>;
  setSidebarOpen: (open: boolean) => Promise<void>;
  toggleSidebarOpen: () => Promise<void>;
  applyExternalSettings: (payload: Partial<SyncedSettingsPayload>) => void;
  openSettings: () => void;
  closeSettings: () => void;
  toggleSettings: () => void;
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  localeSetting: initialSetting,
  locale: initialLocale,
  autoSaveEnabled: initialAutoSaveEnabled,
  autoSaveDelayMs: initialAutoSaveDelayMs,
  sidebarWidth: initialSidebarWidth,
  sidebarOpen: initialSidebarOpen,
  initialized: false,
  settingsOpen: false,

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

    if (store) {
      try {
        const storedLocale = await store.get<unknown>(STORE_LOCALE_KEY);
        if (isValidLocaleSetting(storedLocale)) {
          localeSetting = storedLocale;
        }
        const storedAutoSave = await store.get<unknown>(STORE_AUTOSAVE_KEY);
        if (typeof storedAutoSave === "boolean") {
          autoSaveEnabled = storedAutoSave;
        }
        const storedDelay = await store.get<unknown>(STORE_AUTOSAVE_DELAY_KEY);
        if (typeof storedDelay === "number" && storedDelay >= 500 && storedDelay <= 30000) {
          autoSaveDelayMs = storedDelay;
        }
        const storedWidth = await store.get<unknown>(STORE_SIDEBAR_WIDTH_KEY);
        if (typeof storedWidth === "number" && storedWidth >= 180 && storedWidth <= 480) {
          sidebarWidth = clampSidebarWidth(storedWidth);
        }
        const storedOpen = await store.get<unknown>(STORE_SIDEBAR_OPEN_KEY);
        if (typeof storedOpen === "boolean") {
          sidebarOpen = storedOpen;
        }
      } catch {
        // Fallback to localStorage / defaults.
      }
    }

    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    writeLocalSettings({
      localeSetting,
      autoSaveEnabled,
      autoSaveDelayMs,
      sidebarWidth,
      sidebarOpen,
    });
    void syncNativeLocale(locale).catch(() => undefined);
    set({
      localeSetting,
      locale,
      autoSaveEnabled,
      autoSaveDelayMs,
      sidebarWidth,
      sidebarOpen,
      initialized: true,
    });
  },

  setLocaleSetting: async (localeSetting) => {
    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    const { autoSaveEnabled, autoSaveDelayMs, sidebarWidth, sidebarOpen } = get();
    set({ localeSetting, locale });
    await persistAndBroadcast(
      { localeSetting, autoSaveEnabled, autoSaveDelayMs, sidebarWidth, sidebarOpen },
      locale,
    );
  },

  setAutoSaveEnabled: async (autoSaveEnabled) => {
    const { localeSetting, locale, autoSaveDelayMs, sidebarWidth, sidebarOpen } = get();
    set({ autoSaveEnabled });
    await persistAndBroadcast(
      { localeSetting, autoSaveEnabled, autoSaveDelayMs, sidebarWidth, sidebarOpen },
      locale,
    );
  },

  setAutoSaveDelayMs: async (autoSaveDelayMs) => {
    const { localeSetting, locale, autoSaveEnabled, sidebarWidth, sidebarOpen } = get();
    set({ autoSaveDelayMs });
    await persistAndBroadcast(
      { localeSetting, autoSaveEnabled, autoSaveDelayMs, sidebarWidth, sidebarOpen },
      locale,
    );
  },

  setSidebarWidth: (width) => set({ sidebarWidth: clampSidebarWidth(width) }),

  commitSidebarWidth: async (width) => {
    const sidebarWidth = clampSidebarWidth(width);
    const { localeSetting, locale, autoSaveEnabled, autoSaveDelayMs, sidebarOpen } = get();
    set({ sidebarWidth });
    await persistAndBroadcast(
      { localeSetting, autoSaveEnabled, autoSaveDelayMs, sidebarWidth, sidebarOpen },
      locale,
    );
  },

  setSidebarOpen: async (sidebarOpen) => {
    const { localeSetting, locale, autoSaveEnabled, autoSaveDelayMs, sidebarWidth } = get();
    set({ sidebarOpen });
    await persistAndBroadcast(
      { localeSetting, autoSaveEnabled, autoSaveDelayMs, sidebarWidth, sidebarOpen },
      locale,
    );
  },

  toggleSidebarOpen: async () => {
    const next = !get().sidebarOpen;
    await get().setSidebarOpen(next);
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
        ? clampSidebarWidth(payload.sidebarWidth)
        : current.sidebarWidth;
    const sidebarOpen =
      typeof payload.sidebarOpen === "boolean" ? payload.sidebarOpen : current.sidebarOpen;

    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    writeLocalSettings({
      localeSetting,
      autoSaveEnabled,
      autoSaveDelayMs,
      sidebarWidth,
      sidebarOpen,
    });
    set({ localeSetting, locale, autoSaveEnabled, autoSaveDelayMs, sidebarWidth, sidebarOpen });
  },

  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
  toggleSettings: () => set((state) => ({ settingsOpen: !state.settingsOpen })),
}));

export async function subscribeSettingsChanges(
  handler: (payload: Partial<SyncedSettingsPayload>) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCAL_STORAGE_KEY && isValidLocaleSetting(event.newValue)) {
        handler({ localeSetting: event.newValue });
      } else if (event.key === LOCAL_AUTOSAVE_KEY && event.newValue !== null) {
        handler({ autoSaveEnabled: event.newValue === "true" });
      } else if (event.key === LOCAL_AUTOSAVE_DELAY_KEY && event.newValue !== null) {
        const delay = Number(event.newValue);
        if (Number.isFinite(delay)) {
          handler({ autoSaveDelayMs: delay });
        }
      } else if (event.key === LOCAL_SIDEBAR_WIDTH_KEY && event.newValue !== null) {
        const width = Number(event.newValue);
        if (Number.isFinite(width)) {
          handler({ sidebarWidth: width });
        }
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
