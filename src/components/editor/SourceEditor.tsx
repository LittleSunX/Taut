import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState, RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { EditorCommandId, EditorCommandPayload, EditorCommandResult } from "./editor-commands";
import {
  executeSourceCommand,
  getSourceSelectedText,
  moveSelectedSourceLines,
  trySmartPasteUrlInSource,
} from "./source-commands";

export interface SourceSearchHighlightSpec {
  matches: Array<{ start: number; end: number }>;
  activeIndex: number;
}

const MAX_CM_HIGHLIGHTS = 2_000;

// CodeMirror's defaultKeymap binds Mod-/ (toggleComment), Shift-Mod-k (deleteLine),
// and Mod-i (selectParentSyntax), which collide with Taut's global Source Mode toggle,
// Insert Code Block, and Italic shortcuts and would silently mutate lines on keypress.
const SOURCE_CONFLICTING_CM_KEYS = new Set(["Mod-/", "Shift-Mod-k", "Mod-i"]);
export const SAFE_SOURCE_DEFAULT_KEYMAP = defaultKeymap.filter(
  (binding) => !binding.key || !SOURCE_CONFLICTING_CM_KEYS.has(binding.key),
);

const setSourceSearchHighlightsEffect = StateEffect.define<SourceSearchHighlightSpec | null>();

const searchMatchMark = Decoration.mark({ class: "cm-taut-search-match" });
const searchActiveMatchMark = Decoration.mark({
  class: "cm-taut-search-match cm-taut-search-match-active",
});

const sourceSearchHighlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    let next = tr.docChanged ? decorations.map(tr.changes) : decorations;
    for (const effect of tr.effects) {
      if (effect.is(setSourceSearchHighlightsEffect)) {
        const spec = effect.value;
        if (!spec || spec.matches.length === 0) {
          next = Decoration.none;
          continue;
        }
        const docLen = tr.state.doc.length;
        const builder = new RangeSetBuilder<Decoration>();
        const limit = Math.min(spec.matches.length, MAX_CM_HIGHLIGHTS);
        const safeActive = Math.max(0, Math.min(spec.activeIndex, spec.matches.length - 1));
        for (let i = 0; i < limit; i += 1) {
          const m = spec.matches[i];
          const from = Math.max(0, Math.min(m.start, docLen));
          const to = Math.max(from, Math.min(m.end, docLen));
          if (to > from) {
            builder.add(from, to, i === safeActive ? searchActiveMatchMark : searchMatchMark);
          }
        }
        next = builder.finish();
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export interface SourceEditorHandle {
  focus: () => void;
  scrollToLine: (lineNumber: number) => void;
  selectRange: (start: number, end: number) => void;
  setSearchHighlights: (
    spec: SourceSearchHighlightSpec | null,
    options?: { scrollToActive?: boolean },
  ) => void;
  applyTextChanges: (changes: Array<{ from: number; to: number; insert: string }>) => void;
  getScrollRatio: () => number;
  setScrollRatio: (ratio: number) => void;
  executeCommand: (
    commandId: EditorCommandId,
    payload?: EditorCommandPayload,
  ) => Promise<EditorCommandResult>;
  getSelectedText: () => string;
}

export interface SourceEditorProps {
  tabId?: string;
  value: string;
  initialScrollRatio?: number;
  typewriterMode?: boolean;
  onChange: (markdown: string, tabId: string) => void;
  onTopVisibleLineChange?: (line: number) => void;
  onReady?: () => void;
}

const tautMarkdownHighlight = HighlightStyle.define([
  { tag: tags.heading, fontWeight: "700", color: "var(--taut-heading)" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through", opacity: "0.7" },
  { tag: tags.link, color: "var(--taut-accent)", textDecoration: "underline" },
  { tag: tags.url, color: "var(--taut-accent)" },
  { tag: tags.monospace, color: "#0f766e", backgroundColor: "var(--taut-code-bg)" },
  { tag: tags.quote, color: "var(--taut-text-muted)", fontStyle: "italic" },
  { tag: tags.meta, color: "var(--taut-text-muted)" },
  { tag: tags.processingInstruction, color: "var(--taut-text-muted)" },
]);

const tautCmTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--taut-bg)",
    color: "var(--taut-text)",
    fontFamily: "var(--taut-font-mono)",
    fontSize: "14px",
  },
  ".cm-scroller": {
    overflow: "auto",
    lineHeight: "1.75",
    padding: "24px 0 40vh 0",
  },
  ".cm-content": {
    maxWidth: "var(--taut-editor-max-width)",
    margin: "0 auto",
    padding: "0 32px",
    caretColor: "var(--taut-accent)",
  },
  ".cm-gutters": {
    backgroundColor: "transparent",
    borderRight: "none",
    color: "var(--taut-text-muted)",
    opacity: "0.55",
    paddingLeft: "12px",
  },
  ".cm-activeLine": {
    backgroundColor: "rgba(37, 99, 235, 0.04)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "var(--taut-text)",
  },
  "&.cm-focused": {
    outline: "none",
  },
});

const SourceEditor = forwardRef<SourceEditorHandle, SourceEditorProps>(function SourceEditor(
  {
    tabId,
    value,
    initialScrollRatio = 0,
    typewriterMode = false,
    onChange,
    onTopVisibleLineChange,
    onReady,
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const boundTabIdRef = useRef(tabId ?? "");
  const onChangeRef = useRef(onChange);
  const onTopVisibleLineRef = useRef(onTopVisibleLineChange);
  const onReadyRef = useRef(onReady);
  const typewriterRef = useRef(typewriterMode);
  const initialValueRef = useRef(value);
  const lastEmittedValueRef = useRef(value);
  const initialScrollRatioRef = useRef(initialScrollRatio);

  useEffect(() => {
    onChangeRef.current = onChange;
    onTopVisibleLineRef.current = onTopVisibleLineChange;
    onReadyRef.current = onReady;
    typewriterRef.current = typewriterMode;
  }, [onChange, onReady, onTopVisibleLineChange, typewriterMode]);

  useImperativeHandle(ref, () => ({
    focus() {
      viewRef.current?.focus();
    },
    scrollToLine(lineNumber: number) {
      const view = viewRef.current;
      if (!view) return;
      const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
      const line = view.state.doc.line(clamped);
      view.dispatch({
        selection: { anchor: line.from },
        effects: EditorView.scrollIntoView(line.from, { y: "start", yMargin: 48 }),
      });
      view.focus();
    },
    selectRange(start: number, end: number) {
      const view = viewRef.current;
      if (!view) return;
      const docLen = view.state.doc.length;
      const from = Math.max(0, Math.min(start, docLen));
      const to = Math.max(from, Math.min(end, docLen));
      view.dispatch({
        selection: { anchor: from, head: to },
        effects: EditorView.scrollIntoView(from, { y: "center" }),
      });
    },
    setSearchHighlights(spec, options) {
      const view = viewRef.current;
      if (!view) return;
      const effects: StateEffect<unknown>[] = [setSourceSearchHighlightsEffect.of(spec)];
      if (spec && spec.matches.length > 0 && options?.scrollToActive) {
        const safeActive = Math.max(0, Math.min(spec.activeIndex, spec.matches.length - 1));
        const active = spec.matches[safeActive];
        if (active) {
          const docLen = view.state.doc.length;
          const from = Math.max(0, Math.min(active.start, docLen));
          effects.push(EditorView.scrollIntoView(from, { y: "center" }));
        }
      }
      view.dispatch({ effects });
    },
    applyTextChanges(changes) {
      const view = viewRef.current;
      if (!view || changes.length === 0) return;
      view.dispatch({ changes });
    },
    getScrollRatio() {
      const scroller = viewRef.current?.scrollDOM;
      if (!scroller) return 0;
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      if (maxScroll <= 0) return 0;
      return scroller.scrollTop / maxScroll;
    },
    setScrollRatio(ratio: number) {
      const scroller = viewRef.current?.scrollDOM;
      if (!scroller) return;
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      if (maxScroll > 0) {
        scroller.scrollTop = Math.max(0, Math.min(1, ratio)) * maxScroll;
      }
    },
    async executeCommand(commandId: EditorCommandId, payload?: EditorCommandPayload) {
      const view = viewRef.current;
      if (!view) return { handled: false };
      return executeSourceCommand(view, commandId, payload);
    },
    getSelectedText() {
      const view = viewRef.current;
      if (!view) return "";
      return getSourceSelectedText(view);
    },
  }));

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const state = EditorState.create({
      doc: initialValueRef.current,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        sourceSearchHighlightField,
        EditorView.lineWrapping,
        markdown(),
        syntaxHighlighting(tautMarkdownHighlight),
        tautCmTheme,
        keymap.of([
          {
            key: "Alt-ArrowUp",
            run: (v) => moveSelectedSourceLines(v, -1),
          },
          {
            key: "Alt-ArrowDown",
            run: (v) => moveSelectedSourceLines(v, 1),
          },
          indentWithTab,
          ...SAFE_SOURCE_DEFAULT_KEYMAP,
          ...historyKeymap,
        ]),
        EditorView.domEventHandlers({
          paste(event, cmView) {
            const plain = event.clipboardData?.getData("text/plain") ?? "";
            if (plain && trySmartPasteUrlInSource(cmView, plain)) {
              event.preventDefault();
              return true;
            }
            return false;
          },
        }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const nextDoc = update.state.doc.toString();
            lastEmittedValueRef.current = nextDoc;
            onChangeRef.current(nextDoc, boundTabIdRef.current);
          }
          if (typewriterRef.current && (update.selectionSet || update.docChanged)) {
            const head = update.state.selection.main.head;
            requestAnimationFrame(() => {
              const view = viewRef.current;
              if (!view) return;
              const coords = view.coordsAtPos(head);
              if (!coords) return;
              const scrollerRect = view.scrollDOM.getBoundingClientRect();
              const targetY = scrollerRect.top + scrollerRect.height / 2;
              const delta = coords.top - targetY;
              if (Math.abs(delta) > 12) {
                view.scrollDOM.scrollTop += delta;
              }
            });
          }
        }),
      ],
    });

    const view = new EditorView({
      state,
      parent: host,
    });
    viewRef.current = view;
    onReadyRef.current?.();

    const scroller = view.scrollDOM;
    const handleScroll = () => {
      if (!onTopVisibleLineRef.current) return;
      const topBlock = view.lineBlockAtHeight(scroller.scrollTop + 40);
      const lineNumber = view.state.doc.lineAt(topBlock.from).number;
      onTopVisibleLineRef.current(lineNumber);
    };
    scroller.addEventListener("scroll", handleScroll, { passive: true });

    if (initialScrollRatioRef.current > 0) {
      requestAnimationFrame(() => {
        const maxScroll = scroller.scrollHeight - scroller.clientHeight;
        if (maxScroll > 0) {
          scroller.scrollTop = initialScrollRatioRef.current * maxScroll;
        }
      });
    }

    return () => {
      scroller.removeEventListener("scroll", handleScroll);
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Keep external reloads (e.g. Open / Reload after external edit) synced into CodeMirror
  // while skipping O(N) doc.toString() checks during normal typing.
  useEffect(() => {
    const view = viewRef.current;
    if (!view || value === lastEmittedValueRef.current) return;
    const currentDoc = view.state.doc.toString();
    if (value !== currentDoc) {
      lastEmittedValueRef.current = value;
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: value },
      });
    }
  }, [value]);

  return <div ref={hostRef} className="h-full w-full" />;
});

export default SourceEditor;
