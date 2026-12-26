import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, type RefObject } from "react";
import type { TranslationKey } from "@/i18n";
import {
  confirmCloseWindowWithDirtyTabs,
  saveDocumentToPath,
  syncActiveTabWatchAndCheckConflict,
} from "@/services/document-actions";
import { isTauriRuntime } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Manages tab-scoped debounced auto-save (flushing departing dirty tabs on tab switch
 * and pausing on per-tab external modification conflicts) and prompts before closing
 * a window when any open tab has unsaved edits.
 */
export function useAutoSaveAndCloseGuard(translateRef: RefObject<TranslateFn>): void {
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const filePath = useEditorStore((s) => s.filePath);
  const content = useEditorStore((s) => s.content);
  const isDirty = useEditorStore((s) => s.isDirty);
  const lineEnding = useEditorStore((s) => s.lineEnding);
  const externalConflict = useEditorStore((s) => s.externalConflict);
  const autoSaveEnabled = useSettingsStore((s) => s.autoSaveEnabled);
  const autoSaveDelayMs = useSettingsStore((s) => s.autoSaveDelayMs);

  const closeInProgressRef = useRef(false);
  const prevTabIdRef = useRef(activeTabId);

  // When switching tabs:
  // 1. Flush auto-save on a departing dirty file-backed tab so edits aren't abandoned unsaved.
  // 2. Re-watch the newly activated tab's directory (promoting it to MRU) & verify disk mtimeMs
  //    so external edits made while inactive/evicted are surfaced immediately.
  useEffect(() => {
    const prevTabId = prevTabIdRef.current;
    prevTabIdRef.current = activeTabId;

    if (prevTabId === activeTabId || !isTauriRuntime()) {
      return;
    }

    const tabs = useEditorStore.getState().tabs;
    if (autoSaveEnabled) {
      const departingTab = tabs.find((t) => t.id === prevTabId);
      if (departingTab?.filePath && departingTab.isDirty && !departingTab.externalConflict) {
        void saveDocumentToPath(departingTab.filePath, departingTab.id);
      }
    }

    const activeTab = tabs.find((t) => t.id === activeTabId);
    if (activeTab?.filePath) {
      void syncActiveTabWatchAndCheckConflict(activeTab.filePath, activeTab.id);
    }
  }, [activeTabId, autoSaveEnabled]);

  // Verify the active file's disk mtime whenever the app window regains focus.
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    const handleWindowFocus = () => {
      const { activeTabId: tabId, filePath: currentPath } = useEditorStore.getState();
      if (currentPath) {
        void syncActiveTabWatchAndCheckConflict(currentPath, tabId);
      }
    };
    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, []);

  // Debounced auto-save for existing files when enabled in Preferences.
  // Pauses on tabs with an unresolved external modification conflict to avoid data loss.
  useEffect(() => {
    if (!autoSaveEnabled || !filePath || !isDirty || externalConflict || !isTauriRuntime()) {
      return;
    }

    const scheduledTabId = activeTabId;
    const scheduledPath = filePath;

    const timer = window.setTimeout(() => {
      const tab = useEditorStore.getState().tabs.find((t) => t.id === scheduledTabId);
      if (!tab || tab.filePath !== scheduledPath || !tab.isDirty || tab.externalConflict) {
        return;
      }
      void saveDocumentToPath(scheduledPath, scheduledTabId);
    }, autoSaveDelayMs);

    return () => window.clearTimeout(timer);
  }, [
    activeTabId,
    autoSaveDelayMs,
    autoSaveEnabled,
    content,
    externalConflict,
    filePath,
    isDirty,
    lineEnding,
  ]);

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
    let disposed = false;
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
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [translateRef]);
}
