import type { TranslationKey } from "@/i18n";
import {
  authorizeRecentFile,
  authorizeRecentWorkspace,
  confirmUnsavedChanges,
  isTauriRuntime,
  openNewWindow,
  openWorkspace,
  pickOpenMarkdownDialog,
  pickOpenWorkspaceDialog,
  pickSaveMarkdownDialog,
  readMarkdown,
  saveMarkdown,
  watchStandaloneFile,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { flushActiveWysiwygEditor } from "@/stores/wysiwyg-sync";
import { useRecentStore } from "@/stores/recentStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

let activeSavePromise: Promise<boolean> | null = null;

export async function saveDocumentAs(t: TranslateFn): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }

  const state = useEditorStore.getState();
  const defaultName = state.title ?? t("app.untitled");
  const targetPath = await pickSaveMarkdownDialog(
    t("dialog.saveTitle"),
    t("dialog.markdownFilter"),
    defaultName,
  );

  if (!targetPath) {
    return false;
  }

  return saveDocumentToPath(targetPath);
}

export async function saveDocumentToPath(targetPath: string): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    flushActiveWysiwygEditor();
    const store = useEditorStore.getState();
    const contentSnapshot = store.content;
    const lineEndingSnapshot = store.lineEnding;
    const hasBomSnapshot = store.hasBom;

    store.setSaveStatus("saving");
    try {
      const result = await saveMarkdown(
        targetPath,
        contentSnapshot,
        lineEndingSnapshot,
        hasBomSnapshot,
      );
      useEditorStore.getState().markSaved(result, contentSnapshot, lineEndingSnapshot);
      useWorkspaceStore.getState().setExternalConflict(null);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      useEditorStore.getState().setSaveStatus("error", message);
      return false;
    }
  };

  if (activeSavePromise) {
    await activeSavePromise;
  }
  activeSavePromise = run().finally(() => {
    activeSavePromise = null;
  });
  return activeSavePromise;
}

export async function saveCurrentDocument(t: TranslateFn): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }

  const { filePath } = useEditorStore.getState();
  if (!filePath) {
    return saveDocumentAs(t);
  }
  return saveDocumentToPath(filePath);
}

export async function confirmDiscardIfDirty(t: TranslateFn): Promise<boolean> {
  flushActiveWysiwygEditor();
  const { isDirty, title } = useEditorStore.getState();
  if (!isDirty) {
    return true;
  }

  const displayName = title ?? t("app.untitled");
  const choice = await confirmUnsavedChanges({
    title: t("dialog.unsavedTitle"),
    message: t("dialog.unsavedMessage", { name: displayName }),
    saveLabel: t("dialog.save"),
    discardLabel: t("dialog.dontSave"),
    cancelLabel: t("dialog.cancel"),
  });

  if (choice === "save") {
    return saveCurrentDocument(t);
  }
  if (choice === "discard") {
    return true;
  }
  return false;
}

export async function createNewDocumentWithGuard(t: TranslateFn): Promise<boolean> {
  if (useSettingsStore.getState().openFilesInNewTab) {
    const state = useEditorStore.getState();
    if (!state.filePath && !state.isDirty && !state.isInitialWelcome && state.content === "") {
      return true;
    }
    useWorkspaceStore.getState().setExternalConflict(null);
    useEditorStore.getState().openNewTab();
    return true;
  }

  const canProceed = await confirmDiscardIfDirty(t);
  if (!canProceed) {
    return false;
  }
  useWorkspaceStore.getState().setExternalConflict(null);
  useEditorStore.getState().newDocument();
  return true;
}

export async function openDocumentFromPath(
  path: string,
  options?: { forceReload?: boolean; openInNewTab?: boolean },
): Promise<boolean> {
  const editor = useEditorStore.getState();
  const openInNewTab = options?.openInNewTab ?? useSettingsStore.getState().openFilesInNewTab;

  // If the file is already open in another tab and this is not a forced reload, switch straight to it.
  if (!options?.forceReload) {
    const existingTab = editor.findTabByPath(path);
    if (existingTab) {
      if (existingTab.id !== editor.activeTabId) {
        editor.switchTab(existingTab.id);
        useWorkspaceStore.getState().setExternalConflict(null);
        useWorkspaceStore.getState().expandAncestorsForFile(path);
      }
      return true;
    }
  }

  try {
    const payload = await readMarkdown(path);
    useWorkspaceStore.getState().setExternalConflict(null);
    useEditorStore.getState().loadDocument(payload, {
      openInNewTab,
      forceReload: options?.forceReload,
    });
    useWorkspaceStore.getState().expandAncestorsForFile(payload.path);
    void watchStandaloneFile(payload.path).catch(() => undefined);
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    useEditorStore.getState().setSaveStatus("error", message);
    return false;
  }
}

export async function openDocumentWithGuard(t: TranslateFn): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }

  const targetPath = await pickOpenMarkdownDialog(
    t("dialog.openTitle"),
    t("dialog.markdownFilter"),
  );
  if (!targetPath) {
    return false;
  }

  const state = useEditorStore.getState();
  const existingTab = state.findTabByPath(targetPath);
  if (existingTab) {
    state.switchTab(existingTab.id);
    return true;
  }

  if (!useSettingsStore.getState().openFilesInNewTab) {
    const canProceed = await confirmDiscardIfDirty(t);
    if (!canProceed) {
      return false;
    }
  }

  return openDocumentFromPath(targetPath);
}

export async function openWorkspaceFromPath(
  folder: string,
  options?: { openSidebar?: boolean },
): Promise<boolean> {
  try {
    const tree = await openWorkspace(folder);
    const ws = useWorkspaceStore.getState();
    ws.setWorkspace(tree);
    if (options?.openSidebar) {
      ws.setActiveTab("files");
      await useSettingsStore.getState().setSidebarOpen(true);
    }
    return true;
  } catch {
    return false;
  }
}

export async function openWorkspaceWithDialog(t: TranslateFn): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  const folder = await pickOpenWorkspaceDialog(t("dialog.openFolderTitle"));
  if (!folder) {
    return false;
  }
  return openWorkspaceFromPath(folder, { openSidebar: true });
}

export async function openRecentFileWithGuard(path: string, t: TranslateFn): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  const state = useEditorStore.getState();
  const existing = state.findTabByPath(path);
  if (existing) {
    state.switchTab(existing.id);
    return true;
  }
  if (!useSettingsStore.getState().openFilesInNewTab) {
    const canProceed = await confirmDiscardIfDirty(t);
    if (!canProceed) {
      return false;
    }
  }
  try {
    const authorized = await authorizeRecentFile(path);
    return await openDocumentFromPath(authorized);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    useEditorStore.getState().setSaveStatus("error", message);
    void useRecentStore.getState().refreshRecent();
    return false;
  }
}

export async function closeTabWithGuard(tabId: string, t: TranslateFn): Promise<boolean> {
  const store = useEditorStore.getState();
  const target = store.tabs.find((tab) => tab.id === tabId);
  if (!target) return true;

  if (target.isDirty) {
    if (store.activeTabId !== tabId) {
      store.switchTab(tabId);
    }
    const canClose = await confirmDiscardIfDirty(t);
    if (!canClose) {
      return false;
    }
  }

  useWorkspaceStore.getState().setExternalConflict(null);
  useEditorStore.getState().closeTab(tabId);
  return true;
}

export async function confirmCloseWindowWithDirtyTabs(t: TranslateFn): Promise<boolean> {
  const dirtyIds = useEditorStore
    .getState()
    .tabs.filter((tab) => tab.isDirty)
    .map((tab) => tab.id);

  for (const tabId of dirtyIds) {
    const tab = useEditorStore.getState().tabs.find((item) => item.id === tabId);
    if (!tab || !tab.isDirty) continue;
    if (useEditorStore.getState().activeTabId !== tabId) {
      useEditorStore.getState().switchTab(tabId);
    }
    const canProceed = await confirmDiscardIfDirty(t);
    if (!canProceed) {
      return false;
    }
  }
  return true;
}

export async function reopenLastClosedTab(t: TranslateFn): Promise<boolean> {
  const record = useEditorStore.getState().popClosedTab();
  if (!record) return false;
  if (record.filePath) {
    if (isTauriRuntime()) {
      return openRecentFileWithGuard(record.filePath, t);
    }
    return false;
  }
  useEditorStore.getState().restoreUntitledTab(record);
  return true;
}

export async function openRecentFileInNewWindow(path: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  try {
    const authorized = await authorizeRecentFile(path);
    await openNewWindow(authorized);
    return true;
  } catch {
    void useRecentStore.getState().refreshRecent();
    return false;
  }
}

export async function openRecentWorkspace(path: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  try {
    const authorized = await authorizeRecentWorkspace(path);
    return await openWorkspaceFromPath(authorized, { openSidebar: true });
  } catch {
    void useRecentStore.getState().refreshRecent();
    return false;
  }
}

export async function restorePreviousSessionIfEnabled(): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  const recent = await useRecentStore.getState().refreshRecent();
  if (!useSettingsStore.getState().restoreLastSession) {
    return;
  }

  if (recent.lastWorkspace) {
    try {
      const authorizedWs = await authorizeRecentWorkspace(recent.lastWorkspace);
      await openWorkspaceFromPath(authorizedWs, { openSidebar: false });
    } catch {
      // Ignore if last workspace was moved or disconnected.
    }
  }

  if (recent.lastFile) {
    try {
      const authorizedFile = await authorizeRecentFile(recent.lastFile);
      await openDocumentFromPath(authorizedFile);
    } catch {
      // Ignore if last file was moved or deleted.
    }
  }
}

/**
 * Handles an OS-initiated file open (double-click `.md` or single-instance forward):
 * loads into the current window if it is an untouched welcome/blank buffer,
 * otherwise opens the document in a fresh document window.
 */
export async function handleOsOpenedFile(path: string): Promise<void> {
  const state = useEditorStore.getState();
  const canReuseCurrentWindow =
    !state.filePath && !state.isDirty && (state.isInitialWelcome || state.content.length === 0);

  if (canReuseCurrentWindow) {
    await openDocumentFromPath(path);
  } else {
    await openNewWindow(path);
  }
}
