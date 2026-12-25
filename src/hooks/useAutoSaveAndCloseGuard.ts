import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, type RefObject } from "react";
import type { TranslationKey } from "@/i18n";
import { confirmCloseWindowWithDirtyTabs, saveDocumentToPath } from "@/services/document-actions";
import { isTauriRuntime } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Manages debounced auto-save (paused on external modification conflicts) and
 * prompts before closing a window when any open tab has unsaved edits.
 */
export function useAutoSaveAndCloseGuard(translateRef: RefObject<TranslateFn>): void {
  const filePath = useEditorStore((s) => s.filePath);
  const content = useEditorStore((s) => s.content);
  const isDirty = useEditorStore((s) => s.isDirty);
  const lineEnding = useEditorStore((s) => s.lineEnding);
  const autoSaveEnabled = useSettingsStore((s) => s.autoSaveEnabled);
  const autoSaveDelayMs = useSettingsStore((s) => s.autoSaveDelayMs);
  const externalConflict = useWorkspaceStore((s) => s.externalConflict);

  const closeInProgressRef = useRef(false);

  // Debounced auto-save for existing files when enabled in Preferences.
  // Pauses while an unresolved external modification conflict banner is active to avoid data loss.
  useEffect(() => {
    if (!autoSaveEnabled || !filePath || !isDirty || externalConflict || !isTauriRuntime()) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (useWorkspaceStore.getState().externalConflict) {
        return;
      }
      void saveDocumentToPath(filePath);
    }, autoSaveDelayMs);

    return () => window.clearTimeout(timer);
  }, [autoSaveDelayMs, autoSaveEnabled, content, externalConflict, filePath, isDirty, lineEnding]);

  // Native close confirmation guard when any open tab has unsaved edits.
  useEffect(() => {
    if (!isTauriRuntime()) {
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (useEditorStore.getState().hasAnyDirtyTab()) {
          event.preventDefault();
        }
      };
      window.addEventListener("beforeunload", onBeforeUnload);
      return () => window.removeEventListener("beforeunload", onBeforeUnload);
    }

    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    void win
      .onCloseRequested(async (event) => {
        if (!useEditorStore.getState().hasAnyDirtyTab()) {
          return;
        }
        event.preventDefault();

        if (closeInProgressRef.current) {
          return;
        }
        closeInProgressRef.current = true;

        try {
          const canClose = await confirmCloseWindowWithDirtyTabs(translateRef.current);
          if (canClose) {
            await win.destroy();
          }
        } finally {
          closeInProgressRef.current = false;
        }
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
      unlisten?.();
    };
  }, [translateRef]);
}
