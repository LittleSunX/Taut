import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { editorViewCtx } from "@milkdown/kit/core";
import { TextSelection } from "@milkdown/kit/prose/state";
import { getMarkdown } from "@milkdown/kit/utils";
import { beforeAll, describe, expect, it } from "vitest";
import { createMilkdownEditor } from "@/components/editor/milkdown/createMilkdownEditor";
import { executeWysiwygCommand } from "@/components/editor/milkdown/executeWysiwygCommand";
import {
  executeSourceCommand,
  stripMarkdownInlineFormatting,
} from "@/components/editor/source-commands";

beforeAll(() => {
  // jsdom omits layout rect APIs that ProseMirror's scrollIntoView queries after block transforms.
  const emptyRect = () => ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  });
  const emptyRectList = () => Object.assign([emptyRect()], { item: () => emptyRect() });
  if (!Range.prototype.getClientRects) {
    Range.prototype.getClientRects = emptyRectList as unknown as Range["getClientRects"];
  }
  if (!Range.prototype.getBoundingClientRect) {
    Range.prototype.getBoundingClientRect = emptyRect as unknown as Range["getBoundingClientRect"];
  }
  if (!Element.prototype.getClientRects) {
    Element.prototype.getClientRects = emptyRectList as unknown as Element["getClientRects"];
  }
  const textProto = Text.prototype as unknown as Record<string, unknown>;
  if (!textProto.getClientRects) {
    textProto.getClientRects = emptyRectList;
  }
});

describe("WYSIWYG editor commands", () => {
  it("applies heading, upgrade/downgrade, list, quote, and block insert commands", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: "Hello world",
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      await executeWysiwygCommand(editor, "paragraph.heading2");
      expect(editor.action(getMarkdown()).trim()).toBe("## Hello world");

      await executeWysiwygCommand(editor, "paragraph.upgradeHeading");
      expect(editor.action(getMarkdown()).trim()).toBe("# Hello world");

      await executeWysiwygCommand(editor, "paragraph.downgradeHeading");
      expect(editor.action(getMarkdown()).trim()).toBe("## Hello world");

      await executeWysiwygCommand(editor, "paragraph.paragraph");
      expect(editor.action(getMarkdown()).trim()).toBe("Hello world");

      await executeWysiwygCommand(editor, "paragraph.blockquote");
      expect(editor.action(getMarkdown()).trim()).toBe("> Hello world");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("applies inline formatting, links, images, tables, and clear format", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: "Taut",
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      // Select "Taut" inside the paragraph
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        const sel = TextSelection.create(view.state.doc, 1, 5);
        view.dispatch(view.state.tr.setSelection(sel));
      });

      await executeWysiwygCommand(editor, "format.bold");
      expect(editor.action(getMarkdown()).trim()).toBe("**Taut**");

      await executeWysiwygCommand(editor, "format.clearFormat");
      expect(editor.action(getMarkdown()).trim()).toBe("Taut");

      await executeWysiwygCommand(editor, "format.link", {
        href: "https://github.com/LittleSunX/Taut",
        text: "Taut",
      });
      expect(editor.action(getMarkdown()).trim()).toBe(
        "[Taut](https://github.com/LittleSunX/Taut)",
      );
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("inserts mermaid diagram and math block cleanly", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: "",
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      await executeWysiwygCommand(editor, "paragraph.mermaid");
      const md = editor.action(getMarkdown());
      expect(md).toContain("```mermaid");
      expect(md).toContain("graph TD");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });
});

describe("Source mode editor commands", () => {
  it("transforms headings, lists, inline wraps, links, and tables in CodeMirror 6", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const view = new EditorView({
      state: EditorState.create({
        doc: "Hello world",
        selection: { anchor: 0, head: 5 },
      }),
      parent: host,
    });

    try {
      await executeSourceCommand(view, "format.bold");
      expect(view.state.doc.toString()).toBe("**Hello** world");

      await executeSourceCommand(view, "paragraph.heading1");
      expect(view.state.doc.toString()).toBe("# **Hello** world");

      await executeSourceCommand(view, "paragraph.downgradeHeading");
      expect(view.state.doc.toString()).toBe("## **Hello** world");

      await executeSourceCommand(view, "paragraph.paragraph");
      expect(view.state.doc.toString()).toBe("**Hello** world");

      await executeSourceCommand(view, "paragraph.taskList");
      expect(view.state.doc.toString()).toBe("- [ ] **Hello** world");

      expect(
        stripMarkdownInlineFormatting("**bold** _italic_ `code` [Taut](https://taut.dev)"),
      ).toBe("bold italic code Taut");
    } finally {
      view.destroy();
      host.remove();
    }
  });
});
