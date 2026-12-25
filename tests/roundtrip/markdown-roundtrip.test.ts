import { editorViewCtx } from "@milkdown/kit/core";
import { getMarkdown } from "@milkdown/kit/utils";
import { describe, expect, it } from "vitest";
import {
  createMilkdownEditor,
  roundtripMarkdown,
} from "@/components/editor/milkdown/createMilkdownEditor";
import {
  isLikelyCurrencyProse,
  isSafeInlineMathExpression,
} from "@/components/editor/milkdown/mathPlugin";
import { extractHeadingsFromMarkdown } from "@/utils/outline";

async function doubleRoundtrip(input: string) {
  const pass1 = (await roundtripMarkdown(input)).markdown;
  const pass2 = (await roundtripMarkdown(pass1)).markdown;
  return { pass1, pass2 };
}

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

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("---\ntitle: Taut Architecture");
    expect(pass1).toContain("author: LittleSunX");
    expect(pass1).toContain("  - markdown");
    expect(pass1).toContain("# Heading One");
    expect(pass2).toBe(pass1);
  });

  it("preserves complex multiline YAML Frontmatter alongside later horizontal rules", async () => {
    const input = [
      "---",
      'title: "Release: v0.1.0 — Notes"',
      "description: |",
      "  First summary line",
      "  Second summary line",
      "meta:",
      "  draft: false",
      "  order: 2",
      "---",
      "",
      "# Overview",
      "",
      "Section one.",
      "",
      "---",
      "",
      "Section two.",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain('title: "Release: v0.1.0 — Notes"');
    expect(pass1).toContain("description: |\n  First summary line\n  Second summary line");
    expect(pass1).toContain("  draft: false");
    expect(pass1).toContain("\n---\n\nSection two.");
    expect(pass2).toBe(pass1);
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

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("![Spike Diagram](./assets/taut-spike.svg)");
    expect(pass1).not.toContain("taut-img.localhost");
    expect(pass1).not.toContain("taut-img://");
    expect(pass2).toBe(pass1);
  });

  it("preserves relative images with spaces, CJK names, parentheses, and titles", async () => {
    const input = [
      "# Image Paths",
      "",
      '![中文截图](<./assets/截图 01 (final).png> "图注 Title")',
      "",
      "![Encoded](./assets/%E6%B5%8B%E8%AF%95%2002.png)",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("截图 01 (final).png");
    expect(pass1).toContain("图注 Title");
    expect(pass1).toContain("./assets/%E6%B5%8B%E8%AF%95%2002.png");
    expect(pass1).not.toContain("taut-img");
    expect(pass2).toBe(pass1);
  });

  it("preserves GFM tables, task lists, strikethrough, code fences, and blockquotes", async () => {
    const input = [
      "# 中文文档测试",
      "",
      "> 引用段落：支持 **加粗** 与 `行内代码`。",
      "",
      "- [x] 完成基础架构",
      "- [ ] 完成回归验证",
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

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("# 中文文档测试");
    expect(pass1).toContain("> 引用段落");
    expect(pass1).toContain("[x] 完成基础架构");
    expect(pass1).toContain("[ ] 完成回归验证");
    expect(pass1).toContain("~~旧方案~~");
    expect(pass1).toContain("```rust");
    expect(pass1).toContain('println!("Hello Taut");');
    expect(pass1).toContain("Tauri 2.0");
    expect(pass2).toBe(pass1);
  });

  it("preserves complex GFM tables with alignments, escaped pipes, inline code, links, and empty cells", async () => {
    const input = [
      "| Left | Center | Right |",
      "| :--- | :---: | ---: |",
      "| `a \\| b` | **bold** & *italic* | 100 |",
      "| [Docs](https://example.com) |  | A \\| B |",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    // Alignment markers must survive
    expect(pass1).toMatch(/\|[\s-]*:[-]+[\s-]*\|[\s-]*:[-]+:[\s-]*\|[\s-]*[-]+:[\s-]*\|/);
    // Escaped pipe and inline code must not split columns
    expect(pass1).toContain("a \\| b");
    expect(pass1).toContain("A \\| B");
    expect(pass1).toContain("[Docs](https://example.com)");
    expect(pass1).toContain("**bold**");
    expect(pass1).toContain("*italic*");
    expect(pass2).toBe(pass1);
  });

  it("preserves 3-level nested lists, nested task lists, and code blocks / blockquotes inside list items", async () => {
    const input = [
      "1. First ordered item",
      "",
      "   ```ts",
      "   const nested = true;",
      "   ```",
      "",
      "   > Quote inside ordered list item",
      "",
      "2. Second ordered item",
      "   - Nested bullet level 2",
      "     - [x] Deep task done level 3",
      "     - [ ] Deep task todo level 3",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("1. First ordered item");
    expect(pass1).toContain("const nested = true;");
    expect(pass1).toContain("Quote inside ordered list item");
    expect(pass1).toContain("2. Second ordered item");
    expect(pass1).toContain("[x] Deep task done level 3");
    expect(pass1).toContain("[ ] Deep task todo level 3");
    expect(pass2).toBe(pass1);
  });

  it("does not misparse currency dollar amounts as inline math while preserving real LaTeX math", async () => {
    const input = [
      "# Pricing & Formulas",
      "",
      "Standard plan costs $100/year and Pro plan costs $200/year.",
      "",
      "Single price $49.99 is also prose, and escaped \\$50 stays literal.",
      "",
      "Inline math $E = mc^2$ and $\\alpha + \\beta = \\gamma$ render cleanly.",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const mathNodes = root.querySelectorAll('[data-type="math_inline"]');
      // Only the 2 real formulas ($E = mc^2$ and $\alpha + \beta = \gamma$) should be math nodes,
      // NOT "$100/year and Pro plan costs $".
      expect(mathNodes.length).toBe(2);
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("$100/year");
    expect(pass1).toContain("$200/year");
    expect(pass1).toContain("$49.99");
    expect(pass1).toContain("$E = mc^2$");
    expect(pass1).toContain("$\\alpha + \\beta = \\gamma$");
    expect(pass2).toBe(pass1);
  });

  it("preserves inline and complex multiline display KaTeX math as well as Mermaid blocks", async () => {
    const input = [
      "# Math & Mermaid",
      "",
      "Inline Einstein equation $E = mc^2$ in prose.",
      "",
      "$$",
      "\\begin{aligned}",
      "f(x) &= \\int_0^\\infty e^{-x^2} dx \\\\",
      "     &= \\frac{\\sqrt{\\pi}}{2}",
      "\\end{aligned}",
      "$$",
      "",
      "```mermaid",
      "flowchart LR",
      "  A[Editor] --> B[Rust Core]",
      "```",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("$E = mc^2$");
    expect(pass1).toContain("\\begin{aligned}");
    expect(pass1).toContain("f(x) &= \\int_0^\\infty e^{-x^2} dx \\\\");
    expect(pass1).toContain("\\end{aligned}");
    expect(pass1).toContain("```mermaid");
    expect(pass1).toContain("A[Editor] --> B[Rust Core]");
    expect(pass2).toBe(pass1);
  });

  it("preserves fenced code blocks containing triple backticks and empty code blocks", async () => {
    const input = [
      "# Code Fences",
      "",
      "````markdown",
      "```js",
      "console.log('nested fence');",
      "```",
      "````",
      "",
      "```json",
      "",
      "```",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("````markdown");
    expect(pass1).toContain("```js\nconsole.log('nested fence');\n```");
    expect(pass1).toContain("```json");
    expect(pass2).toBe(pass1);
  });

  it("sanitizes dangerous raw HTML in DOM while preserving safe HTML tags, comments, and details blocks", async () => {
    const input = [
      "Press <kbd>Ctrl</kbd> + <kbd>S</kbd>, H<sub>2</sub>O, X<sup>2</sup>, <u>underline</u>.",
      "",
      "<!-- author note -->",
      "",
      "<details>",
      "<summary>点击展开详情</summary>",
      "",
      "折叠块内部的 **Markdown** 段落。",
      "",
      "</details>",
      "",
      "<script>window.__pwned = true;</script>",
      "",
      '<img src="x" onerror="alert(1)" alt="unsafe" />',
      "",
    ].join("\n");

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
      const imgsWithOnerror = root.querySelectorAll("img[onerror]");
      expect(imgsWithOnerror.length).toBe(0);
      const kbds = root.querySelectorAll(".taut-raw-html kbd");
      expect(kbds.length).toBeGreaterThanOrEqual(2);
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("<kbd>Ctrl</kbd>");
    expect(pass1).toContain("<sub>2</sub>");
    expect(pass1).toContain("<sup>2</sup>");
    expect(pass1).toContain("<u>underline</u>");
    expect(pass1).toContain("<!-- author note -->");
    expect(pass1).toContain("<details>");
    expect(pass1).toContain("<summary>点击展开详情</summary>");
    expect(pass1).toContain("</details>");
    expect(pass2).toBe(pass1);
  });

  it("preserves inline links with titles, anchor links, autolinks, and link targets from reference links", async () => {
    const input = [
      'Visit [Taut Docs](https://example.com/docs "Documentation") or [jump](#section-2).',
      "",
      "Bare URL: https://example.com/auto and angle <https://example.com/angle>.",
      "",
      "Reference link: [Official Guide][guide-ref].",
      "",
      '[guide-ref]: https://example.com/guide "Guide Title"',
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain('[Taut Docs](https://example.com/docs "Documentation")');
    expect(pass1).toContain("[jump](#section-2)");
    expect(pass1).toContain("https://example.com/auto");
    expect(pass1).toContain("https://example.com/angle");
    expect(pass1).toContain("Official Guide");
    expect(pass1).toContain("https://example.com/guide");
    expect(pass2).toBe(pass1);
  });

  it("preserves nested blockquotes, backslash escapes, inline code with backticks, and CJK emphasis", async () => {
    const input = [
      "> Level 1",
      ">",
      "> > Level 2",
      "> >",
      "> > > Level 3",
      "",
      "Escaped syntax: \\*not italic\\*, \\# not heading, \\[not link\\].",
      "",
      "Inline code with backtick: `` `code` `` and ***bold italic*** and ~~**struck bold**~~.",
      "",
      "中文语境下的**加粗强调**、*斜体*与「标点」（括号）无缝共存。",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("> Level 1");
    expect(pass1).toContain("> > Level 2");
    expect(pass1).toContain("> > > Level 3");
    expect(pass1).toContain("\\*not italic\\*");
    expect(pass1).toContain("\\[not link\\]");
    expect(pass1).toContain("`` `code` ``");
    expect(pass1).toContain("中文语境下的**加粗强调**");
    expect(pass2).toBe(pass1);
  });

  it("keeps untouched complex sections intact when editing a single paragraph in WYSIWYG", async () => {
    const input = [
      "---",
      "title: Partial Edit Test",
      "---",
      "",
      "# Section One",
      "",
      "Original paragraph text.",
      "",
      "| Key | Value |",
      "| :--- | ---: |",
      "| Mode | Safe |",
      "",
      "$$",
      "a^2 + b^2 = c^2",
      "$$",
      "",
      "```rust",
      "let x = 42;",
      "```",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const view = editor.ctx.get(editorViewCtx);
      // Locate "Original paragraph text." and append " Updated."
      let targetPos = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text?.includes("Original paragraph text.")) {
          targetPos = pos + node.text.length;
          return false;
        }
        return true;
      });
      expect(targetPos).toBeGreaterThan(0);
      view.dispatch(view.state.tr.insertText(" Updated.", targetPos));

      const afterEdit = editor.action(getMarkdown());
      expect(afterEdit).toContain("Original paragraph text. Updated.");
      expect(afterEdit).toContain("title: Partial Edit Test");
      expect(afterEdit).toContain("| Mode | Safe |");
      expect(afterEdit).toContain("a^2 + b^2 = c^2");
      expect(afterEdit).toContain("```rust\nlet x = 42;\n```");

      // Reloading the serialized output must remain idempotent
      const { markdown: pass2 } = await roundtripMarkdown(afterEdit);
      expect(pass2).toBe(afterEdit);
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("preserves ordered list custom start numbers, hard line breaks, and indented code blocks", async () => {
    const input = [
      "5. Fifth item",
      "6. Sixth item",
      "",
      "Line one with hard break\\",
      "Line two after break.",
      "",
      "    const indentedCode = 1;",
      "    const line2 = 2;",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("5. Fifth item");
    expect(pass1).toContain("Line one with hard break");
    expect(pass1).toContain("Line two after break.");
    expect(pass1).toContain("const indentedCode = 1;");
    expect(pass2).toBe(pass1);
  });

  it("preserves single-line display math, code blocks with meta info strings, and 1-column tables", async () => {
    const input = [
      "$$E = mc^2$$",
      "",
      '```ts title="app.ts"',
      "export const version = 1;",
      "```",
      "",
      "| Single Column |",
      "| :---: |",
      "| Only cell |",
      "",
    ].join("\n");

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("E = mc^2");
    expect(pass1).toContain("export const version = 1;");
    expect(pass1).toContain("Single Column");
    expect(pass1).toContain("Only cell");
    expect(pass2).toBe(pass1);
  });

  it("preserves table alignments, escaped pipes, and formatting even after editing a table cell", async () => {
    const input = [
      "| Left | Center | Right |",
      "| :--- | :---: | ---: |",
      "| `a \\| b` | Original | 100 |",
      "| A \\| B |  | 200 |",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const view = editor.ctx.get(editorViewCtx);
      let targetPos = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text === "Original") {
          targetPos = pos + node.text.length;
          return false;
        }
        return true;
      });
      expect(targetPos).toBeGreaterThan(0);
      view.dispatch(view.state.tr.insertText(" Edited", targetPos));

      const afterEdit = editor.action(getMarkdown());
      expect(afterEdit).toContain("Original Edited");
      expect(afterEdit).toMatch(/\|[\s-]*:[-]+[\s-]*\|[\s-]*:[-]+:[\s-]*\|[\s-]*[-]+:[\s-]*\|/);
      expect(afterEdit).toContain("A \\| B");

      const { markdown: pass2 } = await roundtripMarkdown(afterEdit);
      expect(pass2).toBe(afterEdit);
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("preserves custom ordered list start numbers and code block meta info after editing them", async () => {
    const input = [
      "5. Fifth item",
      "6. Sixth item",
      "",
      '```ts title="app.ts"',
      "const version = 1;",
      "```",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const view = editor.ctx.get(editorViewCtx);
      // Edit list item text
      let listPos = -1;
      let codePos = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text?.includes("Fifth item")) {
          listPos = pos + node.text.length;
        }
        if (node.isText && node.text?.includes("const version = 1;")) {
          codePos = pos + node.text.length;
        }
        return true;
      });
      expect(listPos).toBeGreaterThan(0);
      expect(codePos).toBeGreaterThan(0);

      view.dispatch(view.state.tr.insertText("!", codePos));
      view.dispatch(view.state.tr.insertText(" updated", listPos));

      const afterEdit = editor.action(getMarkdown());
      expect(afterEdit).toContain("5. Fifth item updated");
      expect(afterEdit).toContain('```ts title="app.ts"');
      expect(afterEdit).toContain("const version = 1;!");

      const { markdown: pass2 } = await roundtripMarkdown(afterEdit);
      expect(pass2).toBe(afterEdit);
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("keeps currency dollars unescaped and uncorrupted when editing a paragraph containing prices and math", async () => {
    const input = [
      "Standard plan costs $100/year and Pro costs $200/year, while $E = mc^2$ is math.",
      "",
      "中文语境：预算$100到$200，公式$x_1 + y_2 = z_3$也正常。",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const mathNodes = root.querySelectorAll('[data-type="math_inline"]');
      expect(mathNodes.length).toBe(2);

      const view = editor.ctx.get(editorViewCtx);
      let posEnd = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text?.includes("is math.")) {
          posEnd = pos + node.text.length;
          return false;
        }
        return true;
      });
      expect(posEnd).toBeGreaterThan(0);
      view.dispatch(view.state.tr.insertText(" Verified.", posEnd));

      const afterEdit = editor.action(getMarkdown());
      expect(afterEdit).toContain("$100/year");
      expect(afterEdit).toContain("$200/year");
      expect(afterEdit).not.toContain("\\$100");
      expect(afterEdit).toContain("$E = mc^2$");
      expect(afterEdit).toContain("Verified.");
      expect(afterEdit).toContain("$x_1 + y_2 = z_3$");

      const { markdown: pass2 } = await roundtripMarkdown(afterEdit);
      expect(pass2).toBe(afterEdit);
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("handles tricky inline math & currency boundaries (ranges, escaped dollars, LaTeX text, multiline)", async () => {
    // Unit-level boundary assertions used by both micromark tokenizer & live input rule
    expect(isLikelyCurrencyProse("200，公式")).toBe(true);
    expect(isLikelyCurrencyProse("100-")).toBe(true);
    expect(isLikelyCurrencyProse("100/year and Pro")).toBe(true);
    expect(isSafeInlineMathExpression(" 100 ")).toBe(false);
    expect(isSafeInlineMathExpression("100 and ")).toBe(false);
    expect(isSafeInlineMathExpression("x\\")).toBe(false);

    expect(isSafeInlineMathExpression("E = mc^2")).toBe(true);
    expect(isSafeInlineMathExpression("2 + 2 = 4")).toBe(true);
    expect(isSafeInlineMathExpression("10^{-5}")).toBe(true);
    expect(isSafeInlineMathExpression("10 \\text{元} + 20 \\text{元} = 30 \\text{元}")).toBe(true);
    expect(isSafeInlineMathExpression("\\$100 + x")).toBe(true);

    const input = [
      "Range $100-$200 and $ 50 $ stay plain text.",
      "",
      "Line one has $100",
      "Line two has $200",
      "",
      "Real formulas: $2 + 2 = 4$, $10 \\text{元} + 20 \\text{元}$, $\\$100 + x$, and $\\alpha \\\\$.",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const mathNodes = root.querySelectorAll('[data-type="math_inline"]');
      expect(mathNodes.length).toBe(4);
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("$100-$200");
    expect(pass1).toContain("$ 50 $");
    expect(pass1).toContain("$2 + 2 = 4$");
    expect(pass2).toBe(pass1);
  });

  it("preserves code block meta info when changing language and across repeated WYSIWYG/Source switches", async () => {
    const initial = [
      "---",
      "title: Mode Switch Fidelity",
      "---",
      "",
      "# Notes",
      "",
      "Price is $100 and $200; equation is $a^2 + b^2 = c^2$.",
      "",
      '```js title="demo.ts" {1,2}',
      "export const n = 1;",
      "```",
      "",
    ].join("\n");

    // Step 1: Load in WYSIWYG and switch code block language from js -> ts
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const editor1 = await createMilkdownEditor({
      root: root1,
      defaultValue: initial,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    let afterWysiwygEdit = "";
    try {
      const view = editor1.ctx.get(editorViewCtx);
      let codeBlockPos = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.type.name === "code_block") {
          codeBlockPos = pos;
          return false;
        }
        return true;
      });
      expect(codeBlockPos).toBeGreaterThanOrEqual(0);
      const codeNode = view.state.doc.nodeAt(codeBlockPos);
      expect(codeNode?.attrs.meta).toBe('title="demo.ts" {1,2}');
      view.dispatch(
        view.state.tr.setNodeMarkup(codeBlockPos, undefined, {
          ...codeNode?.attrs,
          language: "ts",
        }),
      );
      afterWysiwygEdit = editor1.action(getMarkdown());
    } finally {
      await editor1.destroy();
      root1.remove();
    }

    expect(afterWysiwygEdit).toContain('```ts title="demo.ts" {1,2}');
    expect(afterWysiwygEdit).toContain("$100 and $200");
    expect(afterWysiwygEdit).toContain("$a^2 + b^2 = c^2$");

    // Step 2: Simulate Source mode edit -> reload WYSIWYG -> serialize twice
    const afterSourceEdit = `${afterWysiwygEdit}\nAdded in source mode.\n`;
    const { pass1, pass2 } = await doubleRoundtrip(afterSourceEdit);
    expect(pass1).toContain('```ts title="demo.ts" {1,2}');
    expect(pass1).toContain("Added in source mode.");
    expect(pass1).toContain("title: Mode Switch Fidelity");
    expect(pass2).toBe(pass1);
  });

  it("handles empty, single-line, and large multi-section CJK/technical documents idempotently", async () => {
    expect((await roundtripMarkdown("")).markdown).toBe("");
    expect((await roundtripMarkdown("# Only Heading\n")).markdown.trim()).toBe("# Only Heading");

    const sections: string[] = ["# 大文档往返稳定性测试", ""];
    for (let i = 1; i <= 40; i += 1) {
      sections.push(
        `## 第 ${i} 节：架构与测试`,
        "",
        `这是第 ${i} 节正文，价格 $100 与 $200 不应被误判为公式，而 $x_${i} + y_${i}$ 是合法公式。`,
        "",
        "| 指标 | 数值 |",
        "| :--- | ---: |",
        `| 吞吐 | ${i * 100} |`,
        "",
        "```ts",
        `export const section${i} = ${i};`,
        "```",
        "",
      );
    }
    const largeDoc = sections.join("\n");
    expect(largeDoc.length).toBeGreaterThan(5000);

    const { pass1, pass2 } = await doubleRoundtrip(largeDoc);
    expect(extractHeadingsFromMarkdown(pass1).length).toBe(41);
    expect(pass1).toContain("export const section40 = 40;");
    expect(pass1).toContain("$100");
    expect(pass1).toContain("$200");
    expect(pass2).toBe(pass1);
  });

  it("preserves inline highlight (==text==) idempotently without misparsing == spacing or ===", async () => {
    const input = [
      "# Highlight Syntax",
      "",
      "Mark ==important phrase== and中文==高亮（测试）==文本 and ==**bold highlight**==.",
      "",
      "Keep comparisons untouched: a == b, x === y, and == spaced ==.",
      "",
      "Inline code `==not highlight==` stays code.",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const marks = root.querySelectorAll("mark.taut-highlight");
      expect(marks.length).toBe(3);
      expect(marks[0]?.textContent).toBe("important phrase");
      expect(marks[1]?.textContent).toBe("高亮（测试）");
      expect(marks[2]?.textContent).toBe("bold highlight");
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("==important phrase==");
    expect(pass1).toContain("==高亮（测试）==");
    expect(pass1).toContain("==**bold highlight**==");
    expect(pass1).toContain("a == b");
    expect(pass1).toContain("x === y");
    expect(pass1).toContain("`==not highlight==`");
    expect(pass2).toBe(pass1);
  });

  it("renders GitHub Callouts with semantic decorations while keeping pure blockquote Markdown", async () => {
    const input = [
      "> [!NOTE]",
      "> Helpful background context.",
      "",
      "> [!TIP]",
      "> Try pressing `Ctrl+E` for Quick Open.",
      "",
      "> [!IMPORTANT]",
      "> Key requirement to follow.",
      "",
      "> [!WARNING]",
      "> Urgent warning before running migrations.",
      "",
      "> [!CAUTION]",
      "> Destructive action ahead.",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      expect(root.querySelector("blockquote.taut-callout-note")).not.toBeNull();
      expect(root.querySelector("blockquote.taut-callout-tip")).not.toBeNull();
      expect(root.querySelector("blockquote.taut-callout-important")).not.toBeNull();
      expect(root.querySelector("blockquote.taut-callout-warning")).not.toBeNull();
      expect(root.querySelector("blockquote.taut-callout-caution")).not.toBeNull();
      expect(root.querySelectorAll(".taut-callout-title").length).toBe(5);
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("[!NOTE]");
    expect(pass1).toContain("[!TIP]");
    expect(pass1).toContain("[!IMPORTANT]");
    expect(pass1).toContain("[!WARNING]");
    expect(pass1).toContain("[!CAUTION]");
    expect(pass2).toBe(pass1);
  });

  it("preserves GFM footnotes (references and definitions) cleanly across roundtrips", async () => {
    const input = [
      "# Footnotes",
      "",
      "Taut uses Tauri 2.0[^1] and Milkdown[^milkdown].",
      "",
      "[^1]: Lightweight desktop shell powered by Rust.",
      "",
      "[^milkdown]: ProseMirror-based Markdown editor framework.",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      expect(root.querySelectorAll('sup[data-type="footnote_reference"]').length).toBe(2);
      expect(root.querySelectorAll('dl[data-type="footnote_definition"]').length).toBe(2);
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("[^1]");
    expect(pass1).toContain("[^milkdown]");
    expect(pass1).toContain("[^1]: Lightweight desktop shell powered by Rust.");
    expect(pass1).toContain("[^milkdown]: ProseMirror-based Markdown editor framework.");
    expect(pass2).toBe(pass1);
  });

  it("renders [TOC] as a live clickable table of contents and preserves literal [TOC] on roundtrip", async () => {
    const input = [
      "# Architecture Guide",
      "",
      "[TOC]",
      "",
      "## Overview",
      "",
      "### Security Model",
      "",
      "## Export Pipeline",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const tocNav = root.querySelector('nav.taut-toc[data-type="toc"]');
      expect(tocNav).not.toBeNull();
      const links = Array.from(tocNav?.querySelectorAll(".taut-toc-link") ?? []).map(
        (el) => el.textContent,
      );
      expect(links).toEqual([
        "Architecture Guide",
        "Overview",
        "Security Model",
        "Export Pipeline",
      ]);
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain("[TOC]");
    expect(pass1).not.toContain("\\[TOC]");
    expect(pass2).toBe(pass1);
  });

  it("resolves local relative images and <picture><source srcset> inside raw HTML blocks without polluting Markdown", async () => {
    const input = [
      '<p align="center">',
      '  <img src="src-tauri/icons/128x128@2x.png" alt="Taut Logo" width="88" height="88" />',
      "</p>",
      "",
      '<p align="center">',
      '  <a href="https://example.com"><img src="https://img.shields.io/badge/Tauri-2.0-blue.svg" alt="Tauri" /></a>',
      '  <img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License" />',
      "</p>",
      "",
      '<p align="center">',
      "  <picture>",
      '    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/taut-dark-zh.png" />',
      '    <img alt="Preview" src="assets/screenshots/taut-light-zh.png" width="900" />',
      "  </picture>",
      "</p>",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => "tok-42",
      getPlatform: () => "windows",
    });

    try {
      const htmlBlocks = root.querySelectorAll(".taut-raw-html-block");
      expect(htmlBlocks.length).toBe(3);

      const imgs = Array.from(root.querySelectorAll<HTMLImageElement>(".taut-raw-html img"));
      expect(imgs.length).toBe(4);
      expect(imgs[0]?.getAttribute("src")).toBe(
        "http://taut-img.localhost/tok-42/src-tauri/icons/128x128%402x.png",
      );
      expect(imgs[0]?.dataset.rawSrc).toBe("src-tauri/icons/128x128@2x.png");
      expect(imgs[1]?.getAttribute("src")).toBe("https://img.shields.io/badge/Tauri-2.0-blue.svg");
      expect(imgs[3]?.getAttribute("src")).toBe(
        "http://taut-img.localhost/tok-42/assets/screenshots/taut-light-zh.png",
      );

      const source = root.querySelector<HTMLSourceElement>(".taut-raw-html source");
      expect(source?.getAttribute("srcset")).toBe(
        "http://taut-img.localhost/tok-42/assets/screenshots/taut-dark-zh.png",
      );
      expect(source?.dataset.rawSrcset).toBe("assets/screenshots/taut-dark-zh.png");
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { pass1, pass2 } = await doubleRoundtrip(input);
    expect(pass1).toContain('src="src-tauri/icons/128x128@2x.png"');
    expect(pass1).toContain('srcset="assets/screenshots/taut-dark-zh.png"');
    expect(pass1).not.toContain("taut-img.localhost");
    expect(pass2).toBe(pass1);
  });
});
