import { useCallback } from "react";
import { translate, type TranslationKey } from "@/i18n";
import { useSettingsStore } from "@/stores/settingsStore";

export function useI18n() {
  const locale = useSettingsStore((s) => s.locale);
  const localeSetting = useSettingsStore((s) => s.localeSetting);
  const setLocaleSetting = useSettingsStore((s) => s.setLocaleSetting);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );

  return {
    locale,
    localeSetting,
    setLocaleSetting,
    t,
  };
}
