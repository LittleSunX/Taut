import { commandsCtx, type Editor, editorViewCtx } from "@milkdown/kit/core";
import { redoCommand, undoCommand } from "@milkdown/kit/plugin/history";
import {
  codeBlockSchema,
  createCodeBlockCommand,
  headingSchema,
  hrSchema,
  insertHrCommand,
  insertImageCommand,
  linkSchema,
  paragraphSchema,
  toggleBlockquoteCommand,
  toggleBulletListCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleOrderedListCommand,
  toggleStrongCommand,
  turnIntoTextCommand,
  wrapInHeadingCommand,
} from "@milkdown/kit/preset/commonmark";
import {
  insertTableCommand,
  toggleStrikethroughCommand,
  toggleTaskListCommand,
} from "@milkdown/kit/preset/gfm";
import { selectAll } from "@milkdown/kit/prose/commands";
import { TextSelection } from "@milkdown/kit/prose/state";
import {
  addColumnAfter,
  addColumnBefore,
  addRowAfter,
  addRowBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
  selectionCell,
  TableMap,
} from "@milkdown/kit/prose/tables";
import type { EditorView } from "@milkdown/kit/prose/view";
import { getMarkdown } from "@milkdown/kit/utils";
import type {
  EditorCommandId,
  EditorCommandPayload,
  EditorCommandResult,
} from "../editor-commands";
import { insertCalloutBlock } from "./calloutPlugin";
import { moveActiveBlockInView } from "./ergonomicsPlugin";
import { toggleHighlightCommand } from "./highlightPlugin";
import { mathBlockSchema, mathInlineSchema } from "./mathPlugin";
import { trySmartPasteUrlOnSelection } from "./smartPastePlugin";
import { insertTocBlock } from "./tocPlugin";

const DEFAULT_MERMAID_TEMPLATE = "graph TD\n  A[Start] --> B[End]";

function setActiveTableColumnAlignment(
  view: EditorView,
  alignment: "left" | "center" | "right",
): boolean {
  let $cell;
  try {
    $cell = selectionCell(view.state);
  } catch {
    return false;
  }

  let tableDepth = -1;
  for (let d = $cell.depth; d > 0; d--) {
    if ($cell.node(d).type.name === "table") {
      tableDepth = d;
      break;
    }
  }
  if (tableDepth < 0) return false;

  const table = $cell.node(tableDepth);
  const tableStart = $cell.start(tableDepth);
  const map = TableMap.get(table);
  const cellRect = map.findCell($cell.pos - tableStart);
  const tr = view.state.tr;
  const visited = new Set<number>();

  for (let col = cellRect.left; col < cellRect.right; col++) {
    for (let row = 0; row < map.height; row++) {
      const cellOffset = map.map[row * map.width + col];
      if (cellOffset === undefined || visited.has(cellOffset)) continue;
      visited.add(cellOffset);
      tr.setNodeAttribute(tableStart + cellOffset, "alignment", alignment);
    }
  }

  view.dispatch(tr);
  return true;
}

function getSelectedPlainText(editor: Editor): string {
  return editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    const { from, to } = view.state.selection;
    if (from === to) return "";
    return view.state.doc.textBetween(from, to, "\n");
  });
}

export function getWysiwygSelectedText(editor: Editor): string {
  try {
    return getSelectedPlainText(editor);
  } catch {
    return "";
  }
}

export async function executeWysiwygCommand(
  editor: Editor,
  commandId: EditorCommandId,
  payload?: EditorCommandPayload,
): Promise<EditorCommandResult> {
  if (commandId === "edit.copy") {
    const selected = getSelectedPlainText(editor);
    if (selected) {
      await navigator.clipboard?.writeText(selected).catch(() => undefined);
    } else {
      document.execCommand?.("copy");
    }
    return { handled: true };
  }

  if (commandId === "edit.copyAsMarkdown") {
    const selected = getSelectedPlainText(editor);
    const markdown = selected || editor.action(getMarkdown());
    await navigator.clipboard?.writeText(markdown).catch(() => undefined);
    return { handled: true, copiedMarkdown: true };
  }

  if (commandId === "edit.cut") {
    const selected = getSelectedPlainText(editor);
    if (selected) {
      await navigator.clipboard?.writeText(selected).catch(() => undefined);
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        view.focus();
        view.dispatch(view.state.tr.deleteSelection());
      });
    } else {
      document.execCommand?.("cut");
    }
    return { handled: true };
  }

  if (commandId === "edit.paste") {
    const clipText = await navigator.clipboard?.readText().catch(() => "");
    const activeEl = document.activeElement;
    if (
      clipText &&
      (activeEl instanceof HTMLTextAreaElement || activeEl instanceof HTMLInputElement)
    ) {
      const start = activeEl.selectionStart ?? activeEl.value.length;
      const end = activeEl.selectionEnd ?? activeEl.value.length;
      activeEl.setRangeText(clipText, start, end, "end");
      activeEl.dispatchEvent(new Event("input", { bubbles: true }));
      return { handled: true };
    }
    if (clipText) {
      editor.action((ctx) => {
        const view = ctx.get(editorViewCtx);
        view.focus();
        if (!trySmartPasteUrlOnSelection(view, clipText)) {
          view.dispatch(view.state.tr.insertText(clipText));
        }
      });
      return { handled: true };
    }
    document.execCommand?.("paste");
    return { handled: true };
  }

  const handled = editor.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    const commands = ctx.get(commandsCtx);
    view.focus();

    switch (commandId) {
      case "edit.undo":
        return commands.call(undoCommand.key);
      case "edit.redo":
        return commands.call(redoCommand.key);
      case "edit.selectAll":
        return selectAll(view.state, view.dispatch);
      case "edit.moveBlockUp":
        return moveActiveBlockInView(view, -1);
      case "edit.moveBlockDown":
        return moveActiveBlockInView(view, 1);

      case "paragraph.heading1":
        return commands.call(wrapInHeadingCommand.key, 1);
      case "paragraph.heading2":
        return commands.call(wrapInHeadingCommand.key, 2);
      case "paragraph.heading3":
        return commands.call(wrapInHeadingCommand.key, 3);
      case "paragraph.heading4":
        return commands.call(wrapInHeadingCommand.key, 4);
      case "paragraph.heading5":
        return commands.call(wrapInHeadingCommand.key, 5);
      case "paragraph.heading6":
        return commands.call(wrapInHeadingCommand.key, 6);
      case "paragraph.paragraph":
        return commands.call(turnIntoTextCommand.key);

      case "paragraph.upgradeHeading": {
        const { $from } = view.state.selection;
        const parent = $from.parent;
        const headingType = headingSchema.type(ctx);
        if (parent.type === headingType) {
          const level = Number(parent.attrs.level ?? 1);
          const nextLevel = Math.max(1, level - 1);
          return commands.call(wrapInHeadingCommand.key, nextLevel);
        }
        return commands.call(wrapInHeadingCommand.key, 6);
      }

      case "paragraph.downgradeHeading": {
        const { $from } = view.state.selection;
        const parent = $from.parent;
        const headingType = headingSchema.type(ctx);
        if (parent.type === headingType) {
          const level = Number(parent.attrs.level ?? 1);
          if (level >= 6) {
            return commands.call(turnIntoTextCommand.key);
          }
          return commands.call(wrapInHeadingCommand.key, level + 1);
        }
        return false;
      }

      case "paragraph.table": {
        const row = Math.max(2, Math.min(20, payload?.rows ?? 3));
        const col = Math.max(1, Math.min(12, payload?.cols ?? 3));
        return commands.call(insertTableCommand.key, { row, col });
      }

      case "paragraph.codeBlock": {
        const lang = payload?.language ?? "";
        const paragraphType = paragraphSchema.type(ctx);
        if (!lang) {
          const ok = commands.call(createCodeBlockCommand.key);
          if (ok && view.state.selection.to >= view.state.doc.content.size - 1) {
            const tr = view.state.tr.insert(view.state.doc.content.size, paragraphType.create());
            view.dispatch(tr);
          }
          return ok;
        }
        const codeType = codeBlockSchema.type(ctx);
        const node = codeType.create({ language: lang });
        const tr = view.state.tr.replaceSelectionWith(node);
        if (tr.selection.to >= tr.doc.content.size) {
          tr.insert(tr.doc.content.size, paragraphType.create());
        }
        view.dispatch(tr.scrollIntoView());
        return true;
      }

      case "paragraph.mermaid": {
        const codeType = codeBlockSchema.type(ctx);
        const { from, to } = view.state.selection;
        const selected = from !== to ? view.state.doc.textBetween(from, to, "\n").trim() : "";
        const contentText = selected || DEFAULT_MERMAID_TEMPLATE;
        const node = codeType.create({ language: "mermaid" }, view.state.schema.text(contentText));
        const paragraphType = paragraphSchema.type(ctx);
        const tr = view.state.tr.replaceSelectionWith(node);
        // Ensure a trailing paragraph exists so user can continue typing below the diagram.
        const insertAfter = tr.selection.to;
        if (insertAfter >= tr.doc.content.size) {
          tr.insert(tr.doc.content.size, paragraphType.create());
        }
        view.dispatch(tr.scrollIntoView());
        return true;
      }

      case "paragraph.mathBlock": {
        const mathType = mathBlockSchema.type(ctx);
        const paragraphType = paragraphSchema.type(ctx);
        const { from, to } = view.state.selection;
        const selected = from !== to ? view.state.doc.textBetween(from, to, "\n").trim() : "";
        const node = selected
          ? mathType.create(null, view.state.schema.text(selected))
          : mathType.create();
        const tr = view.state.tr.replaceSelectionWith(node);
        // Ensure a trailing paragraph exists so user is never trapped below a math block.
        if (tr.selection.to >= tr.doc.content.size) {
          tr.insert(tr.doc.content.size, paragraphType.create());
        }
        view.dispatch(tr.scrollIntoView());
        return true;
      }

      case "paragraph.blockquote":
        return commands.call(toggleBlockquoteCommand.key);
      case "paragraph.callout":
        return insertCalloutBlock(view, payload?.calloutKind ?? "note");
      case "paragraph.toc":
        return insertTocBlock(view);
      case "paragraph.orderedList":
        return commands.call(toggleOrderedListCommand.key);
      case "paragraph.bulletList":
        return commands.call(toggleBulletListCommand.key);
      case "paragraph.taskList":
        return commands.call(toggleTaskListCommand.key);
      case "paragraph.hr": {
        const { $from } = view.state.selection;
        let tableDepth = -1;
        for (let d = $from.depth; d > 0; d--) {
          if ($from.node(d).type.name === "table") {
            tableDepth = d;
            break;
          }
        }
        if (tableDepth > 0) {
          const insertPos = $from.after(tableDepth);
          const hrNode = hrSchema.type(ctx).create();
          const paraNode = paragraphSchema.type(ctx).create();
          const tr = view.state.tr.insert(insertPos, [hrNode, paraNode]);
          const caretPos = insertPos + hrNode.nodeSize + 1;
          tr.setSelection(TextSelection.near(tr.doc.resolve(caretPos)));
          view.dispatch(tr.scrollIntoView());
          return true;
        }
        return commands.call(insertHrCommand.key);
      }

      case "format.bold":
        return commands.call(toggleStrongCommand.key);
      case "format.italic":
        return commands.call(toggleEmphasisCommand.key);
      case "format.strikethrough":
        return commands.call(toggleStrikethroughCommand.key);
      case "format.highlight":
        return commands.call(toggleHighlightCommand.key);
      case "format.inlineCode":
        return commands.call(toggleInlineCodeCommand.key);

      case "format.inlineMath": {
        const inlineMathType = mathInlineSchema.type(ctx);
        const { from, to } = view.state.selection;
        const selected = from !== to ? view.state.doc.textBetween(from, to, " ").trim() : "";
        const expr = selected || "E = mc^2";
        const node = inlineMathType.create({ value: expr });
        view.dispatch(view.state.tr.replaceSelectionWith(node).scrollIntoView());
        return true;
      }

      case "format.link": {
        const href = (payload?.href ?? "").trim();
        if (!href) return false;
        const linkMark = linkSchema.type(ctx).create({ href, title: "" });
        const { from, to } = view.state.selection;
        const customText = payload?.text?.trim();

        if (from !== to && !customText) {
          view.dispatch(view.state.tr.addMark(from, to, linkMark));
          return true;
        }
        const label = customText || href;
        const textNode = view.state.schema.text(label, [linkMark]);
        view.dispatch(view.state.tr.replaceSelectionWith(textNode, false));
        return true;
      }

      case "format.image": {
        const src = (payload?.src ?? "").trim();
        if (!src) return false;
        return commands.call(insertImageCommand.key, {
          src,
          alt: (payload?.alt ?? "").trim(),
          title: "",
        });
      }

      case "format.clearFormat": {
        const { from, to, empty } = view.state.selection;
        const tr = view.state.tr;
        if (!empty) {
          tr.removeMark(from, to, null);
        } else {
          // Clear stored marks and strip marks on the current parent textblock selection if cursor is inside a mark.
          const $from = view.state.selection.$from;
          if ($from.marks().length > 0) {
            tr.removeMark($from.start(), $from.end(), null);
          }
        }
        tr.setStoredMarks([]);
        view.dispatch(tr);
        return true;
      }

      case "table.addRowBefore":
        return addRowBefore(view.state, view.dispatch);
      case "table.addRowAfter":
        return addRowAfter(view.state, view.dispatch);
      case "table.deleteRow":
        return deleteRow(view.state, view.dispatch);
      case "table.addColBefore":
        return addColumnBefore(view.state, view.dispatch);
      case "table.addColAfter":
        return addColumnAfter(view.state, view.dispatch);
      case "table.deleteCol":
        return deleteColumn(view.state, view.dispatch);
      case "table.alignLeft":
        return setActiveTableColumnAlignment(view, "left");
      case "table.alignCenter":
        return setActiveTableColumnAlignment(view, "center");
      case "table.alignRight":
        return setActiveTableColumnAlignment(view, "right");
      case "table.deleteTable":
        return deleteTable(view.state, view.dispatch);

      default:
        return false;
    }
  });

  return { handled };
}
