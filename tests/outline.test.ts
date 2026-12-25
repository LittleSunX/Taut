import { describe, expect, it } from "vitest";
import { extractHeadingsFromMarkdown } from "@/utils/outline";

describe("outline heading extractor", () => {
  it("skips YAML frontmatter and fenced code blocks while capturing accurate lines", () => {
    const md = [
      "---",
      "title: Ignored",
      "# not a heading",
      "---",
      "",
      "# 文档总览",
      "",
      "```bash",
      "# shell comment should be ignored",
      "```",
      "",
      "## **核心** 与 `架构` [设计](https://example.com)",
      "",
      "~~~md",
      "### inside tilde fence",
      "~~~",
      "",
      "### 第三节 ###",
    ].join("\n");

    const headings = extractHeadingsFromMarkdown(md);
    expect(headings).toEqual([
      { index: 0, level: 1, text: "文档总览", line: 6 },
      { index: 1, level: 2, text: "核心 与 架构 设计", line: 12 },
      { index: 2, level: 3, text: "第三节", line: 18 },
    ]);
  });

  it("supports CommonMark indented headings and skips math blocks and 4-backtick fences", () => {
    const md = [
      "  # Indented Heading",
      "",
      "$$",
      "# not a heading inside math",
      "$$",
      "",
      "````markdown",
      "```",
      "## still inside outer 4-backtick fence",
      "```",
      "````",
      "",
      "   ## Real Heading After Fences",
    ].join("\n");

    const headings = extractHeadingsFromMarkdown(md);
    expect(headings).toEqual([
      { index: 0, level: 1, text: "Indented Heading", line: 1 },
      { index: 1, level: 2, text: "Real Heading After Fences", line: 13 },
    ]);
  });

  it("returns empty array for documents without headings", () => {
    expect(extractHeadingsFromMarkdown("Just plain text.\nNo headings.")).toEqual([]);
    expect(extractHeadingsFromMarkdown("")).toEqual([]);
  });
});
