import { describe, expect, it } from "vitest";
import { normalizeLanguageAlias } from "@/components/editor/milkdown/cmCodeBlockLoader";
import { inferImageExtension } from "@/components/editor/milkdown/imagePastePlugin";
import { applyActiveTheme, BUILTIN_THEMES } from "@/services/theme-manager";
import { useSettingsStore } from "@/stores/settingsStore";

describe("Phase 3 writing enhancements (image paste, themes, language aliases)", () => {
  it("infers safe image extensions from MIME types and filenames while rejecting non-images", () => {
    expect(inferImageExtension({ name: "", type: "image/png" })).toBe("png");
    expect(inferImageExtension({ name: "photo.jpeg", type: "image/jpeg" })).toBe("jpg");
    expect(inferImageExtension({ name: "diagram.webp", type: "" })).toBe("webp");
    expect(inferImageExtension({ name: "vector.svg", type: "image/svg+xml" })).toBe("svg");
    expect(inferImageExtension({ name: "notes.md", type: "text/markdown" })).toBeNull();
    expect(inferImageExtension({ name: "evil.html", type: "text/html" })).toBeNull();
  });

  it("normalizes common code fence language aliases", () => {
    expect(normalizeLanguageAlias("ts")).toBe("typescript");
    expect(normalizeLanguageAlias("tsx")).toBe("typescript");
    expect(normalizeLanguageAlias("rs")).toBe("rust");
    expect(normalizeLanguageAlias("py")).toBe("python");
    expect(normalizeLanguageAlias("yml")).toBe("yaml");
    expect(normalizeLanguageAlias("Mermaid")).toBe("mermaid");
  });

  it("ships 3 built-in themes and switches document data-theme cleanly", async () => {
    expect(BUILTIN_THEMES.map((t) => t.id)).toEqual(["taut-light", "taut-dark", "newsprint"]);

    await applyActiveTheme("taut-dark");
    expect(document.documentElement.dataset.theme).toBe("taut-dark");

    await applyActiveTheme("newsprint");
    expect(document.documentElement.dataset.theme).toBe("newsprint");

    await useSettingsStore.getState().setThemeId("taut-light");
    expect(useSettingsStore.getState().themeId).toBe("taut-light");
    expect(document.documentElement.dataset.theme).toBe("taut-light");
  });

  it("persists image save strategy preference in settingsStore", async () => {
    await useSettingsStore.getState().setImageSaveStrategy("same-name-assets");
    expect(useSettingsStore.getState().imageSaveStrategy).toBe("same-name-assets");

    await useSettingsStore.getState().setImageSaveStrategy("assets");
    expect(useSettingsStore.getState().imageSaveStrategy).toBe("assets");
  });
});
