import { editorViewCtx, serializerCtx, type Editor } from "@milkdown/kit/core";
import { listenerCtx } from "@milkdown/kit/plugin/listener";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { resolveAssetUrl, resolveSrcset, type Platform } from "@/services/asset-url";
import { useEditorStore } from "@/stores/editorStore";
import { registerActiveWysiwygFlusher } from "@/stores/wysiwyg-sync";
import type { EditorCommandId, EditorCommandPayload, EditorCommandResult } from "./editor-commands";
import { useFloatingToolbars } from "./hooks/useFloatingToolbars";
import { useTypewriterScroll } from "./hooks/useTypewriterScroll";
import { ImagePopover } from "./ImagePopover";
import { LinkPopover } from "./LinkPopover";
import { createMilkdownEditor } from "./milkdown/createMilkdownEditor";
import { executeWysiwygCommand, getWysiwygSelectedText } from "./milkdown/executeWysiwygCommand";
import {
  replaceActiveWysiwygMatch,
  replaceAllWysiwygMatches,
  setWysiwygSearchHighlight,
  type SearchHighlightQuery,
  type SearchMatchSummary,
} from "./milkdown/searchHighlightPlugin";
import { TableToolbar } from "./TableToolbar";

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
  tabId?: string;
  initialContent: string;
  assetToken: string | null;
  platform: Platform;
  focusMode?: boolean;
  typewriterMode?: boolean;
  scrollContainerRef?: React.RefObject<HTMLElement | null>;
  onSaveImage?: (bytes: number[], ext: string, alt: string) => Promise<string | null>;
  onChange?: (markdown: string, tabId: string) => void;
  onReady?: () => void;
}

export const WysiwygEditor = forwardRef<WysiwygEditorHandle, WysiwygEditorProps>(
  function WysiwygEditor(
    {
      tabId,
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
    const boundTabIdRef = useRef(tabId ?? useEditorStore.getState().activeTabId);
    const assetTokenRef = useRef(assetToken);
    const platformRef = useRef(platform);
    const onSaveImageRef = useRef(onSaveImage);
    const onChangeRef = useRef(onChange);
    const onReadyRef = useRef(onReady);
    const initialContentRef = useRef(initialContent);
    const docFilePath = useEditorStore((s) => s.filePath);

    useEffect(() => {
      assetTokenRef.current = assetToken;
      platformRef.current = platform;
      onSaveImageRef.current = onSaveImage;
      onChangeRef.current = onChange;
      onReadyRef.current = onReady;
    }, [assetToken, platform, onSaveImage, onChange, onReady]);

    const floating = useFloatingToolbars({
      containerRef,
      editorInstanceRef,
      assetTokenRef,
      scrollContainerRef,
    });

    useTypewriterScroll(typewriterMode, containerRef, scrollContainerRef);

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

    useEffect(() => {
      const root = containerRef.current;
      if (!root) return;
      const boundTabId = boundTabIdRef.current;

      let cancelled = false;
      let hydrated = false;
      let instance: Editor | null = null;
      let unregisterFlusher: (() => void) | null = null;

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
          onChangeRef.current?.(md, boundTabId);
        },
      }).then((editor) => {
        if (cancelled) {
          void editor.destroy();
          return;
        }
        instance = editor;
        editorInstanceRef.current = editor;
        const serializeDirectly = () => {
          if (cancelled || !hydrated || !instance) return;
          const view = instance.ctx.get(editorViewCtx);
          const serializer = instance.ctx.get(serializerCtx);
          const markdown = serializer(view.state.doc);
          onChangeRef.current?.(markdown, boundTabId);
        };
        unregisterFlusher = registerActiveWysiwygFlusher(
          boundTabId,
          () => {
            if (!cancelled && hydrated && instance) {
              instance.ctx.get(listenerCtx).flush();
            }
          },
          serializeDirectly,
        );
        // Enable dirty change tracking only after initial ProseMirror hydration settles.
        queueMicrotask(() => {
          if (!cancelled) {
            hydrated = true;
            onReadyRef.current?.();
          }
        });
      });

      return () => {
        if (hydrated && instance) {
          try {
            instance.ctx.get(listenerCtx).flush();
          } catch {
            try {
              const view = instance.ctx.get(editorViewCtx);
              const serializer = instance.ctx.get(serializerCtx);
              onChangeRef.current?.(serializer(view.state.doc), boundTabId);
            } catch {
              // Ignore teardown errors when ProseMirror view is already destroyed.
            }
          }
        }
        unregisterFlusher?.();
        unregisterFlusher = null;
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
        <TableToolbar position={floating.tableToolbarPos} onExecute={floating.handleTableAction} />
        <LinkPopover
          state={floating.linkPopoverState}
          onOpenHref={floating.handleOpenLinkHref}
          onSave={floating.handleSaveLink}
          onUnlink={floating.handleUnlink}
          onClose={floating.closeLinkPopover}
        />
        <ImagePopover
          target={floating.imagePopoverTarget}
          canRevealLocal={Boolean(assetToken)}
          canTrashLocal={Boolean(docFilePath)}
          onUpdate={floating.handleUpdateImage}
          onRevealLocal={floating.handleRevealImage}
          onDeleteNode={floating.handleDeleteImageNode}
          onDeleteAndTrash={floating.handleDeleteAndTrashImage}
          onClose={floating.closeImagePopover}
        />
      </>
    );
  },
);
