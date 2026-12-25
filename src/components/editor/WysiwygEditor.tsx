import { editorViewCtx, type Editor } from "@milkdown/kit/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { resolveAssetUrl, type Platform } from "@/services/asset-url";
import { isTauriRuntime } from "@/services/tauri-api";
import type { EditorCommandId, EditorCommandPayload, EditorCommandResult } from "./editor-commands";
import { createMilkdownEditor } from "./milkdown/createMilkdownEditor";
import { executeWysiwygCommand, getWysiwygSelectedText } from "./milkdown/executeWysiwygCommand";
import {
  replaceActiveWysiwygMatch,
  replaceAllWysiwygMatches,
  setWysiwygSearchHighlight,
  type SearchHighlightQuery,
  type SearchMatchSummary,
} from "./milkdown/searchHighlightPlugin";
import { TableToolbar, type TableAlignment, type TableToolbarPosition } from "./TableToolbar";

export interface WysiwygEditorHandle {
  scrollToHeadingIndex: (index: number) => void;
  getHeadingElements: () => HTMLElement[];
  executeCommand: (
    commandId: EditorCommandId,
    payload?: EditorCommandPayload,
  ) => Promise<EditorCommandResult>;
  getSelectedText: () => string;
  setSearchHighlight: (
    spec: SearchHighlightQuery | null,
    options?: { scrollToActive?: boolean },
  ) => SearchMatchSummary | null;
  replaceActiveMatch: (replacement: string) => SearchMatchSummary | null;
  replaceAllMatches: (replacement: string) => SearchMatchSummary | null;
}

export interface WysiwygEditorProps {
  initialContent: string;
  assetToken: string | null;
  platform: Platform;
  focusMode?: boolean;
  typewriterMode?: boolean;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  onSaveImage?: (bytes: number[], ext: string, alt: string) => Promise<string | null>;
  onChange?: (markdown: string) => void;
  onReady?: () => void;
}

export const WysiwygEditor = forwardRef<WysiwygEditorHandle, WysiwygEditorProps>(
  function WysiwygEditor(
    {
      initialContent,
      assetToken,
      platform,
      focusMode = false,
      typewriterMode = false,
      scrollContainerRef,
      onSaveImage,
      onChange,
      onReady,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const editorInstanceRef = useRef<Editor | null>(null);
    const assetTokenRef = useRef(assetToken);
    const platformRef = useRef(platform);
    const onSaveImageRef = useRef(onSaveImage);
    const onChangeRef = useRef(onChange);
    const onReadyRef = useRef(onReady);
    const initialContentRef = useRef(initialContent);
    const [tableToolbarPos, setTableToolbarPos] = useState<TableToolbarPosition | null>(null);

    const updateTableToolbar = useCallback(() => {
      const container = containerRef.current;
      if (!container) {
        setTableToolbarPos(null);
        return;
      }

      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !container.contains(sel.anchorNode)) {
        setTableToolbarPos(null);
        return;
      }

      const anchorEl =
        sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode.parentElement;
      const tableEl = anchorEl?.closest("table");
      if (!tableEl || !container.contains(tableEl)) {
        setTableToolbarPos(null);
        return;
      }

      const tableRect = tableEl.getBoundingClientRect();
      const scroller = scrollContainerRef?.current;
      const scrollerRect = scroller
        ? scroller.getBoundingClientRect()
        : { top: 44, bottom: window.innerHeight - 28, left: 0, right: window.innerWidth };

      if (tableRect.bottom < scrollerRect.top + 16 || tableRect.top > scrollerRect.bottom - 16) {
        setTableToolbarPos(null);
        return;
      }

      const toolbarWidth = 310;
      const top = Math.max(scrollerRect.top + 6, tableRect.top - 38);
      const left = Math.max(
        scrollerRect.left + 8,
        Math.min(tableRect.left, scrollerRect.right - toolbarWidth - 8),
      );
      const cellEl = anchorEl?.closest<HTMLElement>("td, th");
      const rawAlign = (
        cellEl?.style.textAlign ||
        cellEl?.getAttribute("align") ||
        "left"
      ).toLowerCase();
      const activeAlign: TableAlignment =
        rawAlign === "center" || rawAlign === "right" ? rawAlign : "left";

      setTableToolbarPos({ left, top, activeAlign });
    }, [scrollContainerRef]);

    const handleTableAction = useCallback(
      (commandId: EditorCommandId) => {
        const editor = editorInstanceRef.current;
        if (!editor) return;
        void executeWysiwygCommand(editor, commandId).then(() => {
          requestAnimationFrame(updateTableToolbar);
        });
      },
      [updateTableToolbar],
    );

    useEffect(() => {
      assetTokenRef.current = assetToken;
      platformRef.current = platform;
      onSaveImageRef.current = onSaveImage;
      onChangeRef.current = onChange;
      onReadyRef.current = onReady;
    }, [assetToken, platform, onSaveImage, onChange, onReady]);

    useImperativeHandle(ref, () => ({
      scrollToHeadingIndex(index: number) {
        const container = containerRef.current;
        if (!container) return;
        const headings = container.querySelectorAll<HTMLElement>(
          ".ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4, .ProseMirror h5, .ProseMirror h6",
        );
        const target = headings[index];
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      },
      getHeadingElements() {
        const container = containerRef.current;
        if (!container) return [];
        return Array.from(
          container.querySelectorAll<HTMLElement>(
            ".ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4, .ProseMirror h5, .ProseMirror h6",
          ),
        );
      },
      async executeCommand(commandId: EditorCommandId, payload?: EditorCommandPayload) {
        const editor = editorInstanceRef.current;
        if (!editor) return { handled: false };
        return executeWysiwygCommand(editor, commandId, payload);
      },
      getSelectedText() {
        const editor = editorInstanceRef.current;
        if (!editor) return "";
        return getWysiwygSelectedText(editor);
      },
      setSearchHighlight(spec, options) {
        const editor = editorInstanceRef.current;
        if (!editor) return null;
        const view = editor.ctx.get(editorViewCtx);
        return setWysiwygSearchHighlight(view, spec, options);
      },
      replaceActiveMatch(replacement) {
        const editor = editorInstanceRef.current;
        if (!editor) return null;
        const view = editor.ctx.get(editorViewCtx);
        return replaceActiveWysiwygMatch(view, replacement);
      },
      replaceAllMatches(replacement) {
        const editor = editorInstanceRef.current;
        if (!editor) return null;
        const view = editor.ctx.get(editorViewCtx);
        return replaceAllWysiwygMatches(view, replacement).summary;
      },
    }));

    // Re-render DOM img elements cleanly if assetToken/platform arrives asynchronously
    // after editor mount (without touching ProseMirror document state or dirty flag).
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const images = container.querySelectorAll<HTMLImageElement>("img[data-raw-src]");
      images.forEach((img) => {
        const raw = img.dataset.rawSrc ?? "";
        const nextSrc = resolveAssetUrl(raw, assetToken, platform);
        if (img.getAttribute("src") !== nextSrc) {
          img.src = nextSrc;
        }
      });
    }, [assetToken, platform]);

    // Typewriter Mode: gently center the active caret line vertically inside scroll container.
    useEffect(() => {
      if (!typewriterMode) return;
      const container = containerRef.current;
      const scroller = scrollContainerRef?.current;
      if (!container || !scroller) return;

      const centerCaret = () => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !container.contains(sel.anchorNode)) {
          return;
        }
        const range = sel.getRangeAt(0).cloneRange();
        range.collapse(true);
        const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
        if (!rect || (rect.top === 0 && rect.height === 0)) {
          return;
        }
        const scrollerRect = scroller.getBoundingClientRect();
        const targetCenter = scrollerRect.top + scrollerRect.height / 2;
        const delta = rect.top - targetCenter;
        if (Math.abs(delta) > 16) {
          scroller.scrollTo({
            top: scroller.scrollTop + delta,
            behavior: "smooth",
          });
        }
      };

      container.addEventListener("keyup", centerCaret);
      container.addEventListener("mouseup", centerCaret);
      return () => {
        container.removeEventListener("keyup", centerCaret);
        container.removeEventListener("mouseup", centerCaret);
      };
    }, [scrollContainerRef, typewriterMode]);

    // Track active table selection for floating TableToolbar & Ctrl/Cmd+Click external link open.
    useEffect(() => {
      const container = containerRef.current;
      const scroller = scrollContainerRef?.current;
      if (!container) return;

      const handleClick = (event: MouseEvent) => {
        const target = event.target instanceof HTMLElement ? event.target : null;
        const anchor = target?.closest<HTMLAnchorElement>("a[href]");
        if (anchor && (event.ctrlKey || event.metaKey)) {
          const href = anchor.getAttribute("href")?.trim() ?? "";
          if (/^https?:\/\//i.test(href)) {
            event.preventDefault();
            if (isTauriRuntime()) {
              void openUrl(href);
            } else {
              window.open(href, "_blank", "noopener,noreferrer");
            }
            return;
          }
        }
        requestAnimationFrame(updateTableToolbar);
      };

      const scheduleUpdate = () => requestAnimationFrame(updateTableToolbar);

      document.addEventListener("selectionchange", scheduleUpdate);
      container.addEventListener("click", handleClick);
      container.addEventListener("keyup", scheduleUpdate);
      scroller?.addEventListener("scroll", scheduleUpdate, { passive: true });
      window.addEventListener("scroll", scheduleUpdate, { capture: true, passive: true });
      window.addEventListener("resize", scheduleUpdate);

      return () => {
        document.removeEventListener("selectionchange", scheduleUpdate);
        container.removeEventListener("click", handleClick);
        container.removeEventListener("keyup", scheduleUpdate);
        scroller?.removeEventListener("scroll", scheduleUpdate);
        window.removeEventListener("scroll", scheduleUpdate, { capture: true });
        window.removeEventListener("resize", scheduleUpdate);
      };
    }, [scrollContainerRef, updateTableToolbar]);

    useEffect(() => {
      const root = containerRef.current;
      if (!root) return;

      let cancelled = false;
      let hydrated = false;
      let instance: Editor | null = null;

      // Clear container in case React 19 StrictMode mounts twice back-to-back.
      root.innerHTML = "";

      void createMilkdownEditor({
        root,
        defaultValue: initialContentRef.current,
        getAssetToken: () => assetTokenRef.current,
        getPlatform: () => platformRef.current,
        onSaveImage: (bytes, ext, alt) =>
          onSaveImageRef.current ? onSaveImageRef.current(bytes, ext, alt) : Promise.resolve(null),
        onChange: (md) => {
          if (!hydrated || cancelled) {
            return;
          }
          onChangeRef.current?.(md);
        },
      }).then((editor) => {
        if (cancelled) {
          void editor.destroy();
          return;
        }
        instance = editor;
        editorInstanceRef.current = editor;
        // Enable dirty change tracking only after initial ProseMirror hydration settles.
        queueMicrotask(() => {
          if (!cancelled) {
            hydrated = true;
            onReadyRef.current?.();
          }
        });
      });

      return () => {
        cancelled = true;
        hydrated = false;
        const toDestroy = instance;
        instance = null;
        editorInstanceRef.current = null;
        if (toDestroy) {
          void toDestroy.destroy();
        }
        root.innerHTML = "";
      };
    }, []);

    return (
      <>
        <div
          ref={containerRef}
          className={`taut-editor mx-auto w-full px-8 py-10 ${focusMode ? "taut-focus-mode" : ""} ${
            typewriterMode ? "pb-[45vh] pt-[30vh]" : ""
          }`}
          style={{ maxWidth: "var(--taut-editor-max-width)" }}
        />
        <TableToolbar position={tableToolbarPos} onExecute={handleTableAction} />
      </>
    );
  },
);
