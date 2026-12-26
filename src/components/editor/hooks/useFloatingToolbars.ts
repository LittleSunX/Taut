import { editorViewCtx, type Editor } from "@milkdown/kit/core";
import { closeHistory } from "@milkdown/kit/prose/history";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { isTauriRuntime, revealLocalImage, trashLocalImage } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import type { EditorCommandId } from "../editor-commands";
import type { ImagePopoverTarget } from "../ImagePopover";
import type { LinkPopoverState } from "../LinkPopover";
import { deleteBlockNode } from "../milkdown/blockNodeUtils";
import { executeWysiwygCommand } from "../milkdown/executeWysiwygCommand";
import { tryHandleFootnoteClick } from "../milkdown/footnoteNavigation";
import {
  findActiveLinkRange,
  unlinkAtRange,
  updateLinkAtRange,
  type ActiveLinkRange,
} from "../milkdown/linkUtils";
import { getMarkdownHeadingElements } from "../milkdown/tocPlugin";
import type { TableAlignment, TableToolbarPosition } from "../TableToolbar";

function slugifyHeadingText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

export interface UseFloatingToolbarsParams {
  containerRef: RefObject<HTMLDivElement | null>;
  editorInstanceRef: RefObject<Editor | null>;
  assetTokenRef: RefObject<string | null>;
  scrollContainerRef?: RefObject<HTMLElement | null>;
}

/**
 * Coordinates WYSIWYG floating contextual UI: TableToolbar, LinkPopover,
 * ImagePopover, and GFM footnote click jumps.
 */
export function useFloatingToolbars({
  containerRef,
  editorInstanceRef,
  assetTokenRef,
  scrollContainerRef,
}: UseFloatingToolbarsParams) {
  const [tableToolbarPos, setTableToolbarPos] = useState<TableToolbarPosition | null>(null);
  const [linkPopoverState, setLinkPopoverState] = useState<LinkPopoverState | null>(null);
  const [imagePopoverTarget, setImagePopoverTarget] = useState<ImagePopoverTarget | null>(null);
  const activeImageElRef = useRef<HTMLImageElement | null>(null);
  const toolbarRafRef = useRef<number | null>(null);
  const latestLinkKeyRef = useRef<string | null>(null);
  const dismissedLinkKeyRef = useRef<string | null>(null);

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
  }, [containerRef, scrollContainerRef]);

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
        latestLinkKeyRef.current = null;
        dismissedLinkKeyRef.current = null;
        setLinkPopoverState(null);
        return;
      }

      const range = findActiveLinkRange(view.state, {
        includeBoundaryBefore: Boolean(explicitAnchorEl),
      });
      if (!range) {
        latestLinkKeyRef.current = null;
        dismissedLinkKeyRef.current = null;
        setLinkPopoverState(null);
        return;
      }

      const rangeKey = `${range.from}:${range.to}:${range.href}`;
      latestLinkKeyRef.current = rangeKey;
      if (explicitAnchorEl) {
        dismissedLinkKeyRef.current = null;
      } else if (dismissedLinkKeyRef.current === rangeKey) {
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
    [containerRef, editorInstanceRef, scrollContainerRef],
  );

  const handleOpenLinkHref = useCallback(
    (rawHref: string) => {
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
        const headings = getMarkdownHeadingElements(container);
        const slugCounts = new Map<string, number>();
        const matched = headings.find((h) => {
          const base = slugifyHeadingText(h.textContent ?? "");
          const count = slugCounts.get(base) ?? 0;
          slugCounts.set(base, count + 1);
          const uniqueSlug = count === 0 ? base : `${base}-${count}`;
          return uniqueSlug === normalizedTarget;
        });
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
    },
    [containerRef],
  );

  const handleSaveLink = useCallback(
    (range: ActiveLinkRange, next: { text: string; href: string }) => {
      const editor = editorInstanceRef.current;
      if (!editor) return;
      const view = editor.ctx.get(editorViewCtx);
      updateLinkAtRange(view, range, next);
      view.focus();
      requestAnimationFrame(() => updateLinkPopover());
    },
    [editorInstanceRef, updateLinkPopover],
  );

  const handleUnlink = useCallback(
    (range: ActiveLinkRange) => {
      const editor = editorInstanceRef.current;
      if (!editor) return;
      const view = editor.ctx.get(editorViewCtx);
      unlinkAtRange(view, range);
      setLinkPopoverState(null);
      view.focus();
    },
    [editorInstanceRef],
  );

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
    [containerRef, editorInstanceRef, scrollContainerRef],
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
        closeHistory(view.state.tr).setNodeMarkup(target.pos, undefined, {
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
    [containerRef, editorInstanceRef, openImagePopoverForElement],
  );

  const handleRevealImage = useCallback(
    (rawSrc: string) => {
      const token = assetTokenRef.current;
      if (!token) return;
      void revealLocalImage(token, rawSrc).catch((err) => {
        useEditorStore.getState().showNotice({
          kind: "error",
          text: err instanceof Error ? err.message : String(err),
        });
      });
    },
    [assetTokenRef],
  );

  const handleDeleteImageNode = useCallback(
    (target: ImagePopoverTarget) => {
      const editor = editorInstanceRef.current;
      if (!editor) return;
      const view = editor.ctx.get(editorViewCtx);
      const node = view.state.doc.nodeAt(target.pos);
      if (node && node.type.name === "image") {
        deleteBlockNode(view, target.pos, node.nodeSize);
      }
      activeImageElRef.current = null;
      setImagePopoverTarget(null);
    },
    [editorInstanceRef],
  );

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
    [editorInstanceRef, updateTableToolbar],
  );

  const getCurrentLinkKey = useCallback((): string | null => {
    const editor = editorInstanceRef.current;
    if (!editor) return null;
    try {
      const view = editor.ctx.get(editorViewCtx);
      const range = findActiveLinkRange(view.state, { includeBoundaryBefore: true });
      return range ? `${range.from}:${range.to}:${range.href}` : null;
    } catch {
      return null;
    }
  }, [editorInstanceRef]);

  const closeLinkPopover = useCallback(() => {
    if (toolbarRafRef.current !== null) {
      cancelAnimationFrame(toolbarRafRef.current);
      toolbarRafRef.current = null;
    }
    const activeKey = latestLinkKeyRef.current ?? getCurrentLinkKey();
    latestLinkKeyRef.current = activeKey;
    dismissedLinkKeyRef.current = activeKey;
    setLinkPopoverState(null);
  }, [getCurrentLinkKey]);
  const closeImagePopover = useCallback(() => {
    activeImageElRef.current = null;
    setImagePopoverTarget(null);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const scroller = scrollContainerRef?.current;
    if (!container) return;

    const scheduleToolbarRefresh = (explicitAnchor?: HTMLAnchorElement | null) => {
      if (toolbarRafRef.current !== null) {
        cancelAnimationFrame(toolbarRafRef.current);
      }
      if (explicitAnchor) {
        dismissedLinkKeyRef.current = null;
      }
      toolbarRafRef.current = requestAnimationFrame(() => {
        toolbarRafRef.current = null;
        updateTableToolbar();
        updateLinkPopover(explicitAnchor);
      });
    };

    const handleClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;

      if (tryHandleFootnoteClick(container, target, event)) {
        return;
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
        scheduleToolbarRefresh(anchor);
        return;
      }
      scheduleToolbarRefresh();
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
        closeLinkPopover();
        activeImageElRef.current = null;
        setImagePopoverTarget(null);
      }
    };

    const handleScrollOrResize = () => {
      scheduleToolbarRefresh();
      const el = activeImageElRef.current;
      if (el && container.contains(el)) {
        openImagePopoverForElement(el);
      }
    };

    const scheduleUpdate = () => scheduleToolbarRefresh();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (toolbarRafRef.current !== null) {
        cancelAnimationFrame(toolbarRafRef.current);
        toolbarRafRef.current = null;
      }
      const activeKey = latestLinkKeyRef.current ?? getCurrentLinkKey();
      if (activeKey) {
        latestLinkKeyRef.current = activeKey;
        dismissedLinkKeyRef.current = activeKey;
      }
      setLinkPopoverState(null);
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Escape") return;
      scheduleUpdate();
    };

    document.addEventListener("selectionchange", scheduleUpdate);
    document.addEventListener("mousedown", handleOutsideMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    container.addEventListener("click", handleClick);
    container.addEventListener("keyup", handleKeyUp);
    scroller?.addEventListener("scroll", handleScrollOrResize, { passive: true });
    window.addEventListener("scroll", handleScrollOrResize, { capture: true, passive: true });
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      if (toolbarRafRef.current !== null) {
        cancelAnimationFrame(toolbarRafRef.current);
        toolbarRafRef.current = null;
      }
      document.removeEventListener("selectionchange", scheduleUpdate);
      document.removeEventListener("mousedown", handleOutsideMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
      container.removeEventListener("click", handleClick);
      container.removeEventListener("keyup", handleKeyUp);
      scroller?.removeEventListener("scroll", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, { capture: true });
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [
    closeLinkPopover,
    containerRef,
    getCurrentLinkKey,
    handleOpenLinkHref,
    openImagePopoverForElement,
    scrollContainerRef,
    updateLinkPopover,
    updateTableToolbar,
  ]);

  return {
    tableToolbarPos,
    linkPopoverState,
    imagePopoverTarget,
    handleTableAction,
    handleOpenLinkHref,
    handleSaveLink,
    handleUnlink,
    handleUpdateImage,
    handleRevealImage,
    handleDeleteImageNode,
    handleDeleteAndTrashImage,
    closeLinkPopover,
    closeImagePopover,
  };
}
