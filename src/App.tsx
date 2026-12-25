import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useRef } from "react";
import { AboutModal } from "@/components/about/AboutModal";
import { EditorErrorBoundary } from "@/components/common/ErrorBoundary";
import { isEditorCommandId } from "@/components/editor/editor-commands";
import { EditorContainer, type EditorContainerHandle } from "@/components/editor/EditorContainer";
import { QuickOpenModal } from "@/components/quick-open/QuickOpenModal";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { Statusbar } from "@/components/statusbar/Statusbar";
import { Titlebar } from "@/components/titlebar/Titlebar";
import { useI18n } from "@/i18n/useI18n";
import {
  closeTabWithGuard,
  confirmCloseWindowWithDirtyTabs,
  confirmDiscardIfDirty,
  createNewDocumentWithGuard,
  handleOsOpenedFile,
  openDocumentFromPath,
  openDocumentWithGuard,
  openRecentFileWithGuard,
  openRecentWorkspace,
  openWorkspaceWithDialog,
  reopenLastClosedTab,
  restorePreviousSessionIfEnabled,
  saveCurrentDocument,
  saveDocumentAs,
  saveDocumentToPath,
} from "@/services/document-actions";
import {
  exportCurrentDocumentHtml,
  exportCurrentDocumentPandoc,
  exportPrintToPdf,
  importDocumentWithPandoc,
} from "@/services/export-actions";
import {
  getPendingOpenFiles,
  getPlatform,
  isTauriRuntime,
  onActiveFileModified,
  onMenuAction,
  onOpenFileFromOs,
  onRecentUpdated,
  onTreeChanged,
  openNewWindow,
  refreshWorkspaceTree,
} from "@/services/tauri-api";
import {
  checkForAppUpdates,
  getDocumentationUrl,
  initAppVersion,
  ISSUES_URL,
  openExternalLink,
} from "@/services/updater-actions";
import { useEditorStore } from "@/stores/editorStore";
import { useRecentStore } from "@/stores/recentStore";
import { subscribeSettingsChanges, useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { normalizePathForCompare } from "@/utils/file-tree";

export function App() {
  const filePath = useEditorStore((s) => s.filePath);
  const content = useEditorStore((s) => s.content);
  const isDirty = useEditorStore((s) => s.isDirty);
  const lineEnding = useEditorStore((s) => s.lineEnding);

  const setPlatform = useEditorStore((s) => s.setPlatform);
  const toggleMode = useEditorStore((s) => s.toggleMode);
  const toggleFocusMode = useEditorStore((s) => s.toggleFocusMode);
  const toggleTypewriterMode = useEditorStore((s) => s.toggleTypewriterMode);
  const showNotice = useEditorStore((s) => s.showNotice);

  const initSettings = useSettingsStore((s) => s.initSettings);
  const settingsInitialized = useSettingsStore((s) => s.initialized);
  const applyExternalSettings = useSettingsStore((s) => s.applyExternalSettings);
  const autoSaveEnabled = useSettingsStore((s) => s.autoSaveEnabled);
  const autoSaveDelayMs = useSettingsStore((s) => s.autoSaveDelayMs);
  const sidebarOpen = useSettingsStore((s) => s.sidebarOpen);
  const setSidebarOpen = useSettingsStore((s) => s.setSidebarOpen);
  const toggleSidebarOpen = useSettingsStore((s) => s.toggleSidebarOpen);
  const toggleSettings = useSettingsStore((s) => s.toggleSettings);
  const openSettings = useSettingsStore((s) => s.openSettings);
  const openAbout = useSettingsStore((s) => s.openAbout);
  const openQuickOpen = useSettingsStore((s) => s.openQuickOpen);
  const toggleQuickOpen = useSettingsStore((s) => s.toggleQuickOpen);
  const externalConflict = useWorkspaceStore((s) => s.externalConflict);

  const { t, locale } = useI18n();
  const translateRef = useRef(t);
  const closeInProgressRef = useRef(false);
  const startupUpdateCheckedRef = useRef(false);
  const editorRef = useRef<EditorContainerHandle | null>(null);

  useEffect(() => {
    translateRef.current = t;
  }, [t]);

  useEffect(() => {
    useEditorStore.getState().syncWelcomeLocale(locale);
  }, [locale]);

  const openWorkspaceSearch = useCallback(() => {
    useWorkspaceStore.getState().setActiveTab("search");
    void setSidebarOpen(true);
  }, [setSidebarOpen]);

  const handleSelectSearchMatch = useCallback(async (matchPath: string, line: number) => {
    const active = useEditorStore.getState().filePath;
    if (!active || normalizePathForCompare(active) !== normalizePathForCompare(matchPath)) {
      const existingTab = useEditorStore.getState().findTabByPath(matchPath);
      if (existingTab) {
        useEditorStore.getState().switchTab(existingTab.id);
      } else {
        if (!useSettingsStore.getState().openFilesInNewTab) {
          const ok = await confirmDiscardIfDirty(translateRef.current);
          if (!ok) return;
        }
        const loaded = await openDocumentFromPath(matchPath);
        if (!loaded) return;
      }
    }
    window.setTimeout(() => {
      editorRef.current?.jumpToLine(line);
    }, 80);
  }, []);

  // Startup initialization: settings, platform detection, OS file open & watcher events.
  useEffect(() => {
    let active = true;

    void (async () => {
      await initSettings();
      void initAppVersion();
      const detectedPlatform = await getPlatform();
      if (!active) return;
      setPlatform(detectedPlatform);

      const queryFile = new URLSearchParams(window.location.search).get("file");
      if (queryFile) {
        void useRecentStore.getState().refreshRecent();
        await openDocumentFromPath(queryFile);
        return;
      }

      const pendingFiles = await getPendingOpenFiles().catch(() => []);
      if (!active) return;

      if (pendingFiles.length > 0) {
        void useRecentStore.getState().refreshRecent();
        const [first, ...rest] = pendingFiles;
        await openDocumentFromPath(first);
        for (const extraPath of rest) {
          void openNewWindow(extraPath);
        }
        return;
      }

      if (isTauriRuntime() && getCurrentWindow().label === "main") {
        await restorePreviousSessionIfEnabled();
      } else {
        void useRecentStore.getState().refreshRecent();
      }
    })();

    let unlistenMenu: (() => void) | undefined;
    let unlistenOsOpen: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;
    let unlistenRecent: (() => void) | undefined;
    let unlistenTree: (() => void) | undefined;
    let unlistenFileModified: (() => void) | undefined;
    let treeRefreshTimer: number | null = null;

    void onMenuAction((actionId) => {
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
            if (res.message) showNotice({ kind: res.ok ? "success" : "error", text: res.message });
          });
          break;
        case "file.export_html":
          void exportCurrentDocumentHtml(tr).then((res) => {
            if (res.message) showNotice({ kind: res.ok ? "success" : "error", text: res.message });
          });
          break;
        case "file.export_pdf":
          void exportPrintToPdf();
          break;
        case "file.export_docx":
          void exportCurrentDocumentPandoc("docx", tr).then((res) => {
            if (res.message) showNotice({ kind: res.ok ? "success" : "error", text: res.message });
          });
          break;
        case "file.export_epub":
          void exportCurrentDocumentPandoc("epub", tr).then((res) => {
            if (res.message) showNotice({ kind: res.ok ? "success" : "error", text: res.message });
          });
          break;
        case "edit.find":
          editorRef.current?.openFind();
          break;
        case "edit.replace":
          editorRef.current?.openReplace();
          break;
        case "edit.search_workspace":
          openWorkspaceSearch();
          break;
        case "app.preferences":
          openSettings();
          break;
        case "app.about":
          openAbout();
          break;
        case "app.check_updates":
          openSettings("general");
          void checkForAppUpdates({ silent: false, t: tr });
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
    }).then((fn) => {
      unlistenMenu = fn;
    });

    void onOpenFileFromOs((openedPath) => {
      void handleOsOpenedFile(openedPath);
    }).then((fn) => {
      unlistenOsOpen = fn;
    });

    void subscribeSettingsChanges((patch) => {
      applyExternalSettings(patch);
    }).then((fn) => {
      unlistenSettings = fn;
    });

    void onRecentUpdated((data) => {
      useRecentStore.getState().setRecentData(data);
    }).then((fn) => {
      unlistenRecent = fn;
    });

    void onTreeChanged((payload) => {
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
    }).then((fn) => {
      unlistenTree = fn;
    });

    void onActiveFileModified((payload) => {
      const { filePath: activePath, mtimeMs } = useEditorStore.getState();
      if (!activePath) return;
      if (normalizePathForCompare(payload.path) !== normalizePathForCompare(activePath)) {
        return;
      }
      if (mtimeMs !== null && payload.mtimeMs === mtimeMs) {
        return;
      }
      useWorkspaceStore.getState().setExternalConflict({
        path: payload.path,
        mtimeMs: payload.mtimeMs,
      });
    }).then((fn) => {
      unlistenFileModified = fn;
    });

    return () => {
      active = false;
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
    initSettings,
    openAbout,
    openQuickOpen,
    openSettings,
    openWorkspaceSearch,
    setPlatform,
    showNotice,
    toggleFocusMode,
    toggleMode,
    toggleSidebarOpen,
    toggleTypewriterMode,
  ]);

  // Global keyboard shortcuts (file, search, export, workspace, paragraph, format & view controls).
  useEffect(() => {
    const isInputControlFocused = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      const tag = target.tagName.toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return true;
      }
      return Boolean(target.closest('[role="dialog"]'));
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const code = event.code;
      const tr = translateRef.current;

      // Alt+Shift+5: Strikethrough
      if (!mod && event.altKey && event.shiftKey && code === "Digit5") {
        if (isInputControlFocused(event.target)) return;
        event.preventDefault();
        void editorRef.current?.executeCommand("format.strikethrough");
        return;
      }

      // Alt+Up / Alt+Down: Move block / list item / line up or down (fallback if not handled by editor keymap)
      if (!mod && event.altKey && !event.shiftKey && (code === "ArrowUp" || code === "ArrowDown")) {
        if (event.defaultPrevented || isInputControlFocused(event.target)) return;
        event.preventDefault();
        void editorRef.current?.executeCommand(
          code === "ArrowUp" ? "edit.moveBlockUp" : "edit.moveBlockDown",
        );
        return;
      }

      if (!mod) return;

      // Application-level file, search, print & view shortcuts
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
        openWorkspaceSearch();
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

      // Paragraph shortcuts
      if (!event.shiftKey && !event.altKey) {
        if (code === "Digit1") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.heading1");
          return;
        }
        if (code === "Digit2") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.heading2");
          return;
        }
        if (code === "Digit3") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.heading3");
          return;
        }
        if (code === "Digit4") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.heading4");
          return;
        }
        if (code === "Digit5") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.heading5");
          return;
        }
        if (code === "Digit6") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.heading6");
          return;
        }
        if (code === "Digit0") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.paragraph");
          return;
        }
        if (code === "Equal") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.upgradeHeading");
          return;
        }
        if (code === "Minus") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.downgradeHeading");
          return;
        }
        if (key === "t") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.table");
          return;
        }
        if (key === "b") {
          event.preventDefault();
          void editorRef.current?.executeCommand("format.bold");
          return;
        }
        if (key === "i") {
          event.preventDefault();
          void editorRef.current?.executeCommand("format.italic");
          return;
        }
        if (key === "k") {
          event.preventDefault();
          void editorRef.current?.executeCommand("format.link");
          return;
        }
        if (code === "Backslash") {
          event.preventDefault();
          void editorRef.current?.executeCommand("format.clearFormat");
          return;
        }
      }

      if (event.shiftKey && !event.altKey) {
        if (key === "c") {
          event.preventDefault();
          void editorRef.current?.executeCommand("edit.copyAsMarkdown");
        } else if (key === "k") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.codeBlock");
        } else if (key === "m") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.mathBlock");
        } else if (key === "q") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.blockquote");
        } else if (code === "BracketLeft") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.orderedList");
        } else if (code === "BracketRight") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.bulletList");
        } else if (key === "x") {
          event.preventDefault();
          void editorRef.current?.executeCommand("paragraph.taskList");
        } else if (code === "Backquote") {
          event.preventDefault();
          void editorRef.current?.executeCommand("format.inlineCode");
        } else if (key === "i") {
          event.preventDefault();
          void editorRef.current?.executeCommand("format.image");
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openWorkspaceSearch, toggleMode, toggleQuickOpen, toggleSettings, toggleSidebarOpen]);

  // Delayed silent update check on launch (main window only, never interrupts cold start or typing).
  useEffect(() => {
    if (!settingsInitialized || startupUpdateCheckedRef.current || !isTauriRuntime()) {
      return;
    }
    if (!useSettingsStore.getState().autoCheckUpdates) {
      return;
    }
    if (getCurrentWindow().label !== "main") {
      return;
    }

    const timer = window.setTimeout(() => {
      startupUpdateCheckedRef.current = true;
      void checkForAppUpdates({ silent: true });
    }, 3000);

    return () => window.clearTimeout(timer);
  }, [settingsInitialized]);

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
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden">
      <Titlebar
        onOpenFind={() => editorRef.current?.openFind()}
        onOpenReplace={() => editorRef.current?.openReplace()}
        onOpenWorkspaceSearch={openWorkspaceSearch}
        onExecuteCommand={(cmd) => void editorRef.current?.executeCommand(cmd)}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && (
          <Sidebar
            onSelectHeading={(heading) => editorRef.current?.scrollToHeading(heading)}
            onSelectSearchMatch={(matchPath, line) => void handleSelectSearchMatch(matchPath, line)}
          />
        )}
        <EditorErrorBoundary>
          <EditorContainer ref={editorRef} />
        </EditorErrorBoundary>
      </div>

      <Statusbar />
      <SettingsModal />
      <AboutModal />
      <QuickOpenModal />
    </div>
  );
}

export default App;
