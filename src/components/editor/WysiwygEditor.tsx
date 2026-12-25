import { editorViewCtx, type Editor } from "@milkdown/kit/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { resolveAssetUrl, resolveSrcset, type Platform } from "@/services/asset-url";
import { isTauriRuntime, revealLocalImage, trashLocalImage } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import type { EditorCommandId, EditorCommandPayload, EditorCommandResult } from "./editor-commands";
import { ImagePopover, type ImagePopoverTarget } from "./ImagePopover";
import { LinkPopover, type LinkPopoverState } from "./LinkPopover";
import { deleteBlockNode } from "./milkdown/blockNodeUtils";
import { createMilkdownEditor } from "./milkdown/createMilkdownEditor";
import { executeWysiwygCommand, getWysiwygSelectedText } from "./milkdown/executeWysiwygCommand";
import {
  findActiveLinkRange,
  unlinkAtRange,
  updateLinkAtRange,
  type ActiveLinkRange,
} from "./milkdown/linkUtils";
import {
  replaceActiveWysiwygMatch,
  replaceAllWysiwygMatches,
  setWysiwygSearchHighlight,
  type SearchHighlightQuery,
  type SearchMatchSummary,
} from "./milkdown/searchHighlightPlugin";
import { TableToolbar, type TableAlignment, type TableToolbarPosition } from "./TableToolbar";

function slugifyHeadingText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

export interface WysiwygEditorHandle {
  focus: () => void;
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
    const [linkPopoverState, setLinkPopoverState] = useState<LinkPopoverState | null>(null);
    const [imagePopoverTarget, setImagePopoverTarget] = useState<ImagePopoverTarget | null>(null);
    const activeImageElRef = useRef<HTMLImageElement | null>(null);
    const docFilePath = useEditorStore((s) => s.filePath);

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

    const updateLinkPopover = useCallback(
      (explicitAnchorEl?: HTMLAnchorElement | null) => {
        const container = containerRef.current;
        const editor = editorInstanceRef.current;
        if (!container || !editor) {
          setLinkPopoverState(null);
          return;
        }

        // Keep popover mounted while the user is actively typing inside its inline edit form.
        const activeEl = document.activeElement;
        if (
          !explicitAnchorEl &&
          activeEl instanceof Element &&
          activeEl.closest('[data-taut-link-popover="true"]')
        ) {
          return;
        }

        let view;
        try {
          view = editor.ctx.get(editorViewCtx);
        } catch {
          setLinkPopoverState(null);
          return;
        }

        const sel = window.getSelection();
        let anchorEl: HTMLAnchorElement | null = explicitAnchorEl ?? null;
        if (
          !anchorEl &&
          sel &&
          sel.rangeCount > 0 &&
          sel.anchorNode &&
          container.contains(sel.anchorNode)
        ) {
          const domNode =
            sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode.parentElement;
          anchorEl = domNode?.closest<HTMLAnchorElement>("a[href]") ?? null;
        }

        if (!anchorEl || !container.contains(anchorEl)) {
          setLinkPopoverState(null);
          return;
        }

        const range = findActiveLinkRange(view.state, {
          includeBoundaryBefore: Boolean(explicitAnchorEl),
        });
        if (!range) {
          setLinkPopoverState(null);
          return;
        }

        const rect = anchorEl.getBoundingClientRect();
        const scroller = scrollContainerRef?.current;
        const scrollerRect = scroller
          ? scroller.getBoundingClientRect()
          : { top: 44, bottom: window.innerHeight - 28 };
        if (rect.bottom < scrollerRect.top + 8 || rect.top > scrollerRect.bottom - 8) {
          setLinkPopoverState(null);
          return;
        }

        setLinkPopoverState({
          range,
          anchorRect: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
          },
        });
      },
      [scrollContainerRef],
    );

    const handleOpenLinkHref = useCallback((rawHref: string) => {
      const href = rawHref.trim();
      if (!href) return;

      if (href.startsWith("#")) {
        const container = containerRef.current;
        if (!container) return;
        let targetSlug = href.slice(1);
        try {
          targetSlug = decodeURIComponent(targetSlug);
        } catch {
          // Keep raw fragment if malformed
        }
        const normalizedTarget = slugifyHeadingText(targetSlug);
        const headings = Array.from(
          container.querySelectorAll<HTMLElement>(
            ".ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4, .ProseMirror h5, .ProseMirror h6",
          ),
        );
        const matched = headings.find(
          (h) => slugifyHeadingText(h.textContent ?? "") === normalizedTarget,
        );
        matched?.scrollIntoView({ behavior: "smooth", block: "start" });
        setLinkPopoverState(null);
        return;
      }

      if (/^(?:https?:|mailto:)/i.test(href)) {
        if (isTauriRuntime()) {
          void openUrl(href);
        } else {
          window.open(href, "_blank", "noopener,noreferrer");
        }
      }
    }, []);

    const handleSaveLink = useCallback(
      (range: ActiveLinkRange, next: { text: string; href: string }) => {
        const editor = editorInstanceRef.current;
        if (!editor) return;
        const view = editor.ctx.get(editorViewCtx);
        updateLinkAtRange(view, range, next);
        view.focus();
        requestAnimationFrame(() => updateLinkPopover());
      },
      [updateLinkPopover],
    );

    const handleUnlink = useCallback((range: ActiveLinkRange) => {
      const editor = editorInstanceRef.current;
      if (!editor) return;
      const view = editor.ctx.get(editorViewCtx);
      unlinkAtRange(view, range);
      setLinkPopoverState(null);
      view.focus();
    }, []);

    const openImagePopoverForElement = useCallback(
      (imgEl: HTMLImageElement) => {
        const container = containerRef.current;
        const editor = editorInstanceRef.current;
        if (!container || !editor || !container.contains(imgEl)) {
          setImagePopoverTarget(null);
          activeImageElRef.current = null;
          return;
        }
        let view;
        try {
          view = editor.ctx.get(editorViewCtx);
        } catch {
          setImagePopoverTarget(null);
          return;
        }
        let pos: number;
        try {
          pos = view.posAtDOM(imgEl, 0);
        } catch {
          setImagePopoverTarget(null);
          return;
        }
        let node = view.state.doc.nodeAt(pos);
        if (!node || node.type.name !== "image") {
          const prevNode = pos > 0 ? view.state.doc.nodeAt(pos - 1) : null;
          if (prevNode && prevNode.type.name === "image") {
            pos -= 1;
            node = prevNode;
          } else {
            setImagePopoverTarget(null);
            return;
          }
        }
        const rect = imgEl.getBoundingClientRect();
        const scroller = scrollContainerRef?.current;
        const scrollerRect = scroller
          ? scroller.getBoundingClientRect()
          : { top: 44, bottom: window.innerHeight - 28 };
        if (rect.bottom < scrollerRect.top + 8 || rect.top > scrollerRect.bottom - 8) {
          setImagePopoverTarget(null);
          return;
        }

        activeImageElRef.current = imgEl;
        setLinkPopoverState(null);
        setImagePopoverTarget({
          pos,
          nodeSize: node.nodeSize,
          src: String(node.attrs.src ?? ""),
          alt: String(node.attrs.alt ?? ""),
          title: String(node.attrs.title ?? ""),
          anchorRect: {
            top: rect.top,
            bottom: rect.bottom,
            left: rect.left,
            right: rect.right,
          },
        });
      },
      [scrollContainerRef],
    );

    const handleUpdateImage = useCallback(
      (target: ImagePopoverTarget, next: { src: string; alt: string }) => {
        const editor = editorInstanceRef.current;
        if (!editor) return;
        const view = editor.ctx.get(editorViewCtx);
        const node = view.state.doc.nodeAt(target.pos);
        if (!node || node.type.name !== "image") {
          setImagePopoverTarget(null);
          return;
        }
        view.dispatch(
          view.state.tr.setNodeMarkup(target.pos, undefined, {
            ...node.attrs,
            src: next.src,
            alt: next.alt,
          }),
        );
        view.focus();
        requestAnimationFrame(() => {
          const el = activeImageElRef.current;
          if (el && containerRef.current?.contains(el)) {
            openImagePopoverForElement(el);
          } else {
            setImagePopoverTarget(null);
          }
        });
      },
      [openImagePopoverForElement],
    );

    const handleRevealImage = useCallback((rawSrc: string) => {
      const token = assetTokenRef.current;
      if (!token) return;
      void revealLocalImage(token, rawSrc).catch((err) => {
        useEditorStore.getState().showNotice({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
        });
      });
    }, []);

    const handleDeleteImageNode = useCallback((target: ImagePopoverTarget) => {
      const editor = editorInstanceRef.current;
      if (!editor) return;
      const view = editor.ctx.get(editorViewCtx);
      const node = view.state.doc.nodeAt(target.pos);
      if (node && node.type.name === "image") {
        deleteBlockNode(view, target.pos, node.nodeSize);
      }
      activeImageElRef.current = null;
      setImagePopoverTarget(null);
    }, []);

    const handleDeleteAndTrashImage = useCallback(
      (target: ImagePopoverTarget) => {
        const currentDocPath = useEditorStore.getState().filePath;
        handleDeleteImageNode(target);
        if (!currentDocPath) return;
        void trashLocalImage(currentDocPath, target.src).catch((err) => {
          useEditorStore.getState().showNotice({
            kind: "error",
            text: err instanceof Error ? err.message : String(err),
          });
        });
      },
      [handleDeleteImageNode],
    );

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
      focus() {
        const editor = editorInstanceRef.current;
        if (!editor) return;
        try {
          editor.ctx.get(editorViewCtx).focus();
        } catch {
          // Editor not yet ready or already destroyed
        }
      },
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

    // Re-render DOM img/source elements cleanly if assetToken/platform arrives asynchronously
    // after editor mount (without touching ProseMirror document state or dirty flag).
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const images = container.querySelectorAll<HTMLImageElement>("img[data-raw-src]");
      images.forEach((img) => {
        const raw = img.dataset.rawSrc ?? "";
        const nextSrc = resolveAssetUrl(raw, assetToken, platform);
        if (img.getAttribute("src") !== nextSrc) {
          img.setAttribute("src", nextSrc);
        }
      });

      const sources = container.querySelectorAll<HTMLSourceElement>("source[data-raw-srcset]");
      sources.forEach((source) => {
        const rawSrcset = source.dataset.rawSrcset ?? "";
        const nextSrcset = resolveSrcset(rawSrcset, assetToken, platform);
        if (source.getAttribute("srcset") !== nextSrcset) {
          source.setAttribute("srcset", nextSrcset);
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

    // Track active table selection for floating TableToolbar & link clicks for LinkPopover.
    useEffect(() => {
      const container = containerRef.current;
      const scroller = scrollContainerRef?.current;
      if (!container) return;

      const flashFootnoteTarget = (el: HTMLElement) => {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.remove("taut-footnote-flash");
        void el.offsetWidth;
        el.classList.add("taut-footnote-flash");
        window.setTimeout(() => {
          el.classList.remove("taut-footnote-flash");
        }, 1200);
      };

      const handleClick = (event: MouseEvent) => {
        const target = event.target instanceof Element ? event.target : null;

        // GFM Footnote reference -> jump smoothly to its bottom definition
        const footnoteRef = target?.closest<HTMLElement>('sup[data-type="footnote_reference"]');
        if (footnoteRef) {
          const label = footnoteRef.dataset.label;
          if (label) {
            const defs = Array.from(
              container.querySelectorAll<HTMLElement>('dl[data-type="footnote_definition"]'),
            );
            const matchedDef = defs.find((d) => d.dataset.label === label);
            if (matchedDef) {
              event.preventDefault();
              flashFootnoteTarget(matchedDef);
              return;
            }
          }
        }

        // GFM Footnote definition label -> jump smoothly back to the first reference
        const footnoteLabel = target?.closest<HTMLElement>(
          'dl[data-type="footnote_definition"] > dt',
        );
        if (footnoteLabel) {
          const defEl = footnoteLabel.parentElement;
          const label = defEl?.dataset.label;
          if (label) {
            const refs = Array.from(
              container.querySelectorAll<HTMLElement>('sup[data-type="footnote_reference"]'),
            );
            const matchedRef = refs.find((r) => r.dataset.label === label);
            if (matchedRef) {
              event.preventDefault();
              flashFootnoteTarget(matchedRef);
              return;
            }
          }
        }

        const imgEl = target?.closest<HTMLImageElement>("img.taut-image");
        if (imgEl) {
          event.preventDefault();
          openImagePopoverForElement(imgEl);
          return;
        }
        activeImageElRef.current = null;
        setImagePopoverTarget(null);

        const anchor = target?.closest<HTMLAnchorElement>("a[href]");
        if (anchor) {
          event.preventDefault();
          const href = anchor.getAttribute("href")?.trim() ?? "";
          if (event.ctrlKey || event.metaKey || anchor.closest(".taut-raw-html")) {
            handleOpenLinkHref(href);
            return;
          }
          requestAnimationFrame(() => {
            updateTableToolbar();
            updateLinkPopover(anchor);
          });
          return;
        }
        requestAnimationFrame(() => {
          updateTableToolbar();
          updateLinkPopover();
        });
      };

      const handleOutsideMouseDown = (event: MouseEvent) => {
        const target = event.target as Node | null;
        if (!target) return;
        if (
          target instanceof Element &&
          (target.closest('[data-taut-link-popover="true"]') ||
            target.closest('[data-taut-image-popover="true"]'))
        ) {
          return;
        }
        if (!container.contains(target)) {
          setLinkPopoverState(null);
          activeImageElRef.current = null;
          setImagePopoverTarget(null);
        }
      };

      const handleScrollOrResize = () =>
        requestAnimationFrame(() => {
          updateTableToolbar();
          updateLinkPopover();
          const el = activeImageElRef.current;
          if (el && container.contains(el)) {
            openImagePopoverForElement(el);
          }
        });

      const scheduleUpdate = () =>
        requestAnimationFrame(() => {
          updateTableToolbar();
          updateLinkPopover();
        });

      const handleKeyUp = (event: KeyboardEvent) => {
        if (event.key === "Escape") return;
        scheduleUpdate();
      };

      document.addEventListener("selectionchange", scheduleUpdate);
      document.addEventListener("mousedown", handleOutsideMouseDown);
      container.addEventListener("click", handleClick);
      container.addEventListener("keyup", handleKeyUp);
      scroller?.addEventListener("scroll", handleScrollOrResize, { passive: true });
      window.addEventListener("scroll", handleScrollOrResize, { capture: true, passive: true });
      window.addEventListener("resize", handleScrollOrResize);

      return () => {
        document.removeEventListener("selectionchange", scheduleUpdate);
        document.removeEventListener("mousedown", handleOutsideMouseDown);
        container.removeEventListener("click", handleClick);
        container.removeEventListener("keyup", handleKeyUp);
        scroller?.removeEventListener("scroll", handleScrollOrResize);
        window.removeEventListener("scroll", handleScrollOrResize, { capture: true });
        window.removeEventListener("resize", handleScrollOrResize);
      };
    }, [
      handleOpenLinkHref,
      openImagePopoverForElement,
      scrollContainerRef,
      updateLinkPopover,
      updateTableToolbar,
    ]);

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
        <LinkPopover
          state={linkPopoverState}
          onOpenHref={handleOpenLinkHref}
          onSave={handleSaveLink}
          onUnlink={handleUnlink}
          onClose={() => setLinkPopoverState(null)}
        />
        <ImagePopover
          target={imagePopoverTarget}
          canRevealLocal={Boolean(assetToken)}
          canTrashLocal={Boolean(docFilePath)}
          onUpdate={handleUpdateImage}
          onRevealLocal={handleRevealImage}
          onDeleteNode={handleDeleteImageNode}
          onDeleteAndTrash={handleDeleteAndTrashImage}
          onClose={() => {
            activeImageElRef.current = null;
            setImagePopoverTarget(null);
          }}
        />
      </>
    );
  },
);
