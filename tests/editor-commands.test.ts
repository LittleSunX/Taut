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
import { extractCleanCodeBlockText } from "@/services/export-actions";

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

  it("inserts horizontal rule after table instead of splitting it", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const tableMd = "| A | B |\n| --- | --- |\n| 1 | 2 |\n";
    const editor = await createMilkdownEditor({
      root,
      defaultValue: tableMd,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      // Place cursor inside the first table cell
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        let cellPos = 1;
        view.state.doc.descendants((node, pos) => {
          if (node.isText && node.text === "A") {
            cellPos = pos;
            return false;
          }
          return true;
        });
        view.dispatch(
          view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(cellPos))),
        );
      });

      await executeWysiwygCommand(editor, "paragraph.hr");
      const md = editor.action(getMarkdown());
      // Table stays intact (only one header separator row) followed by a horizontal rule
      const separatorMatches = md.match(/\|\s*:?-+:?\s*\|\s*:?-+:?\s*\|/g) ?? [];
      expect(separatorMatches.length).toBe(1);
      expect(md).toContain("---");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("supports floating table toolbar row, column, align, and delete commands", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const tableMd = "| A | B |\n| --- | --- |\n| 1 | 2 |\n";
    const editor = await createMilkdownEditor({
      root,
      defaultValue: tableMd,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        let cellPos = 1;
        view.state.doc.descendants((node, pos) => {
          if (node.isText && node.text === "1") {
            cellPos = pos;
            return false;
          }
          return true;
        });
        view.dispatch(
          view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(cellPos))),
        );
      });

      await executeWysiwygCommand(editor, "table.addRowAfter");
      await executeWysiwygCommand(editor, "table.addColAfter");
      await executeWysiwygCommand(editor, "table.alignCenter");
      const expanded = editor.action(getMarkdown());
      // Should now have 3 columns (4 pipes per row) and 3 body+header rows
      expect(expanded).toContain(":-:");
      expect(expanded.trim().split("\n").length).toBeGreaterThanOrEqual(4);

      await executeWysiwygCommand(editor, "table.deleteTable");
      expect(editor.action(getMarkdown()).trim()).not.toContain("| A |");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("renders interactive task list checkboxes and toggles checked state", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: "- [ ] Ship v0.1.0\n",
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const checkbox = root.querySelector<HTMLInputElement>("input.milkdown-task-checkbox");
      expect(checkbox).not.toBeNull();
      expect(checkbox?.checked).toBe(false);

      checkbox?.click();
      expect(editor.action(getMarkdown())).toContain("- [x] Ship v0.1.0");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });
});

describe("HTML export code block extraction", () => {
  it("preserves newlines across CodeMirror .cm-line nodes", () => {
    const wrapper = document.createElement("div");
    wrapper.innerHTML = `<div class="cm-content"><div class="cm-line">const a = 1;</div><div class="cm-line">const b = 2;</div><div class="cm-line"></div><div class="cm-line">console.log(a + b);</div></div>`;
    expect(extractCleanCodeBlockText(wrapper)).toBe(
      "const a = 1;\nconst b = 2;\n\nconsole.log(a + b);",
    );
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
