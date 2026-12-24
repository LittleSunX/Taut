import type { Editor } from "@milkdown/kit/core";
import { useEffect, useRef } from "react";
import { resolveAssetUrl, type Platform } from "@/services/asset-url";
import { createMilkdownEditor } from "./milkdown/createMilkdownEditor";

export interface WysiwygEditorProps {
  initialContent: string;
  assetToken: string | null;
  platform: Platform;
  focusMode?: boolean;
  onChange?: (markdown: string) => void;
}

export function WysiwygEditor({
  initialContent,
  assetToken,
  platform,
  focusMode = false,
  onChange,
}: WysiwygEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const assetTokenRef = useRef(assetToken);
  const platformRef = useRef(platform);
  const onChangeRef = useRef(onChange);
  const initialContentRef = useRef(initialContent);

  useEffect(() => {
    assetTokenRef.current = assetToken;
    platformRef.current = platform;
    onChangeRef.current = onChange;
  }, [assetToken, platform, onChange]);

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
      // Enable dirty change tracking only after initial ProseMirror hydration settles.
      queueMicrotask(() => {
        if (!cancelled) {
          hydrated = true;
        }
      });
    });

    return () => {
      cancelled = true;
      hydrated = false;
      const toDestroy = instance;
      instance = null;
      if (toDestroy) {
        void toDestroy.destroy();
      }
      root.innerHTML = "";
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`taut-editor mx-auto w-full px-8 py-10 ${focusMode ? "taut-focus-mode" : ""}`}
      style={{ maxWidth: "var(--taut-editor-max-width)" }}
    />
  );
}
