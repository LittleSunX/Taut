import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { LazyStore } from "@tauri-apps/plugin-store";
import { create } from "zustand";
import { isValidLocaleSetting, resolveLocale, type Locale, type LocaleSetting } from "@/i18n";
import { isTauriRuntime, syncNativeLocale } from "@/services/tauri-api";

const LOCAL_STORAGE_KEY = "taut.localeSetting";
const LOCAL_AUTOSAVE_KEY = "taut.autoSaveEnabled";
const LOCAL_AUTOSAVE_DELAY_KEY = "taut.autoSaveDelayMs";
const STORE_FILE = "settings.json";
const STORE_LOCALE_KEY = "localeSetting";
const STORE_AUTOSAVE_KEY = "autoSaveEnabled";
const STORE_AUTOSAVE_DELAY_KEY = "autoSaveDelayMs";
const SETTINGS_SYNC_EVENT = "settings:synced";

export const ALLOWED_AUTOSAVE_DELAYS = [1000, 1500, 3000, 5000] as const;
const DEFAULT_AUTOSAVE_DELAY_MS = 1500;

interface SyncedSettingsPayload {
  localeSetting: LocaleSetting;
  autoSaveEnabled: boolean;
  autoSaveDelayMs: number;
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

function readLocalAutoSaveEnabled(): boolean {
  const storage = getSafeLocalStorage();
  if (!storage) return false;
  try {
    return storage.getItem(LOCAL_AUTOSAVE_KEY) === "true";
  } catch {
    return false;
  }
}

function readLocalAutoSaveDelay(): number {
  const storage = getSafeLocalStorage();
  if (!storage) return DEFAULT_AUTOSAVE_DELAY_MS;
  try {
    const parsed = Number(storage.getItem(LOCAL_AUTOSAVE_DELAY_KEY));
    if (Number.isFinite(parsed) && parsed >= 500 && parsed <= 30000) {
      return parsed;
    }
  } catch {
    // Fallback to default.
  }
  return DEFAULT_AUTOSAVE_DELAY_MS;
}

function writeLocalSettings(payload: SyncedSettingsPayload): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_STORAGE_KEY, payload.localeSetting);
    storage.setItem(LOCAL_AUTOSAVE_KEY, String(payload.autoSaveEnabled));
    storage.setItem(LOCAL_AUTOSAVE_DELAY_KEY, String(payload.autoSaveDelayMs));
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
const initialAutoSaveEnabled = readLocalAutoSaveEnabled();
const initialAutoSaveDelayMs = readLocalAutoSaveDelay();
applyDocumentLang(initialLocale);

interface SettingsStoreState {
  localeSetting: LocaleSetting;
  locale: Locale;
  autoSaveEnabled: boolean;
  autoSaveDelayMs: number;
  initialized: boolean;
  settingsOpen: boolean;
  initSettings: () => Promise<void>;
  setLocaleSetting: (setting: LocaleSetting) => Promise<void>;
  setAutoSaveEnabled: (enabled: boolean) => Promise<void>;
  setAutoSaveDelayMs: (delayMs: number) => Promise<void>;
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
  initialized: false,
  settingsOpen: false,

  initSettings: async () => {
    const store = getTauriStore();
    let localeSetting = readLocalStorageSetting();
    let autoSaveEnabled = readLocalAutoSaveEnabled();
    let autoSaveDelayMs = readLocalAutoSaveDelay();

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
      } catch {
        // Fallback to localStorage / defaults.
      }
    }

    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    writeLocalSettings({ localeSetting, autoSaveEnabled, autoSaveDelayMs });
    void syncNativeLocale(locale).catch(() => undefined);
    set({
      localeSetting,
      locale,
      autoSaveEnabled,
      autoSaveDelayMs,
      initialized: true,
    });
  },

  setLocaleSetting: async (localeSetting) => {
    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    const { autoSaveEnabled, autoSaveDelayMs } = get();
    set({ localeSetting, locale });
    await persistAndBroadcast({ localeSetting, autoSaveEnabled, autoSaveDelayMs }, locale);
  },

  setAutoSaveEnabled: async (autoSaveEnabled) => {
    const { localeSetting, locale, autoSaveDelayMs } = get();
    set({ autoSaveEnabled });
    await persistAndBroadcast({ localeSetting, autoSaveEnabled, autoSaveDelayMs }, locale);
  },

  setAutoSaveDelayMs: async (autoSaveDelayMs) => {
    const { localeSetting, locale, autoSaveEnabled } = get();
    set({ autoSaveDelayMs });
    await persistAndBroadcast({ localeSetting, autoSaveEnabled, autoSaveDelayMs }, locale);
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

    const locale = resolveLocale(localeSetting);
    applyDocumentLang(locale);
    writeLocalSettings({ localeSetting, autoSaveEnabled, autoSaveDelayMs });
    set({ localeSetting, locale, autoSaveEnabled, autoSaveDelayMs });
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
