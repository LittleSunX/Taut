import type { LazyStore } from "@tauri-apps/plugin-store";
import { isValidLocaleSetting, type LocaleSetting } from "@/i18n";
import type {
  ImageSaveStrategy,
  PdfMarginPreset,
  PdfOrientation,
  PdfPaperSize,
} from "@/services/tauri-api";

export const ALLOWED_AUTOSAVE_DELAYS = [1000, 1500, 3000, 5000] as const;

export interface SyncedSettingsPayload {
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
  pdfPaperSize: PdfPaperSize;
  pdfOrientation: PdfOrientation;
  pdfMarginPreset: PdfMarginPreset;
  pdfPrintBackground: boolean;
  pdfShowHeaderFooter: boolean;
  pdfForceLightPaper: boolean;
}

export type SettingKey = keyof SyncedSettingsPayload;

export interface SettingFieldSpec<K extends SettingKey> {
  localKey: string;
  storeKey: K;
  defaultValue: SyncedSettingsPayload[K];
  parse: (raw: unknown) => SyncedSettingsPayload[K] | undefined;
  toLocalString: (value: SyncedSettingsPayload[K]) => string;
  toStoreValue: (value: SyncedSettingsPayload[K]) => unknown;
}

export function clampSettingNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function isValidImageStrategy(value: unknown): value is ImageSaveStrategy {
  return value === "assets" || value === "same-name-assets";
}

export function isValidPdfPaperSize(value: unknown): value is PdfPaperSize {
  return value === "a4" || value === "letter" || value === "legal";
}

export function isValidPdfOrientation(value: unknown): value is PdfOrientation {
  return value === "portrait" || value === "landscape";
}

export function isValidPdfMarginPreset(value: unknown): value is PdfMarginPreset {
  return value === "default" || value === "compact" || value === "wide" || value === "none";
}

function parseBoolean(raw: unknown): boolean | undefined {
  if (typeof raw === "boolean") return raw;
  if (raw === "true") return true;
  if (raw === "false") return false;
  return undefined;
}

function parseClampedNumber(min: number, max: number, round = true) {
  return (raw: unknown): number | undefined => {
    const num =
      typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
    if (!Number.isFinite(num) || num < min || num > max) {
      return undefined;
    }
    return round ? clampSettingNumber(num, min, max) : num;
  };
}

function parseNonEmptyString(raw: unknown): string | undefined {
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw;
  }
  return undefined;
}

function parseOptionalTrimmedString(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return undefined;
}

export const SETTING_SPECS: { [K in SettingKey]: SettingFieldSpec<K> } = {
  localeSetting: {
    localKey: "taut.localeSetting",
    storeKey: "localeSetting",
    defaultValue: "system",
    parse: (raw) => (isValidLocaleSetting(raw) ? raw : undefined),
    toLocalString: (v) => v,
    toStoreValue: (v) => v,
  },
  autoSaveEnabled: {
    localKey: "taut.autoSaveEnabled",
    storeKey: "autoSaveEnabled",
    defaultValue: false,
    parse: parseBoolean,
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  autoSaveDelayMs: {
    localKey: "taut.autoSaveDelayMs",
    storeKey: "autoSaveDelayMs",
    defaultValue: 1500,
    parse: parseClampedNumber(500, 30000, false),
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  sidebarWidth: {
    localKey: "taut.sidebarWidth",
    storeKey: "sidebarWidth",
    defaultValue: 256,
    parse: parseClampedNumber(180, 480),
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  sidebarOpen: {
    localKey: "taut.sidebarOpen",
    storeKey: "sidebarOpen",
    defaultValue: false,
    parse: parseBoolean,
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  themeId: {
    localKey: "taut.themeId",
    storeKey: "themeId",
    defaultValue: "taut-light",
    parse: parseNonEmptyString,
    toLocalString: (v) => v,
    toStoreValue: (v) => v,
  },
  imageSaveStrategy: {
    localKey: "taut.imageSaveStrategy",
    storeKey: "imageSaveStrategy",
    defaultValue: "assets",
    parse: (raw) => (isValidImageStrategy(raw) ? raw : undefined),
    toLocalString: (v) => v,
    toStoreValue: (v) => v,
  },
  editorFontSize: {
    localKey: "taut.editorFontSize",
    storeKey: "editorFontSize",
    defaultValue: 16,
    parse: parseClampedNumber(13, 22),
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  editorMaxWidth: {
    localKey: "taut.editorMaxWidth",
    storeKey: "editorMaxWidth",
    defaultValue: 780,
    parse: parseClampedNumber(600, 1100),
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  pandocPath: {
    localKey: "taut.pandocPath",
    storeKey: "pandocPath",
    defaultValue: "",
    parse: (raw) => (typeof raw === "string" ? raw : undefined),
    toLocalString: (v) => v,
    toStoreValue: (v) => v,
  },
  autoCheckUpdates: {
    localKey: "taut.autoCheckUpdates",
    storeKey: "autoCheckUpdates",
    defaultValue: true,
    parse: parseBoolean,
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  skippedUpdateVersion: {
    localKey: "taut.skippedUpdateVersion",
    storeKey: "skippedUpdateVersion",
    defaultValue: null,
    parse: parseOptionalTrimmedString,
    toLocalString: (v) => v ?? "",
    toStoreValue: (v) => v ?? "",
  },
  restoreLastSession: {
    localKey: "taut.restoreLastSession",
    storeKey: "restoreLastSession",
    defaultValue: true,
    parse: parseBoolean,
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  openFilesInNewTab: {
    localKey: "taut.openFilesInNewTab",
    storeKey: "openFilesInNewTab",
    defaultValue: true,
    parse: parseBoolean,
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  pdfPaperSize: {
    localKey: "taut.pdfPaperSize",
    storeKey: "pdfPaperSize",
    defaultValue: "a4",
    parse: (raw) => (isValidPdfPaperSize(raw) ? raw : undefined),
    toLocalString: (v) => v,
    toStoreValue: (v) => v,
  },
  pdfOrientation: {
    localKey: "taut.pdfOrientation",
    storeKey: "pdfOrientation",
    defaultValue: "portrait",
    parse: (raw) => (isValidPdfOrientation(raw) ? raw : undefined),
    toLocalString: (v) => v,
    toStoreValue: (v) => v,
  },
  pdfMarginPreset: {
    localKey: "taut.pdfMarginPreset",
    storeKey: "pdfMarginPreset",
    defaultValue: "default",
    parse: (raw) => (isValidPdfMarginPreset(raw) ? raw : undefined),
    toLocalString: (v) => v,
    toStoreValue: (v) => v,
  },
  pdfPrintBackground: {
    localKey: "taut.pdfPrintBackground",
    storeKey: "pdfPrintBackground",
    defaultValue: true,
    parse: parseBoolean,
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  pdfShowHeaderFooter: {
    localKey: "taut.pdfShowHeaderFooter",
    storeKey: "pdfShowHeaderFooter",
    defaultValue: false,
    parse: parseBoolean,
    toLocalString: String,
    toStoreValue: (v) => v,
  },
  pdfForceLightPaper: {
    localKey: "taut.pdfForceLightPaper",
    storeKey: "pdfForceLightPaper",
    defaultValue: true,
    parse: parseBoolean,
    toLocalString: String,
    toStoreValue: (v) => v,
  },
};

export const SETTING_KEYS = Object.keys(SETTING_SPECS) as SettingKey[];

export function getSafeLocalStorage(): Storage | null {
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

export function getDefaultSettings(): SyncedSettingsPayload {
  const result = {} as Record<SettingKey, unknown>;
  for (const key of SETTING_KEYS) {
    result[key] = SETTING_SPECS[key].defaultValue;
  }
  return result as unknown as SyncedSettingsPayload;
}

export function readLocalSettings(): SyncedSettingsPayload {
  const storage = getSafeLocalStorage();
  const result = getDefaultSettings();
  if (!storage) return result;

  const target = result as unknown as Record<SettingKey, unknown>;
  for (const key of SETTING_KEYS) {
    const spec = SETTING_SPECS[key];
    try {
      const raw = storage.getItem(spec.localKey);
      if (raw !== null) {
        const parsed = spec.parse(raw);
        if (parsed !== undefined) {
          target[key] = parsed;
        }
      }
    } catch {
      // Fallback to default on read errors.
    }
  }
  return result;
}

export function writeLocalSettings(payload: SyncedSettingsPayload): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    for (const key of SETTING_KEYS) {
      const spec = SETTING_SPECS[key] as SettingFieldSpec<typeof key>;
      storage.setItem(spec.localKey, spec.toLocalString(payload[key] as never));
    }
  } catch {
    // Ignore storage write errors.
  }
}

export async function readTauriStoreSettings(
  store: LazyStore,
  fallback: SyncedSettingsPayload,
): Promise<SyncedSettingsPayload> {
  const next = { ...fallback };
  const target = next as unknown as Record<SettingKey, unknown>;
  try {
    for (const key of SETTING_KEYS) {
      const spec = SETTING_SPECS[key];
      const stored = await store.get<unknown>(spec.storeKey);
      const parsed = spec.parse(stored);
      if (parsed !== undefined) {
        target[key] = parsed;
      }
    }
  } catch {
    // Fallback to localStorage / defaults.
  }
  return next;
}

export async function writeTauriStoreSettings(
  store: LazyStore,
  payload: SyncedSettingsPayload,
): Promise<void> {
  for (const key of SETTING_KEYS) {
    const spec = SETTING_SPECS[key] as SettingFieldSpec<typeof key>;
    await store.set(spec.storeKey, spec.toStoreValue(payload[key] as never));
  }
  await store.save();
}

export function mergeSettingsPatch(
  current: SyncedSettingsPayload,
  patch: Partial<Record<SettingKey, unknown>>,
): SyncedSettingsPayload {
  const next = { ...current };
  const target = next as unknown as Record<SettingKey, unknown>;
  for (const key of SETTING_KEYS) {
    if (key in patch) {
      const parsed = SETTING_SPECS[key].parse(patch[key]);
      if (parsed !== undefined) {
        target[key] = parsed;
      }
    }
  }
  return next;
}

export function parseLocalStorageEventPatch(
  storageKey: string | null,
  newValue: string | null,
): Partial<SyncedSettingsPayload> | null {
  if (!storageKey) return null;
  for (const key of SETTING_KEYS) {
    const spec = SETTING_SPECS[key];
    if (spec.localKey === storageKey) {
      const parsed = spec.parse(newValue);
      if (parsed !== undefined) {
        return { [key]: parsed } as Partial<SyncedSettingsPayload>;
      }
      return null;
    }
  }
  return null;
}
