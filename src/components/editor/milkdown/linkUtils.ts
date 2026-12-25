import type { Mark } from "@milkdown/kit/prose/model";
import { type EditorState, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

export interface ActiveLinkRange {
  from: number;
  to: number;
  href: string;
  title: string;
  text: string;
}

function sameLinkMark(a: Mark | undefined, b: Mark | undefined): boolean {
  if (!a || !b) return false;
  return a.type === b.type && a.attrs.href === b.attrs.href && a.attrs.title === b.attrs.title;
}

/**
 * Finds the full document range of the `link` mark at the current caret/selection,
 * expanding across adjacent formatted text nodes that share the same link target.
 */
export function findActiveLinkRange(
  state: EditorState,
  options?: { includeBoundaryBefore?: boolean },
): ActiveLinkRange | null {
  const linkType = state.schema.marks.link;
  if (!linkType) return null;

  const { $from } = state.selection;
  const parent = $from.parent;
  if (!parent.isTextblock) return null;

  const parentStart = $from.start();
  const offset = $from.parentOffset;

  // Walk direct inline children of the active textblock to locate the child containing `offset`.
  interface ChildSpan {
    start: number;
    end: number;
    linkMark: Mark | undefined;
  }

  const spans: ChildSpan[] = [];
  let cursor = 0;
  parent.forEach((child) => {
    const start = cursor;
    const end = cursor + child.nodeSize;
    const linkMark = child.isText ? child.marks.find((m) => m.type === linkType) : undefined;
    spans.push({ start, end, linkMark });
    cursor = end;
  });

  // Prefer the span strictly covering `offset` (start <= offset < end); optionally allow right boundary.
  let hitIdx = spans.findIndex((s) => s.linkMark && offset >= s.start && offset < s.end);
  if (hitIdx === -1 && offset > 0) {
    const prevIdx = spans.findIndex((s) => s.linkMark && offset === s.end);
    if (prevIdx !== -1 && (options?.includeBoundaryBefore || !state.selection.empty)) {
      hitIdx = prevIdx;
    }
  }
  if (hitIdx === -1) return null;

  const targetMark = spans[hitIdx].linkMark;
  if (!targetMark) return null;

  let firstIdx = hitIdx;
  while (firstIdx > 0 && sameLinkMark(spans[firstIdx - 1].linkMark, targetMark)) {
    firstIdx -= 1;
  }
  let lastIdx = hitIdx;
  while (lastIdx < spans.length - 1 && sameLinkMark(spans[lastIdx + 1].linkMark, targetMark)) {
    lastIdx += 1;
  }

  const from = parentStart + spans[firstIdx].start;
  const to = parentStart + spans[lastIdx].end;
  const text = state.doc.textBetween(from, to, "");

  return {
    from,
    to,
    href: String(targetMark.attrs.href ?? ""),
    title: String(targetMark.attrs.title ?? ""),
    text,
  };
}

/**
 * Updates link href (and optionally display text) in a single undoable ProseMirror transaction.
 */
export function updateLinkAtRange(
  view: EditorView,
  range: ActiveLinkRange,
  next: { text: string; href: string },
): boolean {
  const linkType = view.state.schema.marks.link;
  if (!linkType) return false;

  const nextHref = next.href.trim();
  if (!nextHref) return false;
  const nextText = next.text.trim() || nextHref;

  const newMark = linkType.create({ href: nextHref, title: range.title });
  const tr = view.state.tr;

  if (nextText === range.text) {
    // Only href changed: preserve any nested bold/italic/code marks inside the link text.
    tr.removeMark(range.from, range.to, linkType);
    tr.addMark(range.from, range.to, newMark);
  } else {
    // Preserve non-link marks from the start of the link when updating label text.
    const existingMarks = view.state.doc
      .resolve(Math.min(range.from + 1, range.to))
      .marks()
      .filter((m) => m.type !== linkType);
    const textNode = view.state.schema.text(nextText, [...existingMarks, newMark]);
    tr.replaceWith(range.from, range.to, textNode);
    const insidePos = range.from + (nextText.length > 1 ? 1 : 0);
    tr.setSelection(TextSelection.create(tr.doc, insidePos));
  }

  view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * Removes the `link` mark across the full link span while preserving the text
 * in a single undoable ProseMirror transaction.
 */
export function unlinkAtRange(view: EditorView, range: ActiveLinkRange): boolean {
  const linkType = view.state.schema.marks.link;
  if (!linkType) return false;

  const tr = view.state.tr.removeMark(range.from, range.to, linkType).removeStoredMark(linkType);
  view.dispatch(tr);
  return true;
}
