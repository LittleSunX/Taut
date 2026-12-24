import { describe, expect, it } from "vitest";
import {
  createMilkdownEditor,
  roundtripMarkdown,
} from "@/components/editor/milkdown/createMilkdownEditor";

describe("Markdown Round-trip Golden Tests (@milkdown/kit)", () => {
  it("preserves YAML Frontmatter as a dedicated node instead of horizontal rules", async () => {
    const input = [
      "---",
      "title: Taut Architecture",
      "author: LittleSunX",
      "tags:",
      "  - markdown",
      "  - tauri",
      "---",
      "",
      "# Heading One",
      "",
      "Paragraph with **bold** and *italic* text.",
      "",
    ].join("\n");

    const { markdown } = await roundtripMarkdown(input);
    expect(markdown).toContain("---\ntitle: Taut Architecture");
    expect(markdown).toContain("author: LittleSunX");
    expect(markdown).toContain("  - markdown");
    expect(markdown).toContain("# Heading One");
  });

  it("renders relative images via platform taut-img URL without polluting Markdown source", async () => {
    const input = "# Images\n\n![Spike Diagram](./assets/taut-spike.svg)\n";
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => "tok-99",
      getPlatform: () => "windows",
    });

    try {
      const img = root.querySelector<HTMLImageElement>("img.taut-image");
      expect(img).not.toBeNull();
      expect(img?.getAttribute("src")).toBe(
        "http://taut-img.localhost/tok-99/assets/taut-spike.svg",
      );
      expect(img?.dataset.rawSrc).toBe("./assets/taut-spike.svg");
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { markdown } = await roundtripMarkdown(input, {
      assetToken: "tok-99",
      platform: "windows",
    });
    expect(markdown).toContain("![Spike Diagram](./assets/taut-spike.svg)");
    expect(markdown).not.toContain("taut-img.localhost");
    expect(markdown).not.toContain("taut-img://");
  });

  it("preserves GFM tables, task lists, strikethrough, code fences, and blockquotes", async () => {
    const input = [
      "# 中文文档测试",
      "",
      "> 引用段落：支持 **加粗** 与 `行内代码`。",
      "",
      "- [x] 完成 Phase 0 Spike",
      "- [ ] 完成 Phase 1 MVP",
      "",
      "删除线 ~~旧方案~~ 与 [链接](https://example.com)。",
      "",
      "```rust",
      "fn main() {",
      '    println!("Hello Taut");',
      "}",
      "```",
      "",
      "---",
      "",
      "| 列 A | 列 B |",
      "| :--- | :--- |",
      "| 轻量化 | Tauri 2.0 |",
      "",
    ].join("\n");

    const { markdown } = await roundtripMarkdown(input);
    expect(markdown).toContain("# 中文文档测试");
    expect(markdown).toContain("> 引用段落");
    expect(markdown).toContain("[x] 完成 Phase 0 Spike");
    expect(markdown).toContain("[ ] 完成 Phase 1 MVP");
    expect(markdown).toContain("~~旧方案~~");
    expect(markdown).toContain("```rust");
    expect(markdown).toContain('println!("Hello Taut");');
    expect(markdown).toContain("Tauri 2.0");
  });

  it("sanitizes dangerous raw HTML in DOM while preserving safe HTML tags and source", async () => {
    const input =
      "Press <kbd>Ctrl</kbd> + <kbd>S</kbd>.\n\n<script>window.__pwned = true;</script>\n";
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      expect(root.querySelector("script")).toBeNull();
      const kbds = root.querySelectorAll(".taut-raw-html kbd");
      expect(kbds.length).toBeGreaterThanOrEqual(2);
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { markdown } = await roundtripMarkdown(input);
    expect(markdown).toContain("<kbd>");
  });

  it("preserves inline and block KaTeX math as well as Mermaid fenced blocks on round-trip", async () => {
    const input = [
      "# Math & Mermaid",
      "",
      "Inline Einstein equation $E = mc^2$ in prose.",
      "",
      "$$",
      "\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}",
      "$$",
      "",
      "```mermaid",
      "flowchart LR",
      "  A[Editor] --> B[Rust Core]",
      "```",
      "",
    ].join("\n");

    const { markdown } = await roundtripMarkdown(input);
    expect(markdown).toContain("$E = mc^2$");
    expect(markdown).toContain("\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}");
    expect(markdown).toContain("```mermaid");
    expect(markdown).toContain("A[Editor] --> B[Rust Core]");
  });
});
