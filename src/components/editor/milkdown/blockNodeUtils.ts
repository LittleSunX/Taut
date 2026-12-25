import { closeHistory } from "@milkdown/kit/prose/history";
import { TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

export const BLOCK_DELETE_EVENT = "taut:delete-block";
export const BLOCK_COPY_EVENT = "taut:copy-block";

/**
 * Deletes a standalone block node (such as `code_block` or `math_block`) inside a single
 * ProseMirror transaction so Ctrl+Z cleanly restores it, and guarantees the document
 * always retains a focusable paragraph if it was the only block.
 */
export function deleteBlockNode(view: EditorView, pos: number, nodeSize: number): boolean {
  if (view.isDestroyed) return false;
  const { state } = view;
  if (pos < 0 || pos >= state.doc.content.size) return false;

  const from = pos;
  const to = Math.min(pos + nodeSize, state.doc.content.size);
  let tr = closeHistory(state.tr).delete(from, to);

  const paragraphType = state.schema.nodes.paragraph;
  if (tr.doc.childCount === 0 && paragraphType) {
    tr = tr.insert(0, paragraphType.create());
  }

  const safePos = Math.max(0, Math.min(from, tr.doc.content.size));
  tr = tr.setSelection(TextSelection.near(tr.doc.resolve(safePos)));
  view.dispatch(tr.scrollIntoView());
  view.focus();
  return true;
}

const TRASH_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>`;

export function createBlockDeleteButton(label: string, onDelete: () => void): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "taut-code-block-btn taut-code-block-btn-danger";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.innerHTML = TRASH_SVG;
  btn.addEventListener("mousedown", (e) => {
    // Prevent blur on embedded inputs/textareas before click runs.
    e.preventDefault();
  });
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    onDelete();
  });
  return btn;
}
