import { en, type TranslationKey, type TranslationMessages } from "./locales/en";
import { zhCN } from "./locales/zh-CN";

export type Locale = "zh-CN" | "en";
export type LocaleSetting = "system" | Locale;

export const SUPPORTED_LOCALES: readonly Locale[] = ["zh-CN", "en"] as const;

export const MESSAGES: Record<Locale, TranslationMessages> = {
  "zh-CN": zhCN,
  en,
};

export function detectSystemLocale(navigatorLang?: string): Locale {
  const raw =
    navigatorLang ??
    (typeof navigator !== "undefined" ? navigator.language || navigator.languages?.[0] : "") ??
    "";
  const normalized = raw.trim().toLowerCase();
  if (normalized.startsWith("zh")) {
    return "zh-CN";
  }
  return "en";
}

export function resolveLocale(setting: LocaleSetting, navigatorLang?: string): Locale {
  if (setting === "system") {
    return detectSystemLocale(navigatorLang);
  }
  return setting;
}

export function isValidLocaleSetting(value: unknown): value is LocaleSetting {
  return value === "system" || value === "zh-CN" || value === "en";
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = MESSAGES[locale] ?? MESSAGES.en;
  let text = dict[key] ?? MESSAGES.en[key] ?? key;

  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      text = text.replaceAll(`{${paramKey}}`, String(paramValue));
    }
  }

  return text;
}

export type { TranslationKey, TranslationMessages };
