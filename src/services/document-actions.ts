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
import { useRecentStore } from "@/stores/recentStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { normalizePathForCompare } from "@/utils/file-tree";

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
  const canProceed = await confirmDiscardIfDirty(t);
  if (!canProceed) {
    return false;
  }
  useWorkspaceStore.getState().setExternalConflict(null);
  useEditorStore.getState().newDocument();
  return true;
}

export async function openDocumentFromPath(path: string): Promise<boolean> {
  try {
    const payload = await readMarkdown(path);
    useWorkspaceStore.getState().setExternalConflict(null);
    useEditorStore.getState().loadDocument(payload);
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
  if (state.filePath === targetPath && !state.isDirty) {
    return true;
  }

  const canProceed = await confirmDiscardIfDirty(t);
  if (!canProceed) {
    return false;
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
  if (state.filePath && normalizePathForCompare(state.filePath) === normalizePathForCompare(path)) {
    if (!state.isDirty) {
      return true;
    }
  }
  const canProceed = await confirmDiscardIfDirty(t);
  if (!canProceed) {
    return false;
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
