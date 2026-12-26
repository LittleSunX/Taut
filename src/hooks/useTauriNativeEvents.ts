import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, type RefObject } from "react";
import { isEditorCommandId } from "@/components/editor/editor-commands";
import type { EditorContainerHandle } from "@/components/editor/EditorContainer";
import type { TranslationKey } from "@/i18n";
import {
  closeTabWithGuard,
  createNewDocumentWithGuard,
  handleOsOpenedFile,
  openDocumentWithGuard,
  openRecentFileWithGuard,
  openRecentWorkspace,
  openWorkspaceWithDialog,
  saveCurrentDocument,
  saveDocumentAs,
} from "@/services/document-actions";
import {
  exportCurrentDocumentHtml,
  exportCurrentDocumentPandoc,
  exportPrintToPdf,
  importDocumentWithPandoc,
} from "@/services/export-actions";
import {
  onActiveFileModified,
  onMenuAction,
  onOpenFileFromOs,
  onRecentUpdated,
  onTreeChanged,
  refreshWorkspaceTree,
} from "@/services/tauri-api";
import {
  getDocumentationUrl,
  ISSUES_URL,
  openExternalLink,
  openUpdateDialogAndCheck,
} from "@/services/updater-actions";
import { useEditorStore } from "@/stores/editorStore";
import { useRecentStore } from "@/stores/recentStore";
import { subscribeSettingsChanges, useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { normalizePathForCompare } from "@/utils/file-tree";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export interface UseTauriNativeEventsParams {
  editorRef: RefObject<EditorContainerHandle | null>;
  translateRef: RefObject<TranslateFn>;
  onOpenWorkspaceSearch: () => void;
}

/**
 * Subscribes to native Tauri events: macOS menu actions, OS file-open requests,
 * cross-window settings/recent sync, workspace tree watcher & external file conflicts.
 */
export function useTauriNativeEvents({
  editorRef,
  translateRef,
  onOpenWorkspaceSearch,
}: UseTauriNativeEventsParams): void {
  const toggleMode = useEditorStore((s) => s.toggleMode);
  const toggleFocusMode = useEditorStore((s) => s.toggleFocusMode);
  const toggleTypewriterMode = useEditorStore((s) => s.toggleTypewriterMode);
  const showNotice = useEditorStore((s) => s.showNotice);

  const applyExternalSettings = useSettingsStore((s) => s.applyExternalSettings);
  const toggleSidebarOpen = useSettingsStore((s) => s.toggleSidebarOpen);
  const openSettings = useSettingsStore((s) => s.openSettings);
  const openAbout = useSettingsStore((s) => s.openAbout);
  const openQuickOpen = useSettingsStore((s) => s.openQuickOpen);
  const openPdfExport = useSettingsStore((s) => s.openPdfExport);

  useEffect(() => {
    let disposed = false;
    let unlistenMenu: (() => void) | undefined;
    let unlistenOsOpen: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;
    let unlistenRecent: (() => void) | undefined;
    let unlistenTree: (() => void) | undefined;
    let unlistenFileModified: (() => void) | undefined;
    let treeRefreshTimer: number | null = null;

    const bindUnlisten = (promise: Promise<() => void>, assign: (fn: () => void) => void) => {
      void promise.then((fn) => {
        if (disposed) {
          fn();
        } else {
          assign(fn);
        }
      });
    };

    bindUnlisten(
      onMenuAction((actionId) => {
        const tr = translateRef.current;
        switch (actionId) {
          case "file.new":
            void createNewDocumentWithGuard(tr);
            break;
          case "file.open":
            void openDocumentWithGuard(tr);
            break;
          case "file.open_folder":
            void openWorkspaceWithDialog(tr);
            break;
          case "file.quick_open":
            openQuickOpen();
            break;
          case "file.clear_recent":
            void useRecentStore.getState().clearRecent();
            break;
          case "file.save":
            void saveCurrentDocument(tr);
            break;
          case "file.save_as":
            void saveDocumentAs(tr);
            break;
          case "file.import":
            void importDocumentWithPandoc(tr).then((res) => {
              if (res.message)
                showNotice({ kind: res.ok ? "success" : "error", text: res.message });
            });
            break;
          case "file.export_html":
            void exportCurrentDocumentHtml(tr).then((res) => {
              if (res.message)
                showNotice({ kind: res.ok ? "success" : "error", text: res.message });
            });
            break;
          case "file.export_pdf":
            openPdfExport();
            break;
          case "file.print":
            void exportPrintToPdf();
            break;
          case "file.export_docx":
            void exportCurrentDocumentPandoc("docx", tr).then((res) => {
              if (res.message)
                showNotice({ kind: res.ok ? "success" : "error", text: res.message });
            });
            break;
          case "file.export_epub":
            void exportCurrentDocumentPandoc("epub", tr).then((res) => {
              if (res.message)
                showNotice({ kind: res.ok ? "success" : "error", text: res.message });
            });
            break;
          case "file.close_tab": {
            const state = useEditorStore.getState();
            if (state.tabs.length > 1) {
              void closeTabWithGuard(state.activeTabId, tr);
            } else {
              void getCurrentWindow().close();
            }
            break;
          }
          case "edit.find":
            editorRef.current?.openFind();
            break;
          case "edit.replace":
            editorRef.current?.openReplace();
            break;
          case "edit.search_workspace":
            onOpenWorkspaceSearch();
            break;
          case "app.preferences":
            openSettings();
            break;
          case "app.about":
            openAbout();
            break;
          case "app.check_updates":
            openUpdateDialogAndCheck(tr);
            break;
          case "help.shortcuts":
            openSettings("shortcuts");
            break;
          case "help.documentation":
            void openExternalLink(getDocumentationUrl(useSettingsStore.getState().locale));
            break;
          case "help.report_issue":
            void openExternalLink(ISSUES_URL);
            break;
          case "view.toggle_sidebar":
            void toggleSidebarOpen();
            break;
          case "view.toggle_source":
            toggleMode();
            break;
          case "view.toggle_focus":
            toggleFocusMode();
            break;
          case "view.toggle_typewriter":
            toggleTypewriterMode();
            break;
          default:
            if (actionId.startsWith("file.recent_file:")) {
              const idx = Number.parseInt(actionId.slice("file.recent_file:".length), 10);
              void (async () => {
                const store = useRecentStore.getState();
                const data = store.loaded ? store : await store.refreshRecent();
                const entry = Number.isInteger(idx) ? data.files[idx] : undefined;
                if (entry) {
                  await openRecentFileWithGuard(entry.path, tr);
                }
              })();
              break;
            }
            if (actionId.startsWith("file.recent_workspace:")) {
              const idx = Number.parseInt(actionId.slice("file.recent_workspace:".length), 10);
              void (async () => {
                const store = useRecentStore.getState();
                const data = store.loaded ? store : await store.refreshRecent();
                const entry = Number.isInteger(idx) ? data.workspaces[idx] : undefined;
                if (entry) {
                  await openRecentWorkspace(entry.path);
                }
              })();
              break;
            }
            if (isEditorCommandId(actionId)) {
              void editorRef.current?.executeCommand(actionId);
            }
            break;
        }
      }),
      (fn) => {
        unlistenMenu = fn;
      },
    );

    bindUnlisten(
      onOpenFileFromOs((openedPath) => {
        void handleOsOpenedFile(openedPath);
      }),
      (fn) => {
        unlistenOsOpen = fn;
      },
    );

    bindUnlisten(
      subscribeSettingsChanges((patch) => {
        applyExternalSettings(patch);
      }),
      (fn) => {
        unlistenSettings = fn;
      },
    );

    bindUnlisten(
      onRecentUpdated((data) => {
        useRecentStore.getState().setRecentData(data);
      }),
      (fn) => {
        unlistenRecent = fn;
      },
    );

    bindUnlisten(
      onTreeChanged((payload) => {
        const currentRoot = useWorkspaceStore.getState().rootPath;
        if (!currentRoot) return;
        if (normalizePathForCompare(payload.root) !== normalizePathForCompare(currentRoot)) {
          return;
        }
        if (treeRefreshTimer !== null) {
          window.clearTimeout(treeRefreshTimer);
        }
        treeRefreshTimer = window.setTimeout(() => {
          treeRefreshTimer = null;
          void refreshWorkspaceTree(currentRoot)
            .then((tree) => useWorkspaceStore.getState().updateTree(tree))
            .catch(() => undefined);
        }, 200);
      }),
      (fn) => {
        unlistenTree = fn;
      },
    );

    bindUnlisten(
      onActiveFileModified((payload) => {
        useEditorStore.getState().markExternalConflictForPath(payload.path, payload.mtimeMs);
      }),
      (fn) => {
        unlistenFileModified = fn;
      },
    );

    return () => {
      disposed = true;
      if (treeRefreshTimer !== null) {
        window.clearTimeout(treeRefreshTimer);
      }
      unlistenMenu?.();
      unlistenOsOpen?.();
      unlistenSettings?.();
      unlistenRecent?.();
      unlistenTree?.();
      unlistenFileModified?.();
    };
  }, [
    applyExternalSettings,
    editorRef,
    onOpenWorkspaceSearch,
    openAbout,
    openPdfExport,
    openQuickOpen,
    openSettings,
    showNotice,
    toggleFocusMode,
    toggleMode,
    toggleSidebarOpen,
    toggleTypewriterMode,
    translateRef,
  ]);
}
