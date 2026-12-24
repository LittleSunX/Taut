import { describe, expect, it } from "vitest";
import { countLines, countWords } from "@/stores/editorStore";
import { extractHeadingsFromMarkdown } from "@/utils/outline";

describe("long-document performance benchmarks (3,000+ lines)", () => {
  it("extracts headings and computes word/line counts cleanly within budget", () => {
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
});
