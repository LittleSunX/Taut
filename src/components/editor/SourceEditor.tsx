import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { EditorCommandId, EditorCommandPayload, EditorCommandResult } from "./editor-commands";
import { executeSourceCommand, getSourceSelectedText } from "./source-commands";

export interface SourceEditorHandle {
  scrollToLine: (lineNumber: number) => void;
  selectRange: (start: number, end: number) => void;
  getScrollRatio: () => number;
  setScrollRatio: (ratio: number) => void;
  executeCommand: (
    commandId: EditorCommandId,
    payload?: EditorCommandPayload,
  ) => Promise<EditorCommandResult>;
  getSelectedText: () => string;
}

export interface SourceEditorProps {
  value: string;
  initialScrollRatio?: number;
  typewriterMode?: boolean;
  onChange: (markdown: string) => void;
  onTopVisibleLineChange?: (line: number) => void;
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
  { value, initialScrollRatio = 0, typewriterMode = false, onChange, onTopVisibleLineChange },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onTopVisibleLineRef = useRef(onTopVisibleLineChange);
  const typewriterRef = useRef(typewriterMode);
  const initialValueRef = useRef(value);
  const lastEmittedValueRef = useRef(value);
  const initialScrollRatioRef = useRef(initialScrollRatio);

  useEffect(() => {
    onChangeRef.current = onChange;
    onTopVisibleLineRef.current = onTopVisibleLineChange;
    typewriterRef.current = typewriterMode;
  }, [onChange, onTopVisibleLineChange, typewriterMode]);

  useImperativeHandle(ref, () => ({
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
        EditorView.lineWrapping,
        markdown(),
        syntaxHighlighting(tautMarkdownHighlight),
        tautCmTheme,
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const nextDoc = update.state.doc.toString();
            lastEmittedValueRef.current = nextDoc;
            onChangeRef.current(nextDoc);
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
