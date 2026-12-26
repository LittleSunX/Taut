import { translate, type TranslationKey } from "@/i18n";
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
  syncWatchedFiles,
  watchStandaloneFile,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useRecentStore } from "@/stores/recentStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { flushActiveWysiwygEditor } from "@/stores/wysiwyg-sync";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

// Per-tab serialized save chains so rapid saves on one tab never overlap on disk,
// never block unrelated tabs, and never read or clobber a different tab's content.
const pendingSavesByTab = new Map<string, Promise<boolean>>();

// Monotonic request ID to drop stale out-of-order async file open completions.
let openRequestSeq = 0;

function reportFlushFailure(tabId: string, error?: string, t?: TranslateFn): void {
  const base = t
    ? t("editor.syncFlushFailed")
    : translate(useSettingsStore.getState().locale, "editor.syncFlushFailed");
  const message = error ? `${base} (${error})` : base;
  const store = useEditorStore.getState();
  store.setTabSaveStatus(tabId, "error", message);
  store.showNotice({ kind: "error", text: message });
}

/**
 * Re-watches a file-backed tab's directory (promoting it to MRU in the Rust watcher)
 * and compares disk `mtimeMs` against the tab's recorded timestamp so external edits
 * made while the tab was inactive or evicted are caught immediately.
 */
export async function syncActiveTabWatchAndCheckConflict(
  path: string,
  tabId?: string,
): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  try {
    const result = await watchStandaloneFile(path);
    if (!result) {
      return;
    }
    const store = useEditorStore.getState();
    const tab = tabId ? store.tabs.find((item) => item.id === tabId) : store.findTabByPath(path);
    if (tab && result.assetToken && result.assetToken !== tab.assetToken) {
      store.setAssetToken(result.assetToken, tab.id);
    }
    if (tab && result.mtimeMs > 0 && tab.mtimeMs !== null && result.mtimeMs !== tab.mtimeMs) {
      store.markExternalConflictForPath(path, result.mtimeMs);
    }
  } catch {
    // Ignore transient watch/stat failures (e.g. file removed externally).
  }
}

/**
 * Notifies the Rust watcher manager of all currently open file-backed tabs so
 * directories belonging solely to closed tabs are unwatched and slots reclaimed.
 */
export function syncOpenTabWatchers(): void {
  if (!isTauriRuntime()) {
    return;
  }
  const openPaths = useEditorStore
    .getState()
    .tabs.map((tab) => tab.filePath)
    .filter((p): p is string => Boolean(p));
  void syncWatchedFiles(openPaths).catch(() => undefined);
}

export async function saveDocumentAs(t: TranslateFn, targetTabId?: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }

  const tabId = targetTabId ?? useEditorStore.getState().activeTabId;
  const flush = flushActiveWysiwygEditor(tabId);
  if (!flush.ok) {
    reportFlushFailure(tabId, flush.error, t);
    return false;
  }
  const tab = useEditorStore.getState().tabs.find((item) => item.id === tabId);
  if (!tab) {
    return false;
  }

  const defaultName = tab.title ?? t("app.untitled");
  const targetPath = await pickSaveMarkdownDialog(
    t("dialog.saveTitle"),
    t("dialog.markdownFilter"),
    defaultName,
  );

  if (!targetPath) {
    return false;
  }

  return saveDocumentToPath(targetPath, tabId);
}

export async function saveDocumentToPath(
  targetPath: string,
  targetTabId?: string,
): Promise<boolean> {
  const tabId = targetTabId ?? useEditorStore.getState().activeTabId;

  const run = async (): Promise<boolean> => {
    const flush = flushActiveWysiwygEditor(tabId);
    if (!flush.ok) {
      reportFlushFailure(tabId, flush.error);
      return false;
    }
    const store = useEditorStore.getState();
    const tab = store.tabs.find((item) => item.id === tabId);
    if (!tab) {
      // Tab was closed before this queued save ran; abort safely without touching other tabs.
      return false;
    }

    const contentSnapshot = tab.content;
    const lineEndingSnapshot = tab.lineEnding;
    const hasBomSnapshot = tab.hasBom;

    store.setTabSaveStatus(tabId, "saving");
    try {
      const result = await saveMarkdown(
        targetPath,
        contentSnapshot,
        lineEndingSnapshot,
        hasBomSnapshot,
      );
      useEditorStore.getState().markSaved(result, contentSnapshot, lineEndingSnapshot, tabId);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      useEditorStore.getState().setTabSaveStatus(tabId, "error", message);
      return false;
    }
  };

  const previous = pendingSavesByTab.get(tabId);
  const nextPromise = (previous ? previous.catch(() => false).then(run) : run()).finally(() => {
    if (pendingSavesByTab.get(tabId) === nextPromise) {
      pendingSavesByTab.delete(tabId);
    }
  });
  pendingSavesByTab.set(tabId, nextPromise);
  return nextPromise;
}

export async function saveCurrentDocument(t: TranslateFn, targetTabId?: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }

  const tabId = targetTabId ?? useEditorStore.getState().activeTabId;
  const flush = flushActiveWysiwygEditor(tabId);
  if (!flush.ok) {
    reportFlushFailure(tabId, flush.error, t);
    return false;
  }
  const tab = useEditorStore.getState().tabs.find((item) => item.id === tabId);
  if (!tab) {
    return false;
  }

  if (!tab.filePath) {
    return saveDocumentAs(t, tabId);
  }
  return saveDocumentToPath(tab.filePath, tabId);
}

export async function confirmDiscardIfDirty(
  t: TranslateFn,
  targetTabId?: string,
): Promise<boolean> {
  const tabId = targetTabId ?? useEditorStore.getState().activeTabId;
  const flush = flushActiveWysiwygEditor(tabId);
  if (!flush.ok) {
    reportFlushFailure(tabId, flush.error, t);
    return false;
  }
  const tab = useEditorStore.getState().tabs.find((item) => item.id === tabId);
  if (!tab || !tab.isDirty) {
    return true;
  }

  const displayName = tab.title ?? t("app.untitled");
  const choice = await confirmUnsavedChanges({
    title: t("dialog.unsavedTitle"),
    message: t("dialog.unsavedMessage", { name: displayName }),
    saveLabel: t("dialog.save"),
    discardLabel: t("dialog.dontSave"),
    cancelLabel: t("dialog.cancel"),
  });

  if (choice === "save") {
    return saveCurrentDocument(t, tabId);
  }
  if (choice === "discard") {
    return true;
  }
  return false;
}

export async function createNewDocumentWithGuard(t: TranslateFn): Promise<boolean> {
  const activeTabId = useEditorStore.getState().activeTabId;
  const flush = flushActiveWysiwygEditor(activeTabId);
  if (!flush.ok) {
    reportFlushFailure(activeTabId, flush.error, t);
    return false;
  }
  if (useSettingsStore.getState().openFilesInNewTab) {
    const state = useEditorStore.getState();
    if (!state.filePath && !state.isDirty && !state.isInitialWelcome && state.content === "") {
      return true;
    }
    useEditorStore.getState().openNewTab();
    return true;
  }

  const canProceed = await confirmDiscardIfDirty(t);
  if (!canProceed) {
    return false;
  }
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
      openRequestSeq += 1;
      if (existingTab.id !== editor.activeTabId) {
        editor.switchTab(existingTab.id);
        useWorkspaceStore.getState().expandAncestorsForFile(path);
      }
      return true;
    }
  }

  const reqId = options?.forceReload ? null : ++openRequestSeq;

  try {
    const payload = await readMarkdown(path);
    // Drop stale navigation completions if the user triggered a newer open while disk I/O was in flight.
    if (reqId !== null && reqId !== openRequestSeq) {
      return false;
    }
    useEditorStore.getState().loadDocument(payload, {
      openInNewTab,
      forceReload: options?.forceReload,
    });
    useWorkspaceStore.getState().expandAncestorsForFile(payload.path);
    void syncActiveTabWatchAndCheckConflict(payload.path);
    return true;
  } catch (err) {
    if (reqId !== null && reqId !== openRequestSeq) {
      return false;
    }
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
  const flush = flushActiveWysiwygEditor(tabId);
  if (!flush.ok) {
    reportFlushFailure(tabId, flush.error, t);
    return false;
  }
  const store = useEditorStore.getState();
  const target = store.tabs.find((tab) => tab.id === tabId);
  if (!target) return true;

  if (target.isDirty) {
    if (store.activeTabId !== tabId) {
      store.switchTab(tabId);
    }
    const canClose = await confirmDiscardIfDirty(t, tabId);
    if (!canClose) {
      return false;
    }
  }

  useEditorStore.getState().closeTab(tabId);
  syncOpenTabWatchers();
  return true;
}

export async function confirmCloseWindowWithDirtyTabs(t: TranslateFn): Promise<boolean> {
  const activeTabId = useEditorStore.getState().activeTabId;
  const flush = flushActiveWysiwygEditor(activeTabId);
  if (!flush.ok) {
    reportFlushFailure(activeTabId, flush.error, t);
    return false;
  }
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
    const canProceed = await confirmDiscardIfDirty(t, tabId);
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
      const opened = await openRecentFileWithGuard(record.filePath, t);
      if (!opened) {
        useEditorStore.getState().pushClosedTabBack(record);
      }
      return opened;
    }
    useEditorStore.getState().pushClosedTabBack(record);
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
  const activeTabId = useEditorStore.getState().activeTabId;
  const flush = flushActiveWysiwygEditor(activeTabId);
  if (!flush.ok) {
    reportFlushFailure(activeTabId, flush.error);
    await openNewWindow(path);
    return;
  }
  const state = useEditorStore.getState();
  const canReuseCurrentWindow =
    !state.filePath && !state.isDirty && (state.isInitialWelcome || state.content.length === 0);

  if (canReuseCurrentWindow) {
    await openDocumentFromPath(path);
  } else {
    await openNewWindow(path);
  }
}
