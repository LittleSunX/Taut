import { editorViewCtx } from "@milkdown/kit/core";
import { undo } from "@milkdown/kit/prose/history";
import { getMarkdown } from "@milkdown/kit/utils";
import { beforeAll, describe, expect, it } from "vitest";
import { createMilkdownEditor } from "@/components/editor/milkdown/createMilkdownEditor";
import {
  replaceActiveWysiwygMatch,
  replaceAllWysiwygMatches,
  setWysiwygSearchHighlight,
} from "@/components/editor/milkdown/searchHighlightPlugin";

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

describe("WYSIWYG search highlight & undoable replace plugin", () => {
  it("highlights all matches across paragraphs and inline formatting marks, distinguishes active match, and clears cleanly", async () => {
    const input = [
      "# Hello Taut",
      "",
      "Say hello **world** and hello *WORLD* today.",
      "",
      "```ts",
      "const greeting = 'hello world';",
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

      // Case-insensitive search across bold/italic marks + code block
      const summary = setWysiwygSearchHighlight(view, {
        query: "hello world",
        caseSensitive: false,
        useRegex: false,
        activeIndex: 0,
      });
      expect(summary.error).toBeNull();
      expect(summary.count).toBe(3);
      expect(summary.activeIndex).toBe(0);

      const inlineMatches = root.querySelectorAll(".taut-search-match");
      expect(inlineMatches.length).toBeGreaterThanOrEqual(2);
      const activeInline = root.querySelectorAll(".taut-search-match-active");
      expect(activeInline.length).toBeGreaterThanOrEqual(1);

      // Step to the 3rd match (inside the code_block NodeView)
      const summary3 = setWysiwygSearchHighlight(view, {
        query: "hello world",
        caseSensitive: false,
        useRegex: false,
        activeIndex: 2,
      });
      expect(summary3.activeIndex).toBe(2);
      expect(root.querySelectorAll(".taut-search-block-match-active").length).toBe(1);

      // Case-sensitive search narrows matches
      const caseSummary = setWysiwygSearchHighlight(view, {
        query: "hello WORLD",
        caseSensitive: true,
        useRegex: false,
        activeIndex: 0,
      });
      expect(caseSummary.count).toBe(1);

      // Whole-word matching skips partial substrings
      const wholeSummary = setWysiwygSearchHighlight(view, {
        query: "greet",
        caseSensitive: false,
        wholeWord: true,
        useRegex: false,
        activeIndex: 0,
      });
      expect(wholeSummary.count).toBe(0);

      const wholeMatchSummary = setWysiwygSearchHighlight(view, {
        query: "greeting",
        caseSensitive: false,
        wholeWord: true,
        useRegex: false,
        activeIndex: 0,
      });
      expect(wholeMatchSummary.count).toBe(1);

      // Invalid regex reports error gracefully without throwing
      const badRegex = setWysiwygSearchHighlight(view, {
        query: "[unclosed",
        caseSensitive: false,
        useRegex: true,
        activeIndex: 0,
      });
      expect(badRegex.error).not.toBeNull();
      expect(badRegex.count).toBe(0);

      // Clearing search removes all highlight decorations
      setWysiwygSearchHighlight(view, null);
      expect(root.querySelectorAll(".taut-search-match").length).toBe(0);
      expect(root.querySelectorAll(".taut-search-block-match").length).toBe(0);
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("supports in-place Replace and single-step undoable Replace All without destroying editor", async () => {
    const input = "Alpha beta alpha gamma ALPHA.\n";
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

      const initial = setWysiwygSearchHighlight(view, {
        query: "alpha",
        caseSensitive: false,
        useRegex: false,
        activeIndex: 1,
      });
      expect(initial.count).toBe(3);

      // Replace only the 2nd match ("alpha") -> "delta"
      const afterOne = replaceActiveWysiwygMatch(view, "delta");
      expect(afterOne.count).toBe(2);
      expect(editor.action(getMarkdown())).toContain("Alpha beta delta gamma ALPHA.");

      // Replace All remaining 2 matches -> "omega" in a single atomic transaction
      const { replaced, summary } = replaceAllWysiwygMatches(view, "omega");
      expect(replaced).toBe(2);
      expect(summary.count).toBe(0);
      expect(editor.action(getMarkdown())).toContain("omega beta delta gamma omega.");

      // Single Ctrl+Z undo restores both Replace All replacements in one step
      undo(view.state, view.dispatch);
      expect(editor.action(getMarkdown())).toContain("Alpha beta delta gamma ALPHA.");

      // Second Ctrl+Z undo restores the initial single Replace
      undo(view.state, view.dispatch);
      expect(editor.action(getMarkdown())).toContain("Alpha beta alpha gamma ALPHA.");
    } finally {
      await editor.destroy();
      root.remove();
    }
  });

  it("highlights individual matches and active inverted match inside embedded CodeMirror code blocks", async () => {
    const input = [
      "# Code Search",
      "",
      "```ts",
      "const token = 'alpha';",
      "console.log(token, token);",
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
      // Wait for lazy embedded CodeMirror 6 instance to mount inside the code block NodeView.
      for (let i = 0; i < 40 && !root.querySelector(".taut-code-block .cm-editor"); i += 1) {
        await new Promise((r) => setTimeout(r, 15));
      }
      expect(root.querySelector(".taut-code-block .cm-editor")).not.toBeNull();

      const view = editor.ctx.get(editorViewCtx);
      const summary = setWysiwygSearchHighlight(view, {
        query: "token",
        caseSensitive: false,
        useRegex: false,
        activeIndex: 1,
      });
      expect(summary.count).toBe(3);

      const cmMatches = root.querySelectorAll(".taut-code-block .cm-taut-search-match");
      const cmActive = root.querySelectorAll(".taut-code-block .cm-taut-search-match-active");
      expect(cmMatches.length).toBe(3);
      expect(cmActive.length).toBe(1);
      expect(cmActive[0]?.textContent).toBe("token");

      // Clearing search removes all embedded CodeMirror highlight marks cleanly
      setWysiwygSearchHighlight(view, null);
      expect(root.querySelectorAll(".taut-code-block .cm-taut-search-match").length).toBe(0);
    } finally {
      await editor.destroy();
      root.remove();
    }
  });
});
