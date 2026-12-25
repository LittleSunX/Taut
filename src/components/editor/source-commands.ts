import { redo, selectAll, undo } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import type { EditorCommandId, EditorCommandPayload, EditorCommandResult } from "./editor-commands";
import { parseStandaloneHttpUrl } from "./milkdown/smartPastePlugin";

/**
 * Moves the active line (or selected line range) up (`-1`) or down (`1`) by one line
 * in a single undoable CodeMirror transaction, keeping the selection anchored to the moved text.
 */
export function moveSelectedSourceLines(view: EditorView, direction: -1 | 1): boolean {
  const { doc, selection } = view.state;
  const { from, to, anchor, head } = selection.main;
  const startLine = doc.lineAt(from);
  const endLine = doc.lineAt(to);

  if (direction === -1) {
    if (startLine.number <= 1) return false;
    const prevLine = doc.line(startLine.number - 1);
    const blockText = doc.sliceString(startLine.from, endLine.to);
    const delta = -(prevLine.length + 1);
    view.dispatch({
      changes: {
        from: prevLine.from,
        to: endLine.to,
        insert: `${blockText}\n${prevLine.text}`,
      },
      selection: {
        anchor: anchor + delta,
        head: head + delta,
      },
      scrollIntoView: true,
    });
    return true;
  }

  if (endLine.number >= doc.lines) return false;
  const nextLine = doc.line(endLine.number + 1);
  const blockText = doc.sliceString(startLine.from, endLine.to);
  const delta = nextLine.length + 1;
  view.dispatch({
    changes: {
      from: startLine.from,
      to: nextLine.to,
      insert: `${nextLine.text}\n${blockText}`,
    },
    selection: {
      anchor: anchor + delta,
      head: head + delta,
    },
    scrollIntoView: true,
  });
  return true;
}

/**
 * Wraps non-empty single-line selected text in Source Mode as `[selected](url)`
 * when pasting a standalone HTTP(S) URL.
 */
export function trySmartPasteUrlInSource(view: EditorView, plainText: string): boolean {
  const url = parseStandaloneHttpUrl(plainText);
  if (!url) return false;
  const { from, to } = view.state.selection.main;
  if (from === to) return false;
  const selected = view.state.sliceDoc(from, to);
  if (!selected.trim() || selected.includes("\n") || /^\[.*\]\(.*\)$/.test(selected.trim())) {
    return false;
  }
  const insert = `[${selected}](${url})`;
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
  });
  return true;
}

function buildMarkdownTable(rows: number, cols: number): string {
  const safeRows = Math.max(2, Math.min(20, rows));
  const safeCols = Math.max(1, Math.min(12, cols));
  const header = `| ${Array.from({ length: safeCols }, (_, i) => `Column ${i + 1}`).join(" | ")} |`;
  const divider = `| ${Array.from({ length: safeCols }, () => "---").join(" | ")} |`;
  const bodyRows = Array.from(
    { length: safeRows - 1 },
    () => `| ${Array.from({ length: safeCols }, () => " ").join(" | ")} |`,
  );
  return `\n${header}\n${divider}\n${bodyRows.join("\n")}\n`;
}

function wrapInlineSelection(view: EditorView, prefix: string, suffix: string, fallback: string) {
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);

  if (
    selected.length >= prefix.length + suffix.length &&
    selected.startsWith(prefix) &&
    selected.endsWith(suffix)
  ) {
    const inner = selected.slice(prefix.length, selected.length - suffix.length);
    view.dispatch({
      changes: { from, to, insert: inner },
      selection: { anchor: from, head: from + inner.length },
    });
    return;
  }

  const content = selected || fallback;
  const inserted = `${prefix}${content}${suffix}`;
  view.dispatch({
    changes: { from, to, insert: inserted },
    selection: {
      anchor: from + prefix.length,
      head: from + prefix.length + content.length,
    },
  });
}

function transformSelectedLines(
  view: EditorView,
  transformer: (line: string, index: number) => string,
) {
  const { from, to } = view.state.selection.main;
  const startLine = view.state.doc.lineAt(from);
  const endLine = view.state.doc.lineAt(to);
  const lines: string[] = [];

  for (let n = startLine.number; n <= endLine.number; n++) {
    lines.push(transformer(view.state.doc.line(n).text, n - startLine.number));
  }

  const replacement = lines.join("\n");
  view.dispatch({
    changes: { from: startLine.from, to: endLine.to, insert: replacement },
    selection: { anchor: startLine.from, head: startLine.from + replacement.length },
  });
}

function setHeadingLevelOnLine(line: string, level: number): string {
  const stripped = line.replace(/^\s*#{1,6}\s+/, "");
  if (level <= 0) {
    return stripped;
  }
  return `${"#".repeat(Math.min(6, level))} ${stripped}`;
}

export function stripMarkdownInlineFormatting(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|==)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1");
}

export function getSourceSelectedText(view: EditorView): string {
  const { from, to } = view.state.selection.main;
  if (from === to) return "";
  return view.state.sliceDoc(from, to);
}

export async function executeSourceCommand(
  view: EditorView,
  commandId: EditorCommandId,
  payload?: EditorCommandPayload,
): Promise<EditorCommandResult> {
  view.focus();
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);

  switch (commandId) {
    case "edit.undo":
      return { handled: undo(view) };
    case "edit.redo":
      return { handled: redo(view) };
    case "edit.selectAll":
      return { handled: selectAll(view) };
    case "edit.moveBlockUp":
      return { handled: moveSelectedSourceLines(view, -1) };
    case "edit.moveBlockDown":
      return { handled: moveSelectedSourceLines(view, 1) };
    case "edit.copy":
      if (selected) {
        await navigator.clipboard?.writeText(selected).catch(() => undefined);
      }
      return { handled: true };
    case "edit.copyAsMarkdown": {
      const text = selected || view.state.doc.toString();
      await navigator.clipboard?.writeText(text).catch(() => undefined);
      return { handled: true, copiedMarkdown: true };
    }
    case "edit.cut":
      if (selected) {
        await navigator.clipboard?.writeText(selected).catch(() => undefined);
        view.dispatch({ changes: { from, to, insert: "" } });
      }
      return { handled: true };
    case "edit.paste": {
      const text = await navigator.clipboard?.readText().catch(() => "");
      if (text) {
        if (!trySmartPasteUrlInSource(view, text)) {
          view.dispatch({
            changes: { from, to, insert: text },
            selection: { anchor: from + text.length },
          });
        }
      }
      return { handled: true };
    }

    case "paragraph.heading1":
      transformSelectedLines(view, (line) => setHeadingLevelOnLine(line, 1));
      return { handled: true };
    case "paragraph.heading2":
      transformSelectedLines(view, (line) => setHeadingLevelOnLine(line, 2));
      return { handled: true };
    case "paragraph.heading3":
      transformSelectedLines(view, (line) => setHeadingLevelOnLine(line, 3));
      return { handled: true };
    case "paragraph.heading4":
      transformSelectedLines(view, (line) => setHeadingLevelOnLine(line, 4));
      return { handled: true };
    case "paragraph.heading5":
      transformSelectedLines(view, (line) => setHeadingLevelOnLine(line, 5));
      return { handled: true };
    case "paragraph.heading6":
      transformSelectedLines(view, (line) => setHeadingLevelOnLine(line, 6));
      return { handled: true };
    case "paragraph.paragraph":
      transformSelectedLines(view, (line) => setHeadingLevelOnLine(line, 0));
      return { handled: true };

    case "paragraph.upgradeHeading":
      transformSelectedLines(view, (line) => {
        const match = /^\s*(#{1,6})\s+/.exec(line);
        if (!match) return setHeadingLevelOnLine(line, 6);
        return setHeadingLevelOnLine(line, Math.max(1, match[1].length - 1));
      });
      return { handled: true };

    case "paragraph.downgradeHeading":
      transformSelectedLines(view, (line) => {
        const match = /^\s*(#{1,6})\s+/.exec(line);
        if (!match) return line;
        const next = match[1].length + 1;
        return setHeadingLevelOnLine(line, next > 6 ? 0 : next);
      });
      return { handled: true };

    case "paragraph.blockquote":
      transformSelectedLines(view, (line) =>
        /^\s*>\s?/.test(line) ? line.replace(/^\s*>\s?/, "") : `> ${line}`,
      );
      return { handled: true };

    case "paragraph.callout": {
      const tag = `[!${(payload?.calloutKind ?? "note").toUpperCase()}]`;
      const bodyLines = (selected.trim() || "Note")
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
      const insert = `\n> ${tag}\n${bodyLines}\n`;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
      });
      return { handled: true };
    }

    case "paragraph.toc": {
      const insert = "\n[TOC]\n";
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
      });
      return { handled: true };
    }

    case "paragraph.bulletList":
      transformSelectedLines(view, (line) =>
        /^\s*[-*+]\s+/.test(line) ? line.replace(/^\s*[-*+]\s+/, "") : `- ${line}`,
      );
      return { handled: true };

    case "paragraph.orderedList":
      transformSelectedLines(view, (line, idx) =>
        /^\s*\d+\.\s+/.test(line) ? line.replace(/^\s*\d+\.\s+/, "") : `${idx + 1}. ${line}`,
      );
      return { handled: true };

    case "paragraph.taskList":
      transformSelectedLines(view, (line) =>
        /^\s*-\s+\[[ xX]\]\s+/.test(line)
          ? line.replace(/^\s*-\s+\[[ xX]\]\s+/, "")
          : `- [ ] ${line}`,
      );
      return { handled: true };

    case "paragraph.codeBlock": {
      const lang = payload?.language ?? "";
      const insert = `\n\`\`\`${lang}\n${selected}\n\`\`\`\n`;
      const caret = from + lang.length + 5;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: caret, head: caret + selected.length },
      });
      return { handled: true };
    }

    case "paragraph.mermaid": {
      const body = selected.trim() || "graph TD\n  A[Start] --> B[End]";
      const insert = `\n\`\`\`mermaid\n${body}\n\`\`\`\n`;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
      });
      return { handled: true };
    }

    case "paragraph.mathBlock": {
      const body = selected.trim() || "E = mc^2";
      const insert = `\n$$\n${body}\n$$\n`;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + 4, head: from + 4 + body.length },
      });
      return { handled: true };
    }

    case "paragraph.table": {
      const tableMd = buildMarkdownTable(payload?.rows ?? 3, payload?.cols ?? 3);
      view.dispatch({
        changes: { from, to, insert: tableMd },
        selection: { anchor: from + tableMd.length },
      });
      return { handled: true };
    }

    case "paragraph.hr": {
      const insert = "\n---\n";
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
      });
      return { handled: true };
    }

    case "format.bold":
      wrapInlineSelection(view, "**", "**", "bold");
      return { handled: true };
    case "format.italic":
      wrapInlineSelection(view, "*", "*", "italic");
      return { handled: true };
    case "format.strikethrough":
      wrapInlineSelection(view, "~~", "~~", "strikethrough");
      return { handled: true };
    case "format.highlight":
      wrapInlineSelection(view, "==", "==", "highlight");
      return { handled: true };
    case "format.inlineCode":
      wrapInlineSelection(view, "`", "`", "code");
      return { handled: true };
    case "format.inlineMath":
      wrapInlineSelection(view, "$", "$", "E = mc^2");
      return { handled: true };

    case "format.link": {
      const href = (payload?.href ?? "").trim();
      if (!href) return { handled: false };
      const label = (payload?.text ?? "").trim() || selected || href;
      const insert = `[${label}](${href})`;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
      });
      return { handled: true };
    }

    case "format.image": {
      const src = (payload?.src ?? "").trim();
      if (!src) return { handled: false };
      const alt = (payload?.alt ?? "").trim();
      const insert = `![${alt}](${src})`;
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
      });
      return { handled: true };
    }

    case "format.clearFormat": {
      if (!selected) return { handled: false };
      const cleaned = stripMarkdownInlineFormatting(selected);
      view.dispatch({
        changes: { from, to, insert: cleaned },
        selection: { anchor: from, head: from + cleaned.length },
      });
      return { handled: true };
    }

    default:
      return { handled: false };
  }
}
