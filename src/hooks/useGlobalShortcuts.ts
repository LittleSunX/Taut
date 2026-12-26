import { useEffect, type RefObject } from "react";
import type { EditorCommandId } from "@/components/editor/editor-commands";
import type { EditorContainerHandle } from "@/components/editor/EditorContainer";
import type { TranslationKey } from "@/i18n";
import {
  closeTabWithGuard,
  createNewDocumentWithGuard,
  openDocumentWithGuard,
  openWorkspaceWithDialog,
  reopenLastClosedTab,
  saveCurrentDocument,
  saveDocumentAs,
} from "@/services/document-actions";
import { exportPrintToPdf } from "@/services/export-actions";
import { openNewWindow } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export function isInputControlFocused(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return Boolean(target.closest('[role="dialog"], .taut-code-block .cm-content'));
}

const MOD_PLAIN_CODE_COMMANDS: Readonly<Record<string, EditorCommandId>> = {
  Digit1: "paragraph.heading1",
  Digit2: "paragraph.heading2",
  Digit3: "paragraph.heading3",
  Digit4: "paragraph.heading4",
  Digit5: "paragraph.heading5",
  Digit6: "paragraph.heading6",
  Digit0: "paragraph.paragraph",
  Equal: "paragraph.upgradeHeading",
  Minus: "paragraph.downgradeHeading",
  Backslash: "format.clearFormat",
};

const MOD_PLAIN_KEY_COMMANDS: Readonly<Record<string, EditorCommandId>> = {
  t: "paragraph.table",
  b: "format.bold",
  i: "format.italic",
  k: "format.link",
};

const MOD_SHIFT_CODE_COMMANDS: Readonly<Record<string, EditorCommandId>> = {
  BracketLeft: "paragraph.orderedList",
  BracketRight: "paragraph.bulletList",
  Backquote: "format.inlineCode",
};

const MOD_SHIFT_KEY_COMMANDS: Readonly<Record<string, EditorCommandId>> = {
  c: "edit.copyAsMarkdown",
  k: "paragraph.codeBlock",
  m: "paragraph.mathBlock",
  q: "paragraph.blockquote",
  x: "paragraph.taskList",
  i: "format.image",
};

/**
 * Resolves editor formatting/paragraph keyboard shortcuts (excluding app-level file/view shortcuts).
 */
export function matchEditorCommandShortcut(event: KeyboardEvent): EditorCommandId | null {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  const code = event.code;

  if (!mod && event.altKey && event.shiftKey && code === "Digit5") {
    return "format.strikethrough";
  }

  if (!mod && event.altKey && !event.shiftKey && (code === "ArrowUp" || code === "ArrowDown")) {
    return code === "ArrowUp" ? "edit.moveBlockUp" : "edit.moveBlockDown";
  }

  if (!mod || event.altKey) {
    return null;
  }

  if (!event.shiftKey) {
    return MOD_PLAIN_CODE_COMMANDS[code] ?? MOD_PLAIN_KEY_COMMANDS[key] ?? null;
  }

  return MOD_SHIFT_CODE_COMMANDS[code] ?? MOD_SHIFT_KEY_COMMANDS[key] ?? null;
}

export interface UseGlobalShortcutsParams {
  editorRef: RefObject<EditorContainerHandle | null>;
  translateRef: RefObject<TranslateFn>;
  onOpenWorkspaceSearch: () => void;
}

/**
 * Registers application-wide keyboard shortcuts (file, tabs, search, view, paragraph & format).
 */
export function useGlobalShortcuts({
  editorRef,
  translateRef,
  onOpenWorkspaceSearch,
}: UseGlobalShortcutsParams): void {
  const toggleMode = useEditorStore((s) => s.toggleMode);
  const toggleSidebarOpen = useSettingsStore((s) => s.toggleSidebarOpen);
  const toggleSettings = useSettingsStore((s) => s.toggleSettings);
  const toggleQuickOpen = useSettingsStore((s) => s.toggleQuickOpen);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const code = event.code;
      const tr = translateRef.current;

      // Block all global document/tab/view shortcuts while a modal dialog is open so
      // pressing Ctrl+N, Ctrl+/, Ctrl+W, Ctrl+Tab, etc. never mutates background tabs.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        return;
      }

      // Non-mod editor shortcuts (Alt+Shift+5, Alt+Up/Down)
      if (!mod) {
        if (event.defaultPrevented || isInputControlFocused(event.target)) return;
        const editorCmd = matchEditorCommandShortcut(event);
        if (editorCmd) {
          event.preventDefault();
          void editorRef.current?.executeCommand(editorCmd);
        }
        return;
      }

      // Application-level file, search, tab, print & view shortcuts
      if (key === "/") {
        event.preventDefault();
        toggleMode();
        return;
      }
      if (key === ",") {
        event.preventDefault();
        toggleSettings();
        return;
      }
      if (event.shiftKey && key === "f") {
        event.preventDefault();
        onOpenWorkspaceSearch();
        return;
      }
      if (!event.shiftKey && key === "f") {
        event.preventDefault();
        editorRef.current?.openFind();
        return;
      }
      if (!event.shiftKey && key === "h") {
        event.preventDefault();
        editorRef.current?.openReplace();
        return;
      }
      if (!event.shiftKey && key === "p") {
        event.preventDefault();
        void exportPrintToPdf();
        return;
      }
      if (event.shiftKey && key === "l") {
        event.preventDefault();
        void toggleSidebarOpen();
        return;
      }
      if (event.shiftKey && key === "n") {
        event.preventDefault();
        void openNewWindow();
        return;
      }
      if (!event.shiftKey && key === "n") {
        event.preventDefault();
        void createNewDocumentWithGuard(tr);
        return;
      }
      if (event.shiftKey && key === "o") {
        event.preventDefault();
        void openWorkspaceWithDialog(tr);
        return;
      }
      if (!event.shiftKey && key === "o") {
        event.preventDefault();
        void openDocumentWithGuard(tr);
        return;
      }
      if (!event.shiftKey && !event.altKey && key === "e") {
        event.preventDefault();
        toggleQuickOpen();
        return;
      }
      if (!event.shiftKey && !event.altKey && key === "w") {
        const state = useEditorStore.getState();
        if (state.tabs.length > 1) {
          event.preventDefault();
          void closeTabWithGuard(state.activeTabId, tr);
          return;
        }
      }
      if (event.shiftKey && !event.altKey && key === "t") {
        event.preventDefault();
        void reopenLastClosedTab(tr);
        return;
      }
      if (code === "Tab" && !event.altKey) {
        const state = useEditorStore.getState();
        if (state.tabs.length > 1) {
          event.preventDefault();
          state.cycleTab(event.shiftKey ? -1 : 1);
          return;
        }
      }
      if (event.shiftKey && key === "s") {
        event.preventDefault();
        void saveDocumentAs(tr);
        return;
      }
      if (!event.shiftKey && key === "s") {
        event.preventDefault();
        void saveCurrentDocument(tr);
        return;
      }

      // Skip editor formatting/paragraph shortcuts while typing in inputs, modals, or dialogs
      if (isInputControlFocused(event.target)) {
        return;
      }

      const editorCmd = matchEditorCommandShortcut(event);
      if (editorCmd) {
        event.preventDefault();
        void editorRef.current?.executeCommand(editorCmd);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    editorRef,
    onOpenWorkspaceSearch,
    toggleMode,
    toggleQuickOpen,
    toggleSettings,
    toggleSidebarOpen,
    translateRef,
  ]);
}
