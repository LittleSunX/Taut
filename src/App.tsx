import { useCallback, useEffect, useRef } from "react";
import { AboutModal } from "@/components/about/AboutModal";
import { EditorErrorBoundary } from "@/components/common/ErrorBoundary";
import { EditorContainer, type EditorContainerHandle } from "@/components/editor/EditorContainer";
import { PdfExportModal } from "@/components/export/PdfExportModal";
import { QuickOpenModal } from "@/components/quick-open/QuickOpenModal";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { Statusbar } from "@/components/statusbar/Statusbar";
import { Titlebar } from "@/components/titlebar/Titlebar";
import { UpdateModal } from "@/components/updater/UpdateModal";
import { useAppBootstrap } from "@/hooks/useAppBootstrap";
import { useAutoSaveAndCloseGuard } from "@/hooks/useAutoSaveAndCloseGuard";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useTauriNativeEvents } from "@/hooks/useTauriNativeEvents";
import { useI18n } from "@/i18n/useI18n";
import { confirmDiscardIfDirty, openDocumentFromPath } from "@/services/document-actions";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { normalizePathForCompare } from "@/utils/file-tree";

export function App() {
  const sidebarOpen = useSettingsStore((s) => s.sidebarOpen);
  const setSidebarOpen = useSettingsStore((s) => s.setSidebarOpen);

  const { t, locale } = useI18n();
  const translateRef = useRef(t);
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

  useAppBootstrap();
  useTauriNativeEvents({
    editorRef,
    translateRef,
    onOpenWorkspaceSearch: openWorkspaceSearch,
  });
  useGlobalShortcuts({
    editorRef,
    translateRef,
    onOpenWorkspaceSearch: openWorkspaceSearch,
  });
  useAutoSaveAndCloseGuard(translateRef);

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
      <UpdateModal />
      <QuickOpenModal />
      <PdfExportModal />
    </div>
  );
}

export default App;
