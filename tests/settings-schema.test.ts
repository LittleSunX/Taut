import { describe, expect, it } from "vitest";
import {
  getDefaultSettings,
  mergeSettingsPatch,
  parseLocalStorageEventPatch,
} from "@/stores/settings-schema";
import { createBlankTab, pushClosedTabRecord, reorderTabList } from "@/stores/tab-helpers";

describe("Declarative settings schema & pure tab helpers", () => {
  it("merges valid external settings patches while ignoring malformed or out-of-range values", () => {
    const base = getDefaultSettings();
    const merged = mergeSettingsPatch(base, {
      localeSetting: "zh-CN",
      editorFontSize: 20,
      editorMaxWidth: 99999, // out of range -> ignored
      sidebarWidth: 50, // below min 180 -> ignored
      imageSaveStrategy: "same-name-assets",
      skippedUpdateVersion: "  0.1.2  ",
      autoSaveEnabled: true,
    });

    expect(merged.localeSetting).toBe("zh-CN");
    expect(merged.editorFontSize).toBe(20);
    expect(merged.editorMaxWidth).toBe(base.editorMaxWidth);
    expect(merged.sidebarWidth).toBe(base.sidebarWidth);
    expect(merged.imageSaveStrategy).toBe("same-name-assets");
    expect(merged.skippedUpdateVersion).toBe("0.1.2");
    expect(merged.autoSaveEnabled).toBe(true);

    const clearedSkip = mergeSettingsPatch(merged, { skippedUpdateVersion: "   " });
    expect(clearedSkip.skippedUpdateVersion).toBeNull();
  });

  it("parses storage event updates cleanly for known keys and ignores unknown keys", () => {
    expect(parseLocalStorageEventPatch("taut.themeId", "taut-dark")).toEqual({
      themeId: "taut-dark",
    });
    expect(parseLocalStorageEventPatch("taut.autoSaveEnabled", "true")).toEqual({
      autoSaveEnabled: true,
    });
    expect(parseLocalStorageEventPatch("taut.editorFontSize", "999")).toBeNull();
    expect(parseLocalStorageEventPatch("unrelated.key", "123")).toBeNull();
  });

  it("reorders tabs immutably and caps closed-tab history cleanly", () => {
    const a = createBlankTab("lf");
    const b = createBlankTab("lf");
    const c = createBlankTab("lf");
    const reordered = reorderTabList([a, b, c], c.id, a.id);
    expect(reordered.map((t) => t.id)).toEqual([c.id, a.id, b.id]);

    // Empty untitled tab is not pushed to closed history
    expect(pushClosedTabRecord([], a)).toEqual([]);

    const nonEmpty = { ...b, content: "Hello" };
    const closed = pushClosedTabRecord([], nonEmpty);
    expect(closed.length).toBe(1);
    expect(closed[0].content).toBe("Hello");
  });
});
