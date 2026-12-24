import { describe, expect, it } from "vitest";
import type { FileNode } from "@/services/tauri-api";
import {
  collectAncestorFolderPaths,
  flattenFileTree,
  normalizePathForCompare,
} from "@/utils/file-tree";

describe("file-tree flattening & ancestor lookup (500+ files scale)", () => {
  it("flattens expanded branches cleanly and scales smoothly to 600+ files", () => {
    const manyFiles: FileNode[] = Array.from({ length: 600 }, (_, i) => ({
      path: `D:/repo/notes/note-${i}.md`,
      name: `note-${i}.md`,
      isDir: false,
    }));

    const root: FileNode = {
      path: "D:/repo",
      name: "repo",
      isDir: true,
      children: [
        {
          path: "D:/repo/notes",
          name: "notes",
          isDir: true,
          children: manyFiles,
        },
        {
          path: "D:/repo/README.md",
          name: "README.md",
          isDir: false,
        },
      ],
    };

    // Collapsed notes folder: only 2 top-level rows
    const collapsed = flattenFileTree(root, new Set(["D:/repo"]));
    expect(collapsed.length).toBe(2);
    expect(collapsed[0].depth).toBe(0);
    expect(collapsed[0].isExpanded).toBe(false);

    // Expanded notes folder: 2 + 600 = 602 rows with depth 1 for children
    const expanded = flattenFileTree(root, new Set(["D:/repo", "D:/repo/notes"]));
    expect(expanded.length).toBe(602);
    expect(expanded[1].depth).toBe(1);
    expect(expanded[1].node.name).toBe("note-0.md");

    // Ancestor resolution handles Windows backslash vs forward slash cleanly
    const ancestors = collectAncestorFolderPaths(root, "D:\\repo\\notes\\note-42.md");
    expect(ancestors).toEqual(["D:/repo", "D:/repo/notes"]);
    expect(normalizePathForCompare("\\\\?\\D:\\Repo\\A.md")).toBe("d:/repo/a.md");
  });
});
