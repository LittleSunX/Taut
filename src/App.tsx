import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef } from "react";
import { WysiwygEditor } from "@/components/editor/WysiwygEditor";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { Statusbar } from "@/components/statusbar/Statusbar";
import { Titlebar } from "@/components/titlebar/Titlebar";
import { useI18n } from "@/i18n/useI18n";
import {
  confirmDiscardIfDirty,
  createNewDocumentWithGuard,
  handleOsOpenedFile,
  openDocumentFromPath,
  openDocumentWithGuard,
  saveCurrentDocument,
  saveDocumentAs,
  saveDocumentToPath,
} from "@/services/document-actions";
import {
  getPendingOpenFiles,
  getPlatform,
  isTauriRuntime,
  onMenuAction,
  onOpenFileFromOs,
  openNewWindow,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { subscribeSettingsChanges, useSettingsStore } from "@/stores/settingsStore";

export function App() {
  const platform = useEditorStore((s) => s.platform);
  const filePath = useEditorStore((s) => s.filePath);
  const documentVersion = useEditorStore((s) => s.documentVersion);
  const content = useEditorStore((s) => s.content);
  const isDirty = useEditorStore((s) => s.isDirty);
  const lineEnding = useEditorStore((s) => s.lineEnding);
  const assetToken = useEditorStore((s) => s.assetToken);
  const mode = useEditorStore((s) => s.mode);
  const sidebarOpen = useEditorStore((s) => s.sidebarOpen);
  const focusMode = useEditorStore((s) => s.focusMode);

  const setPlatform = useEditorStore((s) => s.setPlatform);
  const updateContent = useEditorStore((s) => s.updateContent);
  const toggleMode = useEditorStore((s) => s.toggleMode);
  const toggleSidebar = useEditorStore((s) => s.toggleSidebar);
  const toggleFocusMode = useEditorStore((s) => s.toggleFocusMode);

  const initSettings = useSettingsStore((s) => s.initSettings);
  const applyExternalSettings = useSettingsStore((s) => s.applyExternalSettings);
  const autoSaveEnabled = useSettingsStore((s) => s.autoSaveEnabled);
  const autoSaveDelayMs = useSettingsStore((s) => s.autoSaveDelayMs);
  const toggleSettings = useSettingsStore((s) => s.toggleSettings);
  const openSettings = useSettingsStore((s) => s.openSettings);

  const { t } = useI18n();
  const translateRef = useRef(t);
  const closeInProgressRef = useRef(false);

  useEffect(() => {
    translateRef.current = t;
  }, [t]);

  // Startup initialization: settings, platform detection, and cold/warm OS file open.
  useEffect(() => {
    let active = true;

    void (async () => {
      await initSettings();
      const detectedPlatform = await getPlatform();
      if (!active) return;
      setPlatform(detectedPlatform);

      const queryFile = new URLSearchParams(window.location.search).get("file");
      if (queryFile) {
        await openDocumentFromPath(queryFile);
        return;
      }

      const pendingFiles = await getPendingOpenFiles().catch(() => []);
      if (!active || pendingFiles.length === 0) return;

      const [first, ...rest] = pendingFiles;
      await openDocumentFromPath(first);
      for (const extraPath of rest) {
        void openNewWindow(extraPath);
      }
    })();

    let unlistenMenu: (() => void) | undefined;
    let unlistenOsOpen: (() => void) | undefined;
    let unlistenSettings: (() => void) | undefined;

    void onMenuAction((actionId) => {
      const tr = translateRef.current;
      switch (actionId) {
        case "file.new":
          void createNewDocumentWithGuard(tr);
          break;
        case "file.open":
          void openDocumentWithGuard(tr);
          break;
        case "file.save":
          void saveCurrentDocument(tr);
          break;
        case "file.save_as":
          void saveDocumentAs(tr);
          break;
        case "app.preferences":
          openSettings();
          break;
        case "view.toggle_sidebar":
          toggleSidebar();
          break;
        case "view.toggle_source":
          toggleMode();
          break;
        case "view.toggle_focus":
          toggleFocusMode();
          break;
        default:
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

    return () => {
      active = false;
      unlistenMenu?.();
      unlistenOsOpen?.();
      unlistenSettings?.();
    };
  }, [
    applyExternalSettings,
    initSettings,
    openSettings,
    setPlatform,
    toggleFocusMode,
    toggleMode,
    toggleSidebar,
  ]);

  // Global keyboard shortcuts (single-window file & view controls).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;

      const key = event.key.toLowerCase();
      const tr = translateRef.current;

      if (key === "/") {
        event.preventDefault();
        toggleMode();
      } else if (key === ",") {
        event.preventDefault();
        toggleSettings();
      } else if (event.shiftKey && key === "l") {
        event.preventDefault();
        toggleSidebar();
      } else if (event.shiftKey && key === "n") {
        event.preventDefault();
        void openNewWindow();
      } else if (!event.shiftKey && key === "n") {
        event.preventDefault();
        void createNewDocumentWithGuard(tr);
      } else if (!event.shiftKey && key === "o") {
        event.preventDefault();
        void openDocumentWithGuard(tr);
      } else if (event.shiftKey && key === "s") {
        event.preventDefault();
        void saveDocumentAs(tr);
      } else if (!event.shiftKey && key === "s") {
        event.preventDefault();
        void saveCurrentDocument(tr);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleMode, toggleSettings, toggleSidebar]);

  // Debounced auto-save for existing files when enabled in Preferences.
  useEffect(() => {
    if (!autoSaveEnabled || !filePath || !isDirty || !isTauriRuntime()) {
      return;
    }

    const timer = window.setTimeout(() => {
      void saveDocumentToPath(filePath);
    }, autoSaveDelayMs);

    return () => window.clearTimeout(timer);
  }, [autoSaveDelayMs, autoSaveEnabled, content, filePath, isDirty, lineEnding]);

  // Native close confirmation guard when the active document has unsaved edits.
  useEffect(() => {
    if (!isTauriRuntime()) {
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (useEditorStore.getState().isDirty) {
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
        if (!useEditorStore.getState().isDirty) {
          return;
        }
        event.preventDefault();

        if (closeInProgressRef.current) {
          return;
        }
        closeInProgressRef.current = true;

        try {
          const canClose = await confirmDiscardIfDirty(translateRef.current);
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
    <div className="flex h-screen w-screen flex-col overflow-hidden" data-theme="taut-light">
      <Titlebar />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {sidebarOpen && (
          <aside
            className="flex w-60 shrink-0 flex-col border-r p-4 text-xs"
            style={{
              backgroundColor: "var(--taut-bg-subtle)",
              borderColor: "var(--taut-border)",
              color: "var(--taut-text-muted)",
            }}
          >
            <div className="mb-3 font-semibold uppercase tracking-wider opacity-70">
              {t("sidebar.title")}
            </div>
            <p className="leading-relaxed">{t("sidebar.phase0Hint")}</p>
            <div
              className="mt-4 space-y-1.5 border-t pt-3"
              style={{ borderColor: "var(--taut-border)" }}
            >
              <div className="truncate" title={filePath ?? undefined}>
                {t("sidebar.currentFile", { value: filePath ?? t("sidebar.unsavedFile") })}
              </div>
              <div>{t("sidebar.platform", { value: platform })}</div>
              <div>
                {t("sidebar.mode", {
                  value: mode === "wysiwyg" ? t("status.modeWysiwyg") : t("status.modeSource"),
                })}
              </div>
            </div>
          </aside>
        )}

        <main
          className="min-h-0 flex-1 overflow-y-auto"
          style={{ backgroundColor: "var(--taut-bg)" }}
        >
          {mode === "wysiwyg" ? (
            <WysiwygEditor
              key={documentVersion}
              initialContent={content}
              assetToken={assetToken}
              platform={platform}
              focusMode={focusMode}
              onChange={updateContent}
            />
          ) : (
            <div
              className="mx-auto h-full w-full px-8 py-8"
              style={{ maxWidth: "var(--taut-editor-max-width)" }}
            >
              <textarea
                aria-label={t("editor.sourceAriaLabel")}
                value={content}
                onChange={(e) => updateContent(e.target.value)}
                spellCheck={false}
                className="h-full min-h-[calc(100vh-140px)] w-full resize-none bg-transparent text-sm leading-7 outline-none"
                style={{
                  fontFamily: "var(--taut-font-mono)",
                  color: "var(--taut-text)",
                }}
              />
            </div>
          )}
        </main>
      </div>

      <Statusbar />
      <SettingsModal />
    </div>
  );
}

export default App;
