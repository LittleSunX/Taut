import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { LazyStore } from "@tauri-apps/plugin-store";
import { create } from "zustand";
import { isValidLocaleSetting, resolveLocale, type Locale, type LocaleSetting } from "@/i18n";
import { isTauriRuntime, syncNativeLocale } from "@/services/tauri-api";

const LOCAL_STORAGE_KEY = "taut.localeSetting";
const STORE_FILE = "settings.json";
const STORE_LOCALE_KEY = "localeSetting";
const LOCALE_CHANGED_EVENT = "settings:locale-changed";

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
  if (!storage) {
    return "system";
  }
  try {
    const saved = storage.getItem(LOCAL_STORAGE_KEY);
    if (isValidLocaleSetting(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage read errors in restricted environments.
  }
  return "system";
}

function writeLocalStorageSetting(setting: LocaleSetting): void {
  const storage = getSafeLocalStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(LOCAL_STORAGE_KEY, setting);
  } catch {
    // Ignore storage write errors.
  }
}

function applyDocumentLang(locale: Locale): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
  }
}

const initialSetting = readLocalStorageSetting();
const initialLocale = resolveLocale(initialSetting);
applyDocumentLang(initialLocale);

interface SettingsStoreState {
  localeSetting: LocaleSetting;
  locale: Locale;
  initialized: boolean;
  settingsOpen: boolean;
  initSettings: () => Promise<void>;
  setLocaleSetting: (setting: LocaleSetting) => Promise<void>;
  applyExternalLocaleSetting: (setting: LocaleSetting) => void;
  openSettings: () => void;
  closeSettings: () => void;
  toggleSettings: () => void;
}

export const useSettingsStore = create<SettingsStoreState>((set) => ({
  localeSetting: initialSetting,
  locale: initialLocale,
  initialized: false,
  settingsOpen: false,

  initSettings: async () => {
    const store = getTauriStore();
    let setting = readLocalStorageSetting();

    if (store) {
      try {
        const stored = await store.get<unknown>(STORE_LOCALE_KEY);
        if (isValidLocaleSetting(stored)) {
          setting = stored;
          writeLocalStorageSetting(setting);
        }
      } catch {
        // Fallback to localStorage / system default.
      }
    }

    const locale = resolveLocale(setting);
    applyDocumentLang(locale);
    void syncNativeLocale(locale).catch(() => undefined);
    set({ localeSetting: setting, locale, initialized: true });
  },

  setLocaleSetting: async (setting) => {
    const locale = resolveLocale(setting);
    applyDocumentLang(locale);
    writeLocalStorageSetting(setting);
    set({ localeSetting: setting, locale });

    const store = getTauriStore();
    if (store) {
      try {
        await store.set(STORE_LOCALE_KEY, setting);
        await store.save();
      } catch {
        // Keep localStorage copy even if store persistence fails.
      }
      await emit(LOCALE_CHANGED_EVENT, setting).catch(() => undefined);
      await syncNativeLocale(locale).catch(() => undefined);
    }
  },

  applyExternalLocaleSetting: (setting) => {
    const locale = resolveLocale(setting);
    applyDocumentLang(locale);
    writeLocalStorageSetting(setting);
    set({ localeSetting: setting, locale });
  },

  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
  toggleSettings: () => set((state) => ({ settingsOpen: !state.settingsOpen })),
}));

export async function subscribeLocaleChanges(
  handler: (setting: LocaleSetting) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCAL_STORAGE_KEY && isValidLocaleSetting(event.newValue)) {
        handler(event.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }

  return listen<unknown>(LOCALE_CHANGED_EVENT, (event) => {
    if (isValidLocaleSetting(event.payload)) {
      handler(event.payload);
    }
  });
}
