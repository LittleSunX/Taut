import { describe, expect, it } from "vitest";
import type { FileNode } from "@/services/tauri-api";
import { countLines, countWords, useEditorStore } from "@/stores/editorStore";
import { flattenFileTree } from "@/utils/file-tree";
import { extractHeadingsFromMarkdown } from "@/utils/outline";
import { findTextMatches, MAX_TEXT_MATCHES, replaceAllMatches } from "@/utils/text-search";

describe("large-data performance & stress benchmarks", () => {
  it("extracts headings and computes word/line counts cleanly on 3,500-line doc", () => {
    const section = [
      "## Section Heading",
      "",
      "这是一段包含中文与 English 混合排版的长文档测试内容，用于验证大纲提取与字数统计性能。",
      "",
      "- Item one with **bold** and `code`",
      "- Item two with *italic*",
      "",
    ].join("\n");

    // ~3,500 lines
    const largeDoc = Array.from({ length: 500 }, (_, i) =>
      section.replace("Section Heading", `Section ${i + 1}`),
    ).join("\n");

    const start = performance.now();
    const headings = extractHeadingsFromMarkdown(largeDoc);
    const words = countWords(largeDoc);
    const lines = countLines(largeDoc);
    const elapsed = performance.now() - start;

    expect(headings.length).toBe(500);
    expect(lines).toBeGreaterThan(3000);
    expect(words).toBeGreaterThan(10000);
    expect(elapsed).toBeLessThan(250);
  });

  it("handles 5MB / 100,000-line document metrics, outline, auto-source mode, and capped search within budget", () => {
    const chunk =
      [
        "### Benchmark Block",
        "A 5MB Markdown stress document with 中文段落 and English tokens 0123456789.",
        "```ts",
        "# Not a heading inside fenced code",
        "const value = 42;",
        "```",
        "Another ordinary body paragraph line for memory and speed profiling.",
        "Final line of this repeating 10-line block with searchable keyword TAUT_BENCH.",
        "",
        "",
      ].join("\n") + "\n";

    // 10,000 repeats = 100,000 lines (~3.3MB–5MB)
    const hugeDoc = chunk.repeat(10_000);
    expect(hugeDoc.length).toBeGreaterThan(2_500_000);

    const startMetrics = performance.now();
    const lines = countLines(hugeDoc);
    const words = countWords(hugeDoc);
    const headings = extractHeadingsFromMarkdown(hugeDoc);
    const metricsMs = performance.now() - startMetrics;

    expect(lines).toBeGreaterThanOrEqual(100_000);
    expect(words).toBeGreaterThan(200_000);
    expect(headings.length).toBe(10_000);
    // Allow slightly higher wall-clock headroom when V8 coverage instrumentation is active.
    const lifecycleEvent = (
      globalThis as { process?: { env?: Record<string, string | undefined> } }
    ).process?.env?.npm_lifecycle_event;
    const metricsBudgetMs = lifecycleEvent === "test:coverage" ? 1500 : 500;
    expect(metricsMs).toBeLessThan(metricsBudgetMs);

    // Loading huge document must auto-switch to Source Mode without mounting Milkdown on 100k lines
    useEditorStore.getState().setMode("wysiwyg");
    useEditorStore.getState().loadDocument({
      path: "D:/vault/huge.md",
      fileName: "huge.md",
      content: hugeDoc,
      lineEnding: "lf",
      hasBom: false,
      mtimeMs: Date.now(),
      assetToken: "tok-bench",
    });
    expect(useEditorStore.getState().mode).toBe("source");
    expect(useEditorStore.getState().autoSwitchedLargeDoc).toBe(true);

    // High-frequency single-char search must cap cleanly at MAX_TEXT_MATCHES with truncated=true
    const startSearch = performance.now();
    const searchRes = findTextMatches(hugeDoc, "a", { caseSensitive: false, useRegex: false });
    const searchMs = performance.now() - startSearch;
    expect(searchRes.error).toBeNull();
    expect(searchRes.matches.length).toBe(MAX_TEXT_MATCHES);
    expect(searchRes.truncated).toBe(true);
    expect(searchMs).toBeLessThan(300);

    // Replace all on targeted marker across 100k lines
    const replaced = replaceAllMatches(hugeDoc, "TAUT_BENCH", "TAUT_FAST", {
      caseSensitive: true,
      useRegex: false,
    });
    expect(replaced.count).toBe(10_000);
    expect(replaced.nextContent.includes("TAUT_BENCH")).toBe(false);

    // Reset store for other tests
    useEditorStore.getState().newDocument();
    useEditorStore.getState().setMode("wysiwyg");
  });

  it("flattens a 2,000-file nested workspace tree smoothly", () => {
    const dirs: FileNode[] = [];
    const expanded = new Set<string>(["/vault"]);
    for (let d = 0; d < 40; d++) {
      const dirPath = `/vault/folder_${d}`;
      expanded.add(dirPath);
      const children: FileNode[] = [];
      for (let f = 0; f < 50; f++) {
        children.push({
          path: `${dirPath}/note_${f}.md`,
          name: `note_${f}.md`,
          isDir: false,
        });
      }
      dirs.push({
        path: dirPath,
        name: `folder_${d}`,
        isDir: true,
        children,
      });
    }
    const root: FileNode = {
      path: "/vault",
      name: "vault",
      isDir: true,
      children: dirs,
    };

    const start = performance.now();
    const flat = flattenFileTree(root, expanded);
    const elapsed = performance.now() - start;

    expect(flat.length).toBe(2040);
    expect(elapsed).toBeLessThan(50);
  });
});
