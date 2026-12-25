import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";
import { translate } from "@/i18n";
import { useSettingsStore } from "@/stores/settingsStore";

export type CalloutKind = "note" | "tip" | "important" | "warning" | "caution";

const CALLOUT_MARKER_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?=[ \t]*(?:\n|$))/i;

const CALLOUT_SVG_PATHS: Record<CalloutKind, string> = {
  note: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  tip: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  important:
    '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v4"/><path d="M12 15h.01"/>',
  warning:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  caution:
    '<polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
};

const CALLOUT_TITLE_KEYS = {
  note: "callout.note",
  tip: "callout.tip",
  important: "callout.important",
  warning: "callout.warning",
  caution: "callout.caution",
} as const;

export interface ParsedCalloutHeader {
  kind: CalloutKind;
  markerLength: number;
  hasInlineBodyAfterBreak: boolean;
  markerOnlyParagraph: boolean;
}

export function detectCalloutFromFirstParagraph(
  firstParagraph: ProseMirrorNode | null | undefined,
): ParsedCalloutHeader | null {
  if (!firstParagraph || firstParagraph.type.name !== "paragraph") return null;
  const firstChild = firstParagraph.firstChild;
  if (!firstChild || !firstChild.isText || !firstChild.text) return null;

  const text = firstChild.text;
  const match = CALLOUT_MARKER_RE.exec(text);
  if (!match) return null;

  const kind = match[1].toLowerCase() as CalloutKind;
  const rawTokenLen = match[0].length;
  const afterToken = text.slice(rawTokenLen);

  // Case 1: `> [!NOTE]\n> Body...` (soft break inside same paragraph text node)
  const trailingWsAndBreak = /^[ \t]*\n/.exec(afterToken);
  if (trailingWsAndBreak) {
    return {
      kind,
      markerLength: rawTokenLen + trailingWsAndBreak[0].length,
      hasInlineBodyAfterBreak: true,
      markerOnlyParagraph: false,
    };
  }

  // Case 2: `> [!NOTE]` followed by a hardbreak node inside the same paragraph
  if (
    afterToken.trim().length === 0 &&
    firstParagraph.childCount >= 2 &&
    firstParagraph.child(1).type.name === "hardbreak"
  ) {
    return {
      kind,
      markerLength: text.length + firstParagraph.child(1).nodeSize,
      hasInlineBodyAfterBreak: true,
      markerOnlyParagraph: false,
    };
  }

  // Case 3: `> [!NOTE]` is the entire first paragraph (e.g. followed by blank `>` and a second paragraph)
  if (afterToken.trim().length === 0 && firstParagraph.childCount === 1) {
    return {
      kind,
      markerLength: text.length,
      hasInlineBodyAfterBreak: false,
      markerOnlyParagraph: true,
    };
  }

  return null;
}

function createCalloutTitleWidget(kind: CalloutKind, locale: "en" | "zh-CN"): HTMLElement {
  const titleBar = document.createElement("div");
  titleBar.className = "taut-callout-title";
  titleBar.dataset.calloutTitle = kind;
  titleBar.contentEditable = "false";

  const iconWrap = document.createElement("span");
  iconWrap.className = "taut-callout-icon";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${CALLOUT_SVG_PATHS[kind]}</svg>`;

  const label = document.createElement("span");
  label.className = "taut-callout-label";
  label.textContent = translate(locale, CALLOUT_TITLE_KEYS[kind]);

  titleBar.appendChild(iconWrap);
  titleBar.appendChild(label);
  return titleBar;
}

function buildCalloutDecorations(state: EditorState): DecorationSet {
  const decorations: Decoration[] = [];
  const { from: selFrom, to: selTo } = state.selection;
  const locale = useSettingsStore.getState().locale;

  state.doc.descendants((node, pos) => {
    if (node.type.name !== "blockquote") return true;

    const firstPara = node.firstChild;
    const parsed = detectCalloutFromFirstParagraph(firstPara);
    if (!parsed || !firstPara) return true;

    const bqFrom = pos;
    const bqTo = pos + node.nodeSize;
    const firstParaPos = pos + 1;
    const markerFrom = firstParaPos + 1;
    const markerTo = markerFrom + parsed.markerLength;

    // 1. Decorate the blockquote itself with semantic callout classes.
    decorations.push(
      Decoration.node(bqFrom, bqTo, {
        class: `taut-callout taut-callout-${parsed.kind}`,
        "data-callout": parsed.kind,
      }),
    );

    // 2. Insert a crisp non-editable callout header bar at the top of the blockquote.
    decorations.push(
      Decoration.widget(firstParaPos, () => createCalloutTitleWidget(parsed.kind, locale), {
        side: -1,
        key: `callout-title-${parsed.kind}-${locale}`,
        ignoreSelection: true,
      }),
    );

    // 3. Reveal the raw `[!TYPE]` token only when the caret/selection stays strictly
    // inside the marker line; multi-block selections like Ctrl+A keep the callout cleanly folded.
    const cursorInMarker = parsed.markerOnlyParagraph
      ? selFrom >= firstParaPos && selTo <= firstParaPos + firstPara.nodeSize
      : selFrom >= firstParaPos && selTo <= markerTo;

    if (cursorInMarker) {
      decorations.push(
        Decoration.inline(markerFrom, Math.min(markerTo, firstParaPos + firstPara.nodeSize - 1), {
          class: "taut-callout-marker-editing",
        }),
      );
    } else if (parsed.markerOnlyParagraph) {
      // Only collapse the marker paragraph if there is body content after it;
      // keep a subtle editable line if the callout currently has no body yet.
      if (node.childCount > 1) {
        decorations.push(
          Decoration.node(firstParaPos, firstParaPos + firstPara.nodeSize, {
            class: "taut-callout-marker-paragraph-hidden",
          }),
        );
      } else {
        decorations.push(
          Decoration.inline(markerFrom, Math.min(markerTo, firstParaPos + firstPara.nodeSize - 1), {
            class: "taut-callout-marker-editing",
          }),
        );
      }
    } else if (markerTo > markerFrom) {
      decorations.push(
        Decoration.inline(markerFrom, markerTo, {
          class: "taut-callout-marker-hidden",
        }),
      );
    }

    return true;
  });

  if (decorations.length === 0) {
    return DecorationSet.empty;
  }
  return DecorationSet.create(state.doc, decorations);
}

/**
 * Inserts a standard GitHub-style Callout blockquote (`> [!NOTE]\n> ...`) into the editor
 * in a single undoable transaction, wrapping any selected text as the callout body.
 */
export function insertCalloutBlock(view: EditorView, kind: CalloutKind = "note"): boolean {
  const { schema, selection } = view.state;
  const blockquoteType = schema.nodes.blockquote;
  const paragraphType = schema.nodes.paragraph;
  if (!blockquoteType || !paragraphType) return false;

  const tag = `[!${kind.toUpperCase()}]`;
  const selectedText =
    selection.from !== selection.to
      ? view.state.doc.textBetween(selection.from, selection.to, "\n").trim()
      : "";
  const locale = useSettingsStore.getState().locale;
  const bodyText = selectedText || translate(locale, "callout.defaultBody");

  const markerPara = paragraphType.create(null, schema.text(tag));
  const bodyPara = paragraphType.create(null, schema.text(bodyText));
  const calloutNode = blockquoteType.create(null, [markerPara, bodyPara]);

  let tr = view.state.tr.replaceSelectionWith(calloutNode);
  const insertPos = tr.selection.from;

  // Place selection cleanly inside the callout body paragraph so the user can type immediately.
  let bodyStart = -1;
  let bodyEnd = -1;
  tr.doc.nodesBetween(
    Math.max(0, insertPos - calloutNode.nodeSize - 2),
    Math.min(tr.doc.content.size, insertPos + 2),
    (node, pos) => {
      if (node.type.name === "blockquote" && node.childCount >= 2) {
        const first = node.child(0);
        const second = node.child(1);
        if (first.textContent.trim() === tag) {
          bodyStart = pos + 1 + first.nodeSize + 1;
          bodyEnd = bodyStart + second.content.size;
          return false;
        }
      }
      return true;
    },
  );

  if (bodyStart >= 0 && bodyEnd >= bodyStart) {
    tr = tr.setSelection(
      selectedText
        ? TextSelection.create(tr.doc, bodyEnd)
        : TextSelection.create(tr.doc, bodyStart, bodyEnd),
    );
  }

  view.dispatch(tr.scrollIntoView());
  return true;
}

const calloutPluginKey = new PluginKey<DecorationSet>("taut-callout-decorations");

export const calloutPlugin = $prose(
  () =>
    new Plugin<DecorationSet>({
      key: calloutPluginKey,
      state: {
        init(_config, state) {
          return buildCalloutDecorations(state);
        },
        apply(tr, prev, _oldState, newState) {
          if (tr.docChanged || tr.selectionSet || tr.getMeta(calloutPluginKey)) {
            return buildCalloutDecorations(newState);
          }
          return prev;
        },
      },
      view(editorView) {
        const unsub = useSettingsStore.subscribe((state, prev) => {
          if (state.locale !== prev.locale) {
            editorView.dispatch(editorView.state.tr.setMeta(calloutPluginKey, true));
          }
        });
        return {
          destroy() {
            unsub();
          },
        };
      },
      props: {
        decorations(state) {
          return calloutPluginKey.getState(state) ?? DecorationSet.empty;
        },
      },
    }),
);
