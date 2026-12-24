import { describe, expect, it } from "vitest";
import { detectSystemLocale, MESSAGES, resolveLocale, SUPPORTED_LOCALES, translate } from "@/i18n";
import { useSettingsStore } from "@/stores/settingsStore";

describe("i18n core (zh-CN & en)", () => {
  it("keeps identical translation key sets across all supported locales", () => {
    const baseKeys = Object.keys(MESSAGES.en).sort();
    for (const locale of SUPPORTED_LOCALES) {
      expect(Object.keys(MESSAGES[locale]).sort()).toEqual(baseKeys);
      for (const value of Object.values(MESSAGES[locale])) {
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("detects Simplified Chinese vs English from system language strings", () => {
    expect(detectSystemLocale("zh-CN")).toBe("zh-CN");
    expect(detectSystemLocale("zh-Hans-CN")).toBe("zh-CN");
    expect(detectSystemLocale("zh")).toBe("zh-CN");
    expect(detectSystemLocale("en-US")).toBe("en");
    expect(detectSystemLocale("ja-JP")).toBe("en");
    expect(detectSystemLocale("")).toBe("en");
  });

  it("resolves explicit overrides and interpolates parameters", () => {
    expect(resolveLocale("zh-CN", "en-US")).toBe("zh-CN");
    expect(resolveLocale("en", "zh-CN")).toBe("en");
    expect(resolveLocale("system", "zh-CN")).toBe("zh-CN");

    expect(translate("zh-CN", "status.words", { count: 42 })).toBe("42 字");
    expect(translate("en", "status.words", { count: 42 })).toBe("42 words");
    expect(translate("en", "titlebar.toggleSidebar", { shortcut: "Ctrl+Shift+L" })).toBe(
      "Toggle Sidebar (Ctrl+Shift+L)",
    );
  });

  it("persists and updates locale setting in settingsStore", async () => {
    const memory = new Map<string, string>();
    const storageStub = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: (key: string) => {
        memory.delete(key);
      },
      clear: () => {
        memory.clear();
      },
      key: (index: number) => Array.from(memory.keys())[index] ?? null,
      get length() {
        return memory.size;
      },
    } as Storage;

    Object.defineProperty(window, "localStorage", {
      value: storageStub,
      configurable: true,
    });

    await useSettingsStore.getState().setLocaleSetting("zh-CN");
    expect(useSettingsStore.getState().locale).toBe("zh-CN");
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(memory.get("taut.localeSetting")).toBe("zh-CN");

    await useSettingsStore.getState().setLocaleSetting("en");
    expect(useSettingsStore.getState().locale).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(memory.get("taut.localeSetting")).toBe("en");
  });
});
