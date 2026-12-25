import { history, undo as cmUndo } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView as CmEditorView } from "@codemirror/view";
import { editorViewCtx } from "@milkdown/kit/core";
import { undo } from "@milkdown/kit/prose/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import { getMarkdown } from "@milkdown/kit/utils";
import { beforeAll, describe, expect, it } from "vitest";
import { createMilkdownEditor } from "@/components/editor/milkdown/createMilkdownEditor";
import {
  handleTableTabNext,
  handleTableTabPrev,
  moveActiveBlockInView,
} from "@/components/editor/milkdown/ergonomicsPlugin";
import {
  findActiveLinkRange,
  unlinkAtRange,
  updateLinkAtRange,
} from "@/components/editor/milkdown/linkUtils";
import {
  cleanPastedHtml,
  parseStandaloneHttpUrl,
  trySmartPasteUrlOnSelection,
} from "@/components/editor/milkdown/smartPastePlugin";
import {
  moveSelectedSourceLines,
  trySmartPasteUrlInSource,
} from "@/components/editor/source-commands";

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
    if (!textProto.getClientRects) textProto.getClientRects = emptyRectList;
    if (!textProto.getBoundingClientRect) textProto.getBoundingClientRect = emptyRect;
  }
});

describe("Editor micro-interactions, table navigation, block moves, and Smart Paste", () => {
  it("edits and unlinks inline links via single undoable ProseMirror transactions", async () => {
    const input = "Check [Taut **Docs**](https://example.com/old) today.\n";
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
      // Place caret inside "Taut " (first part of the formatted link)
      let insideLinkPos = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text?.includes("Taut")) {
          insideLinkPos = pos + 2;
          return false;
        }
        return true;
      });
      expect(insideLinkPos).toBeGreaterThan(0);
      view.dispatch(
        view.state.tr.setSelection(TextSelection.create(view.state.doc, insideLinkPos)),
      );

      const range = findActiveLinkRange(view.state);
      expect(range).not.toBeNull();
      expect(range?.href).toBe("https://example.com/old");
      expect(range?.text).toBe("Taut Docs");

      // Update href only: preserves nested bold mark inside link text
      expect(
        updateLinkAtRange(view, range!, { text: "Taut Docs", href: "https://example.com/new" }),
      ).toBe(true);
      expect(editor.action(getMarkdown())).toContain("[Taut **Docs**](https://example.com/new)");

      // Undo restores old href cleanly
      undo(view.state, view.dispatch);
      expect(editor.action(getMarkdown())).toContain("[Taut **Docs**](https://example.com/old)");

      // Update both text & href, then unlink and undo
      const range2 = findActiveLinkRange(view.state)!;
      expect(
        updateLinkAtRange(view, range2, { text: "Official Guide", href: "https://taut.dev" }),
      ).toBe(true);
      expect(editor.action(getMarkdown())).toContain("[Official Guide](https://taut.dev)");

      const range3 = findActiveLinkRange(view.state)!;
      expect(unlinkAtRange(view, range3)).toBe(true);
      expect(editor.action(getMarkdown())).toContain("Check Official Guide today.");
      expect(editor.action(getMarkdown())).not.toContain("https://taut.dev");

      undo(view.state, view.dispatch);
      expect(editor.action(getMarkdown())).toContain("[Official Guide](https://taut.dev)");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("navigates table cells with Tab / Shift+Tab and auto-appends a row on last cell with single-step undo", async () => {
    const input = ["| A | B |", "| --- | --- |", "| r1c1 | r1c2 |", ""].join("\n");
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
      // Place caret inside "r1c1"
      let r1c1Pos = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text === "r1c1") {
          r1c1Pos = pos + 1;
          return false;
        }
        return true;
      });
      expect(r1c1Pos).toBeGreaterThan(0);
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, r1c1Pos)));

      // Tab moves from r1c1 -> r1c2
      expect(handleTableTabNext(view.state, view.dispatch)).toBe(true);
      expect(view.state.selection.$from.parent.textContent).toBe("r1c2");

      // Shift+Tab moves back to r1c1
      expect(handleTableTabPrev(view.state, view.dispatch)).toBe(true);
      expect(view.state.selection.$from.parent.textContent).toBe("r1c1");

      // Tab -> r1c2, then Tab on very last cell appends a new empty row and focuses its first cell
      expect(handleTableTabNext(view.state, view.dispatch)).toBe(true);
      expect(handleTableTabNext(view.state, view.dispatch)).toBe(true);

      let rowCount = 0;
      view.state.doc.descendants((n) => {
        if (n.type.name === "table_row" || n.type.name === "table_header_row") rowCount += 1;
        return true;
      });
      expect(rowCount).toBe(3);
      expect(view.state.selection.$from.parent.textContent).toBe("");

      // Single Ctrl+Z removes the newly appended row in one step
      undo(view.state, view.dispatch);
      let rowCountAfterUndo = 0;
      view.state.doc.descendants((n) => {
        if (n.type.name === "table_row" || n.type.name === "table_header_row") {
          rowCountAfterUndo += 1;
        }
        return true;
      });
      expect(rowCountAfterUndo).toBe(2);
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("moves top-level blocks and sibling list items up/down via Alt+Arrow while protecting frontmatter", async () => {
    const input = [
      "---",
      "title: Keep At Top",
      "---",
      "",
      "First paragraph",
      "",
      "Second paragraph",
      "",
      "- Item One",
      "- Item Two",
      "- Item Three",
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

      // Helper to focus text node
      const focusText = (needle: string) => {
        let p = -1;
        view.state.doc.descendants((node, pos) => {
          if (node.isText && node.text?.includes(needle)) {
            p = pos + 2;
            return false;
          }
          return true;
        });
        expect(p).toBeGreaterThan(0);
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, p)));
      };

      // Cannot move "First paragraph" above leading YAML frontmatter
      focusText("First paragraph");
      expect(moveActiveBlockInView(view, -1)).toBe(false);

      // Move "First paragraph" down below "Second paragraph"
      expect(moveActiveBlockInView(view, 1)).toBe(true);
      const afterBlockDown = editor.action(getMarkdown());
      expect(afterBlockDown.indexOf("Second paragraph")).toBeLessThan(
        afterBlockDown.indexOf("First paragraph"),
      );
      expect(afterBlockDown.startsWith("---\ntitle: Keep At Top")).toBe(true);

      // Single undo restores original block order
      undo(view.state, view.dispatch);
      const restored = editor.action(getMarkdown());
      expect(restored.indexOf("First paragraph")).toBeLessThan(
        restored.indexOf("Second paragraph"),
      );

      // Move sibling list item "Item Two" up above "Item One"
      focusText("Item Two");
      expect(moveActiveBlockInView(view, -1)).toBe(true);
      const afterListUp = editor.action(getMarkdown());
      expect(afterListUp.indexOf("Item Two")).toBeLessThan(afterListUp.indexOf("Item One"));

      // Single undo restores list item order
      undo(view.state, view.dispatch);
      const restoredList = editor.action(getMarkdown());
      expect(restoredList.indexOf("Item One")).toBeLessThan(restoredList.indexOf("Item Two"));
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("wraps selected text as a link on URL paste (WYSIWYG & Source) and sanitizes noisy pasted HTML", async () => {
    expect(parseStandaloneHttpUrl("https://example.com/docs?a=1")).toBe(
      "https://example.com/docs?a=1",
    );
    expect(parseStandaloneHttpUrl("not a url")).toBeNull();
    expect(parseStandaloneHttpUrl("https://a.com https://b.com")).toBeNull();
    expect(parseStandaloneHttpUrl("javascript:alert(1)")).toBeNull();

    const noisyHtml =
      '<!--StartFragment--><meta charset="utf-8"><style>body{color:red}</style><p>Hello\u200B <o:p></o:p><strong>World</strong></p><script>evil()</script><!--EndFragment-->';
    const cleaned = cleanPastedHtml(noisyHtml);
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toContain("<style");
    expect(cleaned).not.toContain("<meta");
    expect(cleaned).not.toContain("<o:p>");
    expect(cleaned).not.toContain("\u200B");
    expect(cleaned).toContain("<strong>World</strong>");

    // WYSIWYG smart URL paste over selection + undo
    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: "Read Taut Docs now.\n",
      getAssetToken: () => null,
      getPlatform: () => "web",
    });

    try {
      const view = editor.ctx.get(editorViewCtx);
      let startPos = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.isText && node.text?.includes("Taut Docs")) {
          startPos = pos + node.text.indexOf("Taut Docs");
          return false;
        }
        return true;
      });
      view.dispatch(
        view.state.tr.setSelection(
          TextSelection.create(view.state.doc, startPos, startPos + "Taut Docs".length),
        ),
      );

      expect(trySmartPasteUrlOnSelection(view, "https://example.com/taut")).toBe(true);
      expect(editor.action(getMarkdown())).toContain("Read [Taut Docs](https://example.com/taut)");

      // Non-URL text does not trigger smart link wrapping
      expect(trySmartPasteUrlOnSelection(view, "plain words")).toBe(false);

      // Single undo restores plain unlinked text
      undo(view.state, view.dispatch);
      expect(editor.action(getMarkdown())).toContain("Read Taut Docs now.");
    } finally {
      await editor.destroy();
      root.remove();
    }

    // Source Mode line move + smart URL paste + undo
    const host = document.createElement("div");
    document.body.appendChild(host);
    const cmView = new CmEditorView({
      state: EditorState.create({
        doc: "Line 1\nLine 2\nLine 3",
        extensions: [history()],
      }),
      parent: host,
    });

    try {
      // Move Line 2 up -> Line 2\nLine 1\nLine 3
      cmView.dispatch({ selection: { anchor: 8 } });
      expect(moveSelectedSourceLines(cmView, -1)).toBe(true);
      expect(cmView.state.doc.toString()).toBe("Line 2\nLine 1\nLine 3");

      // Undo restores Line 1\nLine 2\nLine 3
      cmUndo(cmView);
      expect(cmView.state.doc.toString()).toBe("Line 1\nLine 2\nLine 3");

      // Smart paste URL over "Line 1"
      cmView.dispatch({ selection: { anchor: 0, head: 6 } });
      expect(trySmartPasteUrlInSource(cmView, "https://example.com")).toBe(true);
      expect(cmView.state.doc.toString()).toBe("[Line 1](https://example.com)\nLine 2\nLine 3");

      cmUndo(cmView);
      expect(cmView.state.doc.toString()).toBe("Line 1\nLine 2\nLine 3");
    } finally {
      cmView.destroy();
      host.remove();
    }
  });
});
