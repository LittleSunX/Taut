import { editorViewCtx } from "@milkdown/kit/core";
import { AllSelection, TextSelection } from "@milkdown/kit/prose/state";
import { getMarkdown } from "@milkdown/kit/utils";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SAFE_SOURCE_DEFAULT_KEYMAP } from "@/components/editor/SourceEditor";
import readmeZh from "../README.zh-CN.md?raw";
import { createMilkdownEditor } from "@/components/editor/milkdown/createMilkdownEditor";
import { executeWysiwygCommand } from "@/components/editor/milkdown/executeWysiwygCommand";
import { resolveSrcset } from "@/services/asset-url";
import { buildRichTextHtml } from "@/services/export-actions";
import { useEditorStore } from "@/stores/editorStore";

beforeAll(() => {
  const emptyRectList = () => [] as unknown as DOMRectList;
  const emptyRect = () =>
    ({
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;

  if (typeof Range !== "undefined") {
    Range.prototype.getClientRects = emptyRectList;
    Range.prototype.getBoundingClientRect = emptyRect;
  }
  if (typeof Element !== "undefined" && !Element.prototype.getClientRects) {
    Element.prototype.getClientRects = emptyRectList;
  }
  if (typeof Text !== "undefined") {
    const textProto = Text.prototype as unknown as {
      getClientRects?: typeof emptyRectList;
      getBoundingClientRect?: typeof emptyRect;
    };
    textProto.getClientRects = emptyRectList;
    textProto.getBoundingClientRect = emptyRect;
  }
});

describe("Curated Markdown Extensions, Rich Text Copy & Import Store", () => {
  beforeEach(() => {
    useEditorStore.getState().newDocument();
  });

  it("toggles inline highlight, inserts callout & live [TOC], and supports single-step undo", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: "# Heading One\n\nAlpha target text\n\n## Heading Two\n",
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const view = editor.ctx.get(editorViewCtx);

      // Select "target" inside "Alpha target text"
      let startPos = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text?.includes("Alpha target text")) {
          const offset = node.text.indexOf("target");
          startPos = pos + offset;
          return false;
        }
        return true;
      });
      expect(startPos).toBeGreaterThan(0);

      view.dispatch(
        view.state.tr.setSelection(TextSelection.create(view.state.doc, startPos, startPos + 6)),
      );
      await executeWysiwygCommand(editor, "format.highlight");
      expect(editor.action(getMarkdown())).toContain("Alpha ==target== text");

      await executeWysiwygCommand(editor, "edit.undo");
      expect(editor.action(getMarkdown())).not.toContain("==target==");

      // Insert a Warning Callout
      await executeWysiwygCommand(editor, "paragraph.callout", { calloutKind: "warning" });
      expect(editor.action(getMarkdown())).toContain("[!WARNING]");
      expect(root.querySelector("blockquote.taut-callout-warning")).not.toBeNull();

      await executeWysiwygCommand(editor, "edit.undo");
      expect(editor.action(getMarkdown())).not.toContain("[!WARNING]");

      // Insert live [TOC] and verify it populates headings automatically
      await executeWysiwygCommand(editor, "paragraph.toc");
      expect(editor.action(getMarkdown())).toContain("[TOC]");
      const tocLinks = Array.from(root.querySelectorAll(".taut-toc-link")).map(
        (el) => el.textContent,
      );
      expect(tocLinks).toEqual(["Heading One", "Heading Two"]);

      await executeWysiwygCommand(editor, "edit.undo");
      expect(editor.action(getMarkdown())).not.toContain("[TOC]");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("builds clean inline-styled rich text HTML stripping editor chrome and preserving callouts, highlights, code, and TOC", async () => {
    const md = [
      "# Rich Text Export",
      "",
      "[TOC]",
      "",
      "Use ==highlighted words== and `inlineCode`.",
      "",
      "> [!TIP]",
      "> Paste cleanly into WeChat, Feishu, and Word.",
      "",
      "```ts",
      "const a = 1;",
      "const b = 2;",
      "```",
      "",
      "| Col A | Col B |",
      "| :--- | :--- |",
      "| One | Two |",
      "",
    ].join("\n");

    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: md,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const proseMirror = root.querySelector(".ProseMirror");
      expect(proseMirror).not.toBeNull();

      const { html, plainText } = buildRichTextHtml(proseMirror!);

      // Editor-only chrome and hidden raw markers must be completely stripped
      expect(html).not.toContain("taut-code-block-header");
      expect(html).not.toContain("taut-toc-delete");
      expect(html).not.toContain("[!TIP]");

      // Inline styles must be embedded for rich-text paste targets
      expect(html).toContain("<section style=");
      expect(html).toContain("background-color: #fef08a");
      expect(html).toContain("border-left: 4px solid #16a34a");
      expect(html).toContain("<pre");
      expect(html).toContain("const a = 1;\nconst b = 2;");
      expect(html).toContain("<table");
      expect(html).toContain('id="rich-text-export"');

      expect(plainText).toContain("Rich Text Export");
      expect(plainText).toContain("highlighted words");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("resolves multi-descriptor srcset attributes for local assets across platforms", () => {
    expect(resolveSrcset("assets/a.png 1x, assets/a@2x.png 2x", "tok-7", "windows")).toBe(
      "http://taut-img.localhost/tok-7/assets/a.png 1x, http://taut-img.localhost/tok-7/assets/a%402x.png 2x",
    );
    expect(resolveSrcset("https://cdn.example.com/a.png 2x", "tok-7", "macos")).toBe(
      "https://cdn.example.com/a.png 2x",
    );
  });

  it("opens Pandoc-imported documents cleanly in a new or reusable tab", () => {
    const store = useEditorStore.getState();
    // Clean empty tab should be reused directly
    store.openImportedDocument("# Imported Report\n\nConverted from DOCX.", "Report.md");
    let state = useEditorStore.getState();
    expect(state.tabs.length).toBe(1);
    expect(state.title).toBe("Report.md");
    expect(state.filePath).toBeNull();
    expect(state.isDirty).toBe(true);
    expect(state.content).toContain("Converted from DOCX.");

    // Second import while current tab is dirty opens in a fresh tab
    store.openImportedDocument("# Second Doc\n", "Second.md");
    state = useEditorStore.getState();
    expect(state.tabs.length).toBe(2);
    expect(state.title).toBe("Second.md");
  });

  it("renders all local and remote images in README.zh-CN.md without leaving unresolved local paths", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: readmeZh,
      getAssetToken: () => "tok-readme",
      getPlatform: () => "windows",
    });

    try {
      const allImgs = Array.from(
        root.querySelectorAll<HTMLImageElement>("img:not(.ProseMirror-separator)"),
      );
      expect(allImgs.length).toBe(18);

      const logoImg = allImgs.find(
        (img) => img.dataset.rawSrc === "src-tauri/icons/128x128@2x.png",
      );
      expect(logoImg).toBeDefined();
      expect(logoImg?.getAttribute("src")).toBe(
        "http://taut-img.localhost/tok-readme/src-tauri/icons/128x128%402x.png",
      );

      const badgeImgs = allImgs.filter((img) =>
        (img.getAttribute("src") ?? "").startsWith("https://"),
      );
      expect(badgeImgs.length).toBeGreaterThanOrEqual(8);

      // Every single real img must resolve either to https:// or our desktop taut-img protocol
      for (const img of allImgs) {
        const src = img.getAttribute("src") ?? "";
        expect(
          src.startsWith("https://") || src.startsWith("http://taut-img.localhost/tok-readme/"),
          `unexpected img src: ${src}`,
        ).toBe(true);
      }

      const sources = Array.from(root.querySelectorAll<HTMLSourceElement>("source[srcset]"));
      expect(sources.length).toBeGreaterThanOrEqual(2);
      for (const source of sources) {
        expect(source.getAttribute("srcset")).toContain("http://taut-img.localhost/tok-readme/");
      }

      // Serialized Markdown must stay completely clean of taut-img URLs
      const serialized = editor.action(getMarkdown());
      expect(serialized).not.toContain("taut-img.localhost");
      expect(serialized).toContain('src="src-tauri/icons/128x128@2x.png"');
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("strips conflicting CodeMirror keybindings (Mod-/, Shift-Mod-k, Mod-i) and keeps Callout markers folded on Select All", async () => {
    const keys = SAFE_SOURCE_DEFAULT_KEYMAP.map((b) => b.key);
    expect(keys).not.toContain("Mod-/");
    expect(keys).not.toContain("Shift-Mod-k");
    expect(keys).not.toContain("Mod-i");

    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: "# Top\n\n> [!NOTE]\n> Callout body.\n\nBottom paragraph.\n",
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const view = editor.ctx.get(editorViewCtx);
      // Select entire document (Ctrl+A)
      view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
      expect(root.querySelectorAll(".taut-callout-marker-editing").length).toBe(0);
      expect(root.querySelectorAll(".taut-callout-marker-hidden").length).toBeGreaterThanOrEqual(1);
    } finally {
      await editor.destroy();
      root.remove();
    }
  });
});
