// @vitest-environment jsdom
import { getMarkdown } from "@milkdown/kit/utils";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { BLOCK_DELETE_EVENT } from "@/components/editor/milkdown/blockNodeUtils";
import { createMilkdownEditor } from "@/components/editor/milkdown/createMilkdownEditor";
import { executeWysiwygCommand } from "@/components/editor/milkdown/executeWysiwygCommand";

beforeAll(() => {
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

describe("Code block and Math block deletion & ergonomics", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
    document.body.innerHTML = "";
  });

  async function mountEditor(markdown: string) {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const editor = await createMilkdownEditor({
      root,
      defaultValue: markdown,
      getAssetToken: () => null,
      getPlatform: () => "web",
    });
    cleanups.push(async () => {
      await editor.destroy();
    });
    return { root, editor };
  }

  it("deletes a code block via right-click delete event or header button and restores it on undo", async () => {
    const { root, editor } = await mountEditor("Intro paragraph\n\n```ts\nconst x = 1;\n```\n");

    const codeBlockEl = root.querySelector<HTMLElement>(".taut-code-block");
    expect(codeBlockEl).not.toBeNull();
    expect(codeBlockEl?.querySelector(".taut-code-block-btn-danger")).not.toBeNull();

    // Simulate right-click context menu "Delete Code Block"
    codeBlockEl!.dispatchEvent(new CustomEvent(BLOCK_DELETE_EVENT));

    const afterDelete = editor.action(getMarkdown());
    expect(afterDelete).toContain("Intro paragraph");
    expect(afterDelete).not.toContain("const x = 1;");
    expect(root.querySelector(".taut-code-block")).toBeNull();

    // Ctrl+Z (Undo) cleanly restores the deleted code block
    await executeWysiwygCommand(editor, "edit.undo");
    expect(editor.action(getMarkdown())).toContain("const x = 1;");
  });

  it("deletes a math block via right-click delete event or empty Backspace and preserves a valid paragraph when it is the only block", async () => {
    const { root, editor } = await mountEditor("$$\nE = mc^2\n$$\n");

    const mathBlockEl = root.querySelector<HTMLElement>(".taut-math-block");
    expect(mathBlockEl).not.toBeNull();
    expect(mathBlockEl?.querySelector(".taut-math-block-header")).not.toBeNull();
    expect(mathBlockEl?.querySelector(".taut-code-block-btn-danger")).not.toBeNull();

    mathBlockEl!.dispatchEvent(new CustomEvent(BLOCK_DELETE_EVENT));
    expect(root.querySelector(".taut-math-block")).toBeNull();
    expect(editor.action(getMarkdown())).not.toContain("E = mc^2");
    // Document still has a valid editable paragraph even after deleting the sole block
    expect(root.querySelector(".ProseMirror p")).not.toBeNull();
  });

  it("focuses an empty math block textarea on the next microtask and removes it on Backspace", async () => {
    const { root, editor } = await mountEditor("Before\n\n");
    await executeWysiwygCommand(editor, "paragraph.mathBlock");

    const textarea = root.querySelector<HTMLTextAreaElement>(".taut-math-block-textarea");
    expect(textarea).not.toBeNull();
    expect(textarea?.value).toBe("");

    // Microtask focus settles before the next keystroke without waiting for rAF.
    await Promise.resolve();
    expect(document.activeElement).toBe(textarea);

    textarea!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }),
    );

    expect(root.querySelector(".taut-math-block")).toBeNull();
    expect(editor.action(getMarkdown())).toContain("Before");
  });
});
