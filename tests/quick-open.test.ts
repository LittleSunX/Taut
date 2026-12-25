import { describe, expect, it } from "vitest";
import type { FileNode } from "@/services/tauri-api";
import { useSettingsStore } from "@/stores/settingsStore";
import { collectWorkspaceFiles } from "@/utils/file-tree";
import { fuzzyMatch } from "@/utils/fuzzy-match";

describe("Quick Open fuzzy matcher, file collector & session restore settings", () => {
  it("matches subsequences and ranks boundary & exact filename hits higher", () => {
    const exact = fuzzyMatch("readme.md", "README.md");
    const nested = fuzzyMatch("readme.md", "docs/archive/old-readme-backup.md");
    expect(exact).not.toBeNull();
    expect(nested).not.toBeNull();
    expect(exact!.score).toBeGreaterThan(nested!.score);

    const pathHit = fuzzyMatch("g/arch", "guides/ARCHITECTURE.md");
    expect(pathHit).not.toBeNull();
    expect(pathHit!.indices.length).toBe(6);

    expect(fuzzyMatch("xyz", "README.md")).toBeNull();
    expect(fuzzyMatch("   ", "README.md")).toEqual({ score: 0, indices: [] });
  });

  it("collects nested workspace files with normalized relative paths", () => {
    const root: FileNode = {
      path: "D:/repo",
      name: "repo",
      isDir: true,
      children: [
        {
          path: "D:/repo/guides",
          name: "guides",
          isDir: true,
          children: [
            { path: "D:/repo/guides/ARCHITECTURE.md", name: "ARCHITECTURE.md", isDir: false },
          ],
        },
        { path: "D:/repo/README.md", name: "README.md", isDir: false },
      ],
    };

    const collected = collectWorkspaceFiles(root);
    expect(collected).toEqual([
      {
        path: "D:/repo/guides/ARCHITECTURE.md",
        name: "ARCHITECTURE.md",
        relativePath: "guides/ARCHITECTURE.md",
      },
      {
        path: "D:/repo/README.md",
        name: "README.md",
        relativePath: "README.md",
      },
    ]);
  });

  it("enables restoreLastSession by default and toggles Quick Open state cleanly", async () => {
    expect(useSettingsStore.getState().restoreLastSession).toBe(true);
    await useSettingsStore.getState().setRestoreLastSession(false);
    expect(useSettingsStore.getState().restoreLastSession).toBe(false);
    await useSettingsStore.getState().setRestoreLastSession(true);

    expect(useSettingsStore.getState().quickOpenOpen).toBe(false);
    useSettingsStore.getState().openQuickOpen();
    expect(useSettingsStore.getState().quickOpenOpen).toBe(true);
    useSettingsStore.getState().toggleQuickOpen();
    expect(useSettingsStore.getState().quickOpenOpen).toBe(false);
  });
});
