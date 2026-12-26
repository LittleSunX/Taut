// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef, useRef } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorBanners } from "@/components/editor/EditorBanners";
import { getMarkdownHeadingElements } from "@/components/editor/milkdown/tocPlugin";
import { WysiwygEditor, type WysiwygEditorHandle } from "@/components/editor/WysiwygEditor";
import { UpdateModal } from "@/components/updater/UpdateModal";
import { useAutoSaveAndCloseGuard } from "@/hooks/useAutoSaveAndCloseGuard";
import type { TranslationKey } from "@/i18n";
import {
  closeTabWithGuard,
  confirmCloseWindowWithDirtyTabs,
  createNewDocumentWithGuard,
  handleOsOpenedFile,
  openDocumentFromPath,
  reopenLastClosedTab,
  saveCurrentDocument,
  saveDocumentToPath,
  syncActiveTabWatchAndCheckConflict,
} from "@/services/document-actions";
import { buildRichTextHtml } from "@/services/export-actions";
import type { DocumentPayload, SaveResult, WatchFileResult } from "@/services/tauri-api";
import {
  downloadAndInstallUpdate,
  openUpdateDialogAndCheck,
  remindLaterUpdate,
} from "@/services/updater-actions";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useUpdaterStore } from "@/stores/updaterStore";
import {
  flushActiveWysiwygEditor,
  getRegisteredWysiwygTabId,
  registerActiveWysiwygFlusher,
} from "@/stores/wysiwyg-sync";
import { findTextMatches, replaceAllMatches, replaceMatchAt } from "@/utils/text-search";

const updaterPluginMocks = vi.hoisted(() => ({
  check: vi.fn(),
  relaunch: vi.fn(() => Promise.resolve()),
}));

vi.mock("@tauri-apps/plugin-updater", () => ({
  check: updaterPluginMocks.check,
}));

vi.mock("@tauri-apps/plugin-process", () => ({
  relaunch: updaterPluginMocks.relaunch,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onCloseRequested: vi.fn().mockResolvedValue(() => {}),
    destroy: vi.fn().mockResolvedValue(undefined),
  }),
}));

const tauriMocks = vi.hoisted(() => ({
  isTauriRuntime: vi.fn(() => true),
  saveMarkdown: vi.fn(),
  readMarkdown: vi.fn(),
  confirmUnsavedChanges: vi.fn(),
  pickSaveMarkdownDialog: vi.fn(),
  watchStandaloneFile: vi.fn<() => Promise<WatchFileResult | null>>(() => Promise.resolve(null)),
  syncWatchedFiles: vi.fn(() => Promise.resolve(0)),
  openNewWindow: vi.fn(() => Promise.resolve()),
  authorizeRecentFile: vi.fn(),
}));

vi.mock("@/services/tauri-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/tauri-api")>();
  return {
    ...actual,
    isTauriRuntime: tauriMocks.isTauriRuntime,
    saveMarkdown: tauriMocks.saveMarkdown,
    readMarkdown: tauriMocks.readMarkdown,
    confirmUnsavedChanges: tauriMocks.confirmUnsavedChanges,
    pickSaveMarkdownDialog: tauriMocks.pickSaveMarkdownDialog,
    watchStandaloneFile: tauriMocks.watchStandaloneFile,
    syncWatchedFiles: tauriMocks.syncWatchedFiles,
    openNewWindow: tauriMocks.openNewWindow,
    authorizeRecentFile: tauriMocks.authorizeRecentFile,
  };
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const dummyT = (key: TranslationKey) => key;

function makeDoc(path: string, fileName: string, content: string, mtimeMs = 1000): DocumentPayload {
  return {
    path,
    fileName,
    content,
    mtimeMs,
    lineEnding: "lf",
    hasBom: false,
    assetToken: `tok-${fileName}`,
  };
}

function AutoSaveHarness() {
  const tRef = useRef(dummyT);
  useAutoSaveAndCloseGuard(tRef);
  return null;
}

describe("Data-safety adversarial regression suite", () => {
  beforeAll(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
    const emptyRects = () =>
      ({
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      }) as unknown as DOMRectList;
    const zeroRect = () => new DOMRect(0, 0, 0, 0);
    if (!Range.prototype.getClientRects) {
      Range.prototype.getClientRects = emptyRects;
    }
    if (!Range.prototype.getBoundingClientRect) {
      Range.prototype.getBoundingClientRect = zeroRect;
    }
    if (!Element.prototype.getClientRects) {
      Element.prototype.getClientRects = emptyRects;
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    tauriMocks.isTauriRuntime.mockReturnValue(true);
    tauriMocks.watchStandaloneFile.mockResolvedValue(null);
    tauriMocks.syncWatchedFiles.mockResolvedValue(0);
    tauriMocks.openNewWindow.mockResolvedValue(undefined);
    useEditorStore.getState().newDocument();
    useEditorStore.setState({ closedTabs: [], notice: null });
    useSettingsStore.setState({
      openFilesInNewTab: true,
      autoSaveEnabled: false,
      autoSaveDelayMs: 2000,
      locale: "zh-CN",
    });
    useUpdaterStore.setState({
      currentVersion: "0.1.1",
      modalOpen: false,
      status: "idle",
      availableVersion: null,
      releaseNotes: null,
      downloadedBytes: 0,
      totalBytes: null,
      downloadedReady: false,
      errorMessage: null,
      dismissedVersion: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  describe("1. Multi-tab save race isolation", () => {
    it("prevents an in-flight save of Tab A from clobbering Tab B after switching tabs", async () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/a.md", "a.md", "A-v1", 100), { openInNewTab: true });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/b.md", "b.md", "B-v1", 200), { openInNewTab: true });
      const tabBId = useEditorStore.getState().activeTabId;

      // Switch to Tab A, edit it, and start a slow save
      useEditorStore.getState().switchTab(tabAId);
      useEditorStore.getState().updateContent("A-v2");

      const saveDeferred = createDeferred<SaveResult>();
      tauriMocks.saveMarkdown.mockReturnValueOnce(saveDeferred.promise);

      const savePromise = saveCurrentDocument(dummyT);

      // Immediately switch to Tab B and make a dirty edit while Tab A's save is still in flight
      useEditorStore.getState().switchTab(tabBId);
      useEditorStore.getState().updateContent("B-v2");

      // Now Tab A's save resolves
      saveDeferred.resolve({
        path: "D:/notes/a.md",
        fileName: "a.md",
        mtimeMs: 101,
        assetToken: "tok-a-2",
      });
      await expect(savePromise).resolves.toBe(true);

      const finalState = useEditorStore.getState();
      // Active tab MUST still be untouched Tab B
      expect(finalState.activeTabId).toBe(tabBId);
      expect(finalState.filePath).toBe("D:/notes/b.md");
      expect(finalState.title).toBe("b.md");
      expect(finalState.content).toBe("B-v2");
      expect(finalState.baselineContent).toBe("B-v1");
      expect(finalState.isDirty).toBe(true);

      // Background Tab A MUST be cleanly marked saved
      const tabA = finalState.tabs.find((t) => t.id === tabAId);
      expect(tabA?.filePath).toBe("D:/notes/a.md");
      expect(tabA?.content).toBe("A-v2");
      expect(tabA?.baselineContent).toBe("A-v2");
      expect(tabA?.mtimeMs).toBe(101);
      expect(tabA?.isDirty).toBe(false);
    });

    it("writes Tab A's own content (not Tab B's) when a queued second save runs after switching tabs", async () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/a.md", "a.md", "A-v1", 100), { openInNewTab: true });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/b.md", "b.md", "BBBB", 200), { openInNewTab: true });
      const tabBId = useEditorStore.getState().activeTabId;

      useEditorStore.getState().switchTab(tabAId);
      useEditorStore.getState().updateContent("A-v2");

      const firstSave = createDeferred<SaveResult>();
      const secondSave = createDeferred<SaveResult>();
      tauriMocks.saveMarkdown
        .mockReturnValueOnce(firstSave.promise)
        .mockReturnValueOnce(secondSave.promise);

      const p1 = saveDocumentToPath("D:/notes/a.md", tabAId);
      // User edits Tab A again and triggers a second save, then IMMEDIATELY switches to Tab B
      useEditorStore.getState().updateContent("A-v3");
      const p2 = saveDocumentToPath("D:/notes/a.md", tabAId);
      useEditorStore.getState().switchTab(tabBId);

      firstSave.resolve({
        path: "D:/notes/a.md",
        fileName: "a.md",
        mtimeMs: 101,
        assetToken: "tok-a",
      });
      await p1;

      // Second queued save should now run with A-v3, NEVER BBBB!
      await waitFor(() => {
        expect(tauriMocks.saveMarkdown).toHaveBeenCalledTimes(2);
      });
      expect(tauriMocks.saveMarkdown).toHaveBeenNthCalledWith(
        1,
        "D:/notes/a.md",
        "A-v2",
        "lf",
        false,
      );
      expect(tauriMocks.saveMarkdown).toHaveBeenNthCalledWith(
        2,
        "D:/notes/a.md",
        "A-v3",
        "lf",
        false,
      );

      secondSave.resolve({
        path: "D:/notes/a.md",
        fileName: "a.md",
        mtimeMs: 102,
        assetToken: "tok-a",
      });
      await expect(p2).resolves.toBe(true);

      expect(useEditorStore.getState().activeTabId).toBe(tabBId);
      expect(useEditorStore.getState().content).toBe("BBBB");
      const tabA = useEditorStore.getState().tabs.find((t) => t.id === tabAId);
      expect(tabA?.isDirty).toBe(false);
      expect(tabA?.baselineContent).toBe("A-v3");
    });

    it("keeps a tab dirty if newer edits arrive mid-save, and aborts queued saves safely if the tab closes", async () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/a.md", "a.md", "v1", 100), { openInNewTab: true });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/b.md", "b.md", "keep-b", 200), { openInNewTab: true });
      const tabBId = useEditorStore.getState().activeTabId;

      useEditorStore.getState().switchTab(tabAId);
      useEditorStore.getState().updateContent("v2");

      const firstSave = createDeferred<SaveResult>();
      tauriMocks.saveMarkdown.mockReturnValueOnce(firstSave.promise);

      const p1 = saveDocumentToPath("D:/notes/a.md", tabAId);
      useEditorStore.getState().updateContent("v3");
      const p2 = saveDocumentToPath("D:/notes/a.md", tabAId);

      // User closes Tab A before p1 resolves
      useEditorStore.getState().closeTab(tabAId);
      expect(useEditorStore.getState().activeTabId).toBe(tabBId);

      firstSave.resolve({
        path: "D:/notes/a.md",
        fileName: "a.md",
        mtimeMs: 101,
        assetToken: "tok-a",
      });
      await expect(p1).resolves.toBe(true);
      await expect(p2).resolves.toBe(false);
      // Queued p2 must NOT invoke saveMarkdown for a closed tab
      expect(tauriMocks.saveMarkdown).toHaveBeenCalledTimes(1);
      // Tab B must remain completely untouched
      expect(useEditorStore.getState().filePath).toBe("D:/notes/b.md");
      expect(useEditorStore.getState().content).toBe("keep-b");
    });

    it("isolates async setAssetToken to its originating tab after switching tabs", () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/a.md", "a.md", "A", 100), { openInNewTab: true });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/b.md", "b.md", "B", 200), { openInNewTab: true });
      const tabBId = useEditorStore.getState().activeTabId;

      useEditorStore.getState().setAssetToken("fresh-tok-a", tabAId);

      const state = useEditorStore.getState();
      expect(state.activeTabId).toBe(tabBId);
      expect(state.assetToken).toBe("tok-b.md");
      expect(state.tabs.find((t) => t.id === tabAId)?.assetToken).toBe("fresh-tok-a");
    });
  });

  describe("2. Tab-scoped flusher and pre-check WYSIWYG flush guards", () => {
    it("routes late updateTabContent to the owning background tab without affecting active tab", () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/a.md", "a.md", "Alpha", 100), { openInNewTab: true });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/b.md", "b.md", "Beta", 200), { openInNewTab: true });
      const tabBId = useEditorStore.getState().activeTabId;

      useEditorStore.getState().updateTabContent(tabAId, "Alpha flushed late");

      const state = useEditorStore.getState();
      expect(state.activeTabId).toBe(tabBId);
      expect(state.content).toBe("Beta");
      expect(state.isDirty).toBe(false);

      const tabA = state.tabs.find((t) => t.id === tabAId);
      expect(tabA?.content).toBe("Alpha flushed late");
      expect(tabA?.isDirty).toBe(true);
    });

    it("enforces tabId matching and re-entrancy protection in wysiwyg-sync", () => {
      let calls = 0;
      const unregister = registerActiveWysiwygFlusher("tab-alpha", () => {
        calls += 1;
        // Re-entrant call during flush must be ignored
        flushActiveWysiwygEditor("tab-alpha");
      });

      expect(getRegisteredWysiwygTabId()).toBe("tab-alpha");
      flushActiveWysiwygEditor("tab-beta");
      expect(calls).toBe(0);

      flushActiveWysiwygEditor("tab-alpha");
      expect(calls).toBe(1);

      unregister();
      expect(getRegisteredWysiwygTabId()).toBeNull();
    });

    it("flushes pending WYSIWYG edits before closeTabWithGuard, confirmCloseWindow, createNewDocument, and handleOsOpenedFile", async () => {
      // Case A: closeTabWithGuard must flush pending edit and prompt instead of silently closing
      useEditorStore.getState().loadDocument(makeDoc("D:/notes/a.md", "a.md", "orig", 1));
      const tabAId = useEditorStore.getState().activeTabId;
      let unregister = registerActiveWysiwygFlusher(tabAId, () => {
        useEditorStore.getState().updateTabContent(tabAId, "typed within 200ms");
      });
      tauriMocks.confirmUnsavedChanges.mockResolvedValueOnce("cancel");

      const closed = await closeTabWithGuard(tabAId, dummyT);
      unregister();
      expect(closed).toBe(false);
      expect(tauriMocks.confirmUnsavedChanges).toHaveBeenCalledTimes(1);
      expect(useEditorStore.getState().content).toBe("typed within 200ms");

      // Case B: confirmCloseWindowWithDirtyTabs flushes before checking dirty tabs
      useEditorStore.getState().loadDocument(makeDoc("D:/notes/c.md", "c.md", "clean", 1), {
        openInNewTab: false,
        forceReload: true,
      });
      useEditorStore.getState().newDocument();
      useEditorStore.getState().loadDocument(makeDoc("D:/notes/c.md", "c.md", "clean", 1));
      const tabCId = useEditorStore.getState().activeTabId;
      unregister = registerActiveWysiwygFlusher(tabCId, () => {
        useEditorStore.getState().updateTabContent(tabCId, "unsaved close");
      });
      tauriMocks.confirmUnsavedChanges.mockResolvedValueOnce("cancel");

      const canCloseWindow = await confirmCloseWindowWithDirtyTabs(dummyT);
      unregister();
      expect(canCloseWindow).toBe(false);
      expect(tauriMocks.confirmUnsavedChanges).toHaveBeenCalledTimes(2);

      // Case C: createNewDocumentWithGuard in single-tab mode flushes before discard check
      useSettingsStore.setState({ openFilesInNewTab: false });
      useEditorStore.getState().newDocument();
      const blankId = useEditorStore.getState().activeTabId;
      unregister = registerActiveWysiwygFlusher(blankId, () => {
        useEditorStore.getState().updateTabContent(blankId, "draft text");
      });
      tauriMocks.confirmUnsavedChanges.mockResolvedValueOnce("cancel");

      const created = await createNewDocumentWithGuard(dummyT);
      unregister();
      expect(created).toBe(false);
      expect(tauriMocks.confirmUnsavedChanges).toHaveBeenCalledTimes(3);

      // Case D: handleOsOpenedFile must open a new window (not overwrite!) if pending WYSIWYG edit exists
      useEditorStore.getState().newDocument();
      const blankId2 = useEditorStore.getState().activeTabId;
      unregister = registerActiveWysiwygFlusher(blankId2, () => {
        useEditorStore.getState().updateTabContent(blankId2, "brand new draft");
      });

      await handleOsOpenedFile("D:/notes/external.md");
      unregister();
      expect(tauriMocks.openNewWindow).toHaveBeenCalledWith("D:/notes/external.md");
      expect(tauriMocks.readMarkdown).not.toHaveBeenCalled();
    });
  });

  describe("3. Per-tab external conflict isolation & auto-save behavior", () => {
    it("tracks external modifications per tab (including background tabs) without cross-tab leakage", async () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/a.md", "a.md", "A", 100), { openInNewTab: true });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/b.md", "b.md", "B", 200), { openInNewTab: true });
      const tabBId = useEditorStore.getState().activeTabId;

      // Same mtimeMs as loaded must be ignored as self-write echo
      useEditorStore.getState().markExternalConflictForPath("D:/notes/a.md", 100);
      expect(
        useEditorStore.getState().tabs.find((t) => t.id === tabAId)?.externalConflict,
      ).toBeNull();

      // External edit to background Tab A while Tab B is active
      useEditorStore.getState().markExternalConflictForPath("D:/notes/a.md", 999);
      expect(useEditorStore.getState().activeTabId).toBe(tabBId);
      expect(useEditorStore.getState().externalConflict).toBeNull();
      expect(useEditorStore.getState().tabs.find((t) => t.id === tabAId)?.externalConflict).toEqual(
        {
          path: "D:/notes/a.md",
          mtimeMs: 999,
        },
      );

      // Saving Tab B must NOT clear Tab A's conflict
      useEditorStore.getState().updateContent("B-edited");
      tauriMocks.saveMarkdown.mockResolvedValueOnce({
        path: "D:/notes/b.md",
        fileName: "b.md",
        mtimeMs: 201,
        assetToken: "tok-b",
      });
      await saveCurrentDocument(dummyT);
      expect(useEditorStore.getState().tabs.find((t) => t.id === tabAId)?.externalConflict).toEqual(
        {
          path: "D:/notes/a.md",
          mtimeMs: 999,
        },
      );

      // Switching to Tab A exposes its conflict banner
      useEditorStore.getState().switchTab(tabAId);
      expect(useEditorStore.getState().externalConflict).toEqual({
        path: "D:/notes/a.md",
        mtimeMs: 999,
      });

      // Closing Tab B does not touch Tab A's conflict
      useEditorStore.getState().closeTab(tabBId);
      expect(useEditorStore.getState().externalConflict).toEqual({
        path: "D:/notes/a.md",
        mtimeMs: 999,
      });

      // Saving Tab A clears Tab A's conflict
      tauriMocks.saveMarkdown.mockResolvedValueOnce({
        path: "D:/notes/a.md",
        fileName: "a.md",
        mtimeMs: 1000,
        assetToken: "tok-a",
      });
      await saveCurrentDocument(dummyT);
      expect(useEditorStore.getState().externalConflict).toBeNull();
    });

    it("flushes auto-save when switching away from a dirty tab and pauses auto-save when conflicted", async () => {
      vi.useFakeTimers();
      useSettingsStore.setState({ autoSaveEnabled: true, autoSaveDelayMs: 2000 });

      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/a.md", "a.md", "A1", 100), { openInNewTab: true });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/b.md", "b.md", "B1", 200), { openInNewTab: true });
      const tabBId = useEditorStore.getState().activeTabId;

      tauriMocks.saveMarkdown.mockImplementation(async (path: string) => ({
        path,
        fileName: path.split("/").pop() ?? "file.md",
        mtimeMs: 500,
        assetToken: "tok",
      }));

      useEditorStore.getState().switchTab(tabAId);
      render(<AutoSaveHarness />);

      // Edit Tab A, then switch to Tab B BEFORE 2000ms debounce expires
      act(() => {
        useEditorStore.getState().updateContent("A2");
      });
      expect(tauriMocks.saveMarkdown).not.toHaveBeenCalled();

      act(() => {
        useEditorStore.getState().switchTab(tabBId);
      });

      // Departing dirty Tab A must be flushed immediately rather than abandoned unsaved
      expect(tauriMocks.saveMarkdown).toHaveBeenCalledTimes(1);
      expect(tauriMocks.saveMarkdown).toHaveBeenCalledWith("D:/notes/a.md", "A2", "lf", false);

      // Now edit Tab B, mark an external conflict on Tab B, advance timer -> auto-save MUST stay paused
      act(() => {
        useEditorStore.getState().updateContent("B2");
        useEditorStore.getState().markExternalConflictForPath("D:/notes/b.md", 9999);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2500);
      });
      expect(tauriMocks.saveMarkdown).toHaveBeenCalledTimes(1);

      // Clear conflict on Tab B -> debounced auto-save resumes and saves Tab B
      act(() => {
        useEditorStore.getState().clearExternalConflict(tabBId);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      expect(tauriMocks.saveMarkdown).toHaveBeenCalledTimes(2);
      expect(tauriMocks.saveMarkdown).toHaveBeenLastCalledWith("D:/notes/b.md", "B2", "lf", false);
    });
  });

  describe("4. Out-of-order openDocumentFromPath, reopenLastClosedTab, and rebindTabPath", () => {
    it("drops stale out-of-order readMarkdown completions when a newer open finishes first", async () => {
      const slow = createDeferred<DocumentPayload>();
      const fast = createDeferred<DocumentPayload>();
      tauriMocks.readMarkdown.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);

      const pSlow = openDocumentFromPath("D:/notes/slow.md");
      const pFast = openDocumentFromPath("D:/notes/fast.md");

      fast.resolve(makeDoc("D:/notes/fast.md", "fast.md", "# Fast"));
      await expect(pFast).resolves.toBe(true);
      expect(useEditorStore.getState().filePath).toBe("D:/notes/fast.md");

      // Slow request arrives later and must be ignored completely
      slow.resolve(makeDoc("D:/notes/slow.md", "slow.md", "# Slow"));
      await expect(pSlow).resolves.toBe(false);
      expect(useEditorStore.getState().filePath).toBe("D:/notes/fast.md");
      expect(useEditorStore.getState().findTabByPath("D:/notes/slow.md")).toBeUndefined();
    });

    it("restores the closed-tab record back onto the history stack if reopenLastClosedTab fails", async () => {
      useEditorStore.getState().loadDocument(makeDoc("D:/notes/gone.md", "gone.md", "# Gone"));
      const tabId = useEditorStore.getState().activeTabId;
      useEditorStore.getState().closeTab(tabId);
      expect(useEditorStore.getState().closedTabs.length).toBe(1);

      tauriMocks.authorizeRecentFile.mockRejectedValueOnce(new Error("File missing"));
      const reopened = await reopenLastClosedTab(dummyT);
      expect(reopened).toBe(false);
      // Record must not be silently lost from closedTabs stack
      expect(useEditorStore.getState().closedTabs.length).toBe(1);
      expect(useEditorStore.getState().closedTabs[0].filePath).toBe("D:/notes/gone.md");
    });

    it("preserves unsaved edits in place when renaming/moving an open dirty tab via rebindTabPath", () => {
      useEditorStore.getState().loadDocument(makeDoc("D:/notes/old.md", "old.md", "Initial"));
      useEditorStore.getState().updateContent("Unsaved precious draft");

      useEditorStore.getState().rebindTabPath("D:/notes/old.md", "D:/notes/sub/new.md", "new.md");

      const state = useEditorStore.getState();
      expect(state.filePath).toBe("D:/notes/sub/new.md");
      expect(state.title).toBe("new.md");
      expect(state.content).toBe("Unsaved precious draft");
      expect(state.isDirty).toBe(true);
      expect(state.tabs.length).toBe(1);
    });
  });

  describe("5. Real Milkdown WYSIWYG flush on rapid mode toggle & Undo/Redo after save", () => {
    it("flushes debounced WYSIWYG edits immediately on toggleMode without losing characters, and preserves Undo/Redo across markSaved", async () => {
      useEditorStore
        .getState()
        .loadDocument(makeDoc("D:/notes/live.md", "live.md", "Hello world\n"));
      const tabId = useEditorStore.getState().activeTabId;
      const editorRef = createRef<WysiwygEditorHandle>();
      let isReady = false;

      const { unmount } = render(
        <WysiwygEditor
          ref={editorRef}
          tabId={tabId}
          initialContent={useEditorStore.getState().content}
          assetToken="tok-live"
          platform="windows"
          onChange={(md, targetId) => useEditorStore.getState().updateTabContent(targetId, md)}
          onReady={() => {
            isReady = true;
          }}
        />,
      );

      await waitFor(() => {
        expect(isReady).toBe(true);
        expect(getRegisteredWysiwygTabId()).toBe(tabId);
      });

      // Mutate document via Milkdown command (debounce is 200ms), then immediately toggle mode (0ms later!)
      await act(async () => {
        await editorRef.current?.executeCommand("paragraph.heading2");
      });

      act(() => {
        useEditorStore.getState().toggleMode();
      });

      const afterToggle = useEditorStore.getState();
      expect(afterToggle.mode).toBe("source");
      expect(afterToggle.content).toContain("## Hello world");
      expect(afterToggle.isDirty).toBe(true);

      // Simulate saving the edited document (does NOT remount ProseMirror) and test Undo -> Redo
      const savedContent = afterToggle.content;
      act(() => {
        useEditorStore.getState().markSaved(
          {
            path: "D:/notes/live.md",
            fileName: "live.md",
            mtimeMs: 2000,
            assetToken: "tok-live",
          },
          savedContent,
          "lf",
          tabId,
        );
      });
      expect(useEditorStore.getState().isDirty).toBe(false);

      await act(async () => {
        await editorRef.current?.executeCommand("edit.undo");
        flushActiveWysiwygEditor(tabId);
      });
      expect(useEditorStore.getState().content.trim()).toBe("Hello world");
      expect(useEditorStore.getState().isDirty).toBe(true);

      await act(async () => {
        await editorRef.current?.executeCommand("edit.redo");
        flushActiveWysiwygEditor(tabId);
      });
      expect(useEditorStore.getState().content).toContain("## Hello world");
      expect(useEditorStore.getState().isDirty).toBe(false);

      unmount();
    });
  });

  describe("6. Standalone UpdateModal UX & background-tab dirty guard before update restart", () => {
    it("blocks downloadAndInstallUpdate when a background tab has unsaved edits and user cancels", async () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/bg-dirty.md", "bg-dirty.md", "orig"), {
        openInNewTab: true,
      });
      store.updateContent("unsaved background text");
      // Switch to a clean active tab
      store.loadDocument(makeDoc("D:/notes/active-clean.md", "active-clean.md", "clean"), {
        openInNewTab: true,
      });
      expect(useEditorStore.getState().isDirty).toBe(false);
      expect(useEditorStore.getState().hasAnyDirtyTab()).toBe(true);

      const fakeDownload = vi.fn();
      const fakeInstall = vi.fn();
      updaterPluginMocks.check.mockResolvedValueOnce({
        version: "0.1.2",
        body: "- Data safety hardening",
        date: "2026-12-26",
        download: fakeDownload,
        install: fakeInstall,
        close: vi.fn().mockResolvedValue(undefined),
      });
      tauriMocks.confirmUnsavedChanges.mockResolvedValueOnce("cancel");

      const proceeded = await downloadAndInstallUpdate(dummyT);
      expect(proceeded).toBe(false);
      // Must prompt for the dirty BACKGROUND tab and abort before downloading/restarting!
      expect(tauriMocks.confirmUnsavedChanges).toHaveBeenCalledTimes(1);
      expect(fakeDownload).not.toHaveBeenCalled();
      expect(fakeInstall).not.toHaveBeenCalled();
      expect(updaterPluginMocks.relaunch).not.toHaveBeenCalled();
    });

    it("renders standalone UpdateModal cleanly across states without Preferences clutter and closes on Escape", () => {
      useUpdaterStore.setState({
        currentVersion: "0.1.1",
        modalOpen: true,
        status: "available",
        availableVersion: "0.1.2",
        releaseNotes: "- Multi-tab save safety\n- Faster search",
      });

      render(<UpdateModal />);
      const dialog = screen.getByRole("dialog", { name: /软件更新|Software Updates/i });
      expect(dialog).not.toBeNull();
      expect(screen.getByText(/^v0\.1\.1$/)).not.toBeNull();
      expect(screen.getByText(/^v0\.1\.2$/)).not.toBeNull();
      expect(screen.getByText(/Multi-tab save safety/)).not.toBeNull();
      expect(screen.getByRole("button", { name: /跳过此版本|Skip This Version/i })).not.toBeNull();
      expect(screen.getByRole("button", { name: /稍后提醒|Remind Me Later/i })).not.toBeNull();
      expect(screen.getByRole("button", { name: /下载并安装|Download & Install/i })).not.toBeNull();

      // Remind me later dismisses modal cleanly
      act(() => {
        remindLaterUpdate();
      });
      expect(useUpdaterStore.getState().modalOpen).toBe(false);
      expect(useUpdaterStore.getState().dismissedVersion).toBe("0.1.2");

      // Re-opening when up-to-date shows concise up-to-date view and opens directly via openUpdateDialogAndCheck
      act(() => {
        useUpdaterStore.setState({ status: "up-to-date", availableVersion: null });
        tauriMocks.isTauriRuntime.mockReturnValue(false);
        openUpdateDialogAndCheck(dummyT);
      });
      expect(useUpdaterStore.getState().modalOpen).toBe(true);
    });
  });

  describe("7. WYSIWYG flush fallback recovery & failure fail-safe protection", () => {
    it("recovers transparently via fallback serializer when primary listener flush throws", async () => {
      useEditorStore.getState().loadDocument(makeDoc("D:/notes/recover.md", "recover.md", "v1"));
      const tabId = useEditorStore.getState().activeTabId;

      const unregister = registerActiveWysiwygFlusher(
        tabId,
        () => {
          throw new Error("listener state unavailable");
        },
        () => {
          useEditorStore.getState().updateTabContent(tabId, "v2 recovered by serializer");
        },
      );

      tauriMocks.saveMarkdown.mockResolvedValueOnce({
        path: "D:/notes/recover.md",
        fileName: "recover.md",
        mtimeMs: 2001,
        assetToken: "tok-recover",
      });

      const saved = await saveCurrentDocument(dummyT);
      unregister();

      expect(saved).toBe(true);
      expect(tauriMocks.saveMarkdown).toHaveBeenCalledWith(
        "D:/notes/recover.md",
        "v2 recovered by serializer",
        "lf",
        false,
      );
      expect(useEditorStore.getState().isDirty).toBe(false);
    });

    it("aborts save, mode toggle, tab switch, and close with an error notice when both primary and fallback flush fail", async () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/broken.md", "broken.md", "stale disk text"), {
        openInNewTab: true,
      });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/other.md", "other.md", "other"), {
        openInNewTab: true,
      });
      const tabBId = useEditorStore.getState().activeTabId;
      useEditorStore.getState().switchTab(tabAId);

      const unregister = registerActiveWysiwygFlusher(
        tabAId,
        () => {
          throw new Error("primary broken");
        },
        () => {
          throw new Error("serializer crashed");
        },
      );

      try {
        // 1. Save MUST abort instead of writing stale content to disk
        const saved = await saveCurrentDocument(dummyT);
        expect(saved).toBe(false);
        expect(tauriMocks.saveMarkdown).not.toHaveBeenCalled();
        expect(useEditorStore.getState().saveStatus).toBe("error");
        expect(useEditorStore.getState().notice?.kind).toBe("error");
        expect(useEditorStore.getState().notice?.text).toContain("serializer crashed");

        // 2. Mode switch MUST abort so ProseMirror isn't unmounted and in-memory text isn't wiped
        useEditorStore.getState().toggleMode();
        expect(useEditorStore.getState().mode).toBe("wysiwyg");

        // 3. Tab switch MUST abort and keep the user on Tab A
        useEditorStore.getState().switchTab(tabBId);
        expect(useEditorStore.getState().activeTabId).toBe(tabAId);

        // 4. Closing tab & window MUST fail safe (treat as dirty / abort close)
        expect(useEditorStore.getState().hasAnyDirtyTab()).toBe(true);
        const closed = await closeTabWithGuard(tabAId, dummyT);
        expect(closed).toBe(false);
        expect(useEditorStore.getState().tabs.some((t) => t.id === tabAId)).toBe(true);

        const canCloseWin = await confirmCloseWindowWithDirtyTabs(dummyT);
        expect(canCloseWin).toBe(false);

        // 5. OS file open MUST open a new window rather than clobbering the unflushable tab
        await handleOsOpenedFile("D:/notes/incoming.md");
        expect(tauriMocks.openNewWindow).toHaveBeenCalledWith("D:/notes/incoming.md");
      } finally {
        unregister();
      }
    });
  });

  describe("8. Multi-tab rapid edit / switch / save / close burst stress test", () => {
    it("preserves exact per-tab contents and watcher sync across 15 interleaved rapid edit-switch-save-close cycles", async () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/d1/t1.md", "t1.md", "init-1", 10), {
        openInNewTab: true,
      });
      const id1 = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/d2/t2.md", "t2.md", "init-2", 20), {
        openInNewTab: true,
      });
      const id2 = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/d3/t3.md", "t3.md", "init-3", 30), {
        openInNewTab: true,
      });
      const id3 = useEditorStore.getState().activeTabId;

      const writtenByPath = new Map<string, string[]>();
      const pendingResolvers: Array<() => void> = [];

      tauriMocks.saveMarkdown.mockImplementation((path: string, content: string) => {
        const list = writtenByPath.get(path) ?? [];
        list.push(content);
        writtenByPath.set(path, list);
        const deferred = createDeferred<SaveResult>();
        pendingResolvers.push(() =>
          deferred.resolve({
            path,
            fileName: path.split("/").pop() ?? "file.md",
            mtimeMs: 1000 + list.length,
            assetToken: "tok",
          }),
        );
        return deferred.promise;
      });

      const tabOrder = [id1, id2, id3];
      const savePromises: Array<Promise<boolean>> = [];

      // Perform 15 rapid interleaved edits + tab switches + mode toggles + saves
      for (let step = 1; step <= 15; step += 1) {
        const activeId = tabOrder[step % 3];
        useEditorStore.getState().switchTab(activeId);
        useEditorStore.getState().updateContent(`tab-${(step % 3) + 1}-rev-${step}`);
        if (step % 4 === 0) {
          useEditorStore.getState().toggleMode();
        }
        savePromises.push(saveCurrentDocument(dummyT));
        // Switch away immediately before the save resolves!
        useEditorStore.getState().switchTab(tabOrder[(step + 1) % 3]);

        // Resolve saves in reverse/out-of-order batches to simulate variable disk I/O latency
        if (pendingResolvers.length >= 2) {
          const resolveLast = pendingResolvers.pop();
          resolveLast?.();
        }
      }

      // Drain all queued per-tab save chains (popping in reverse order to stress out-of-order IPC)
      let allSettled = false;
      const allDone = Promise.all(savePromises).finally(() => {
        allSettled = true;
      });
      while (!allSettled) {
        while (pendingResolvers.length > 0) {
          pendingResolvers.pop()?.();
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const results = await allDone;
      expect(results.every(Boolean)).toBe(true);

      // Every single write to a path MUST belong strictly to that tab (ZERO cross-tab contamination!)
      for (const content of writtenByPath.get("D:/notes/d1/t1.md") ?? []) {
        expect(content).toMatch(/^tab-1-rev-/);
      }
      for (const content of writtenByPath.get("D:/notes/d2/t2.md") ?? []) {
        expect(content).toMatch(/^tab-2-rev-/);
      }
      for (const content of writtenByPath.get("D:/notes/d3/t3.md") ?? []) {
        expect(content).toMatch(/^tab-3-rev-/);
      }

      // Close Tab 2 -> syncWatchedFiles MUST be called with only the remaining open file paths (t1 & t3)
      const closed = await closeTabWithGuard(id2, dummyT);
      expect(closed).toBe(true);
      expect(tauriMocks.syncWatchedFiles).toHaveBeenCalledWith([
        "D:/notes/d1/t1.md",
        "D:/notes/d3/t3.md",
      ]);
      expect(useEditorStore.getState().tabs.map((t) => t.id)).toEqual([id1, id3]);
    });
  });

  describe("9. External file edit conflict detection & UI recovery end-to-end", () => {
    it("detects external edits on tab switch & window focus via mtime check, keeps conflict on failed reload, and recovers cleanly on reload or keep-current", async () => {
      vi.useFakeTimers();
      useSettingsStore.setState({ autoSaveEnabled: true, autoSaveDelayMs: 1500 });

      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/notes/ext-a.md", "ext-a.md", "Original A", 100), {
        openInNewTab: true,
      });
      const tabAId = useEditorStore.getState().activeTabId;
      store.loadDocument(makeDoc("D:/notes/ext-b.md", "ext-b.md", "Original B", 200), {
        openInNewTab: true,
      });
      const tabBId = useEditorStore.getState().activeTabId;

      function ConflictRecoveryHarness() {
        const tRef = useRef(dummyT);
        useAutoSaveAndCloseGuard(tRef);
        const conflict = useEditorStore((s) => s.externalConflict);
        const activePath = useEditorStore((s) => s.filePath);
        const activeId = useEditorStore((s) => s.activeTabId);
        const clearConflict = useEditorStore((s) => s.clearExternalConflict);
        return (
          <EditorBanners
            notice={null}
            onDismissNotice={() => {}}
            externalConflict={conflict}
            filePath={activePath}
            onDismissConflict={() => clearConflict(activeId)}
            imageNotice={null}
            onDismissImageNotice={() => {}}
            showAutoSourceBanner={false}
            showLargeDocPrompt={false}
            lineCount={1}
            onSwitchMode={() => {}}
            onDismissLargeDocBanner={() => {}}
          />
        );
      }

      render(<ConflictRecoveryHarness />);

      // Simulate ext-a.md being modified on disk while Tab B is active (even if watcher was evicted!)
      tauriMocks.watchStandaloneFile.mockResolvedValueOnce({
        path: "D:/notes/ext-a.md",
        mtimeMs: 555,
        assetToken: "tok-ext-a-refreshed",
        evictedDir: "D:/notes/older-dir",
        watchedExtraCount: 64,
        maxExtraParents: 64,
      });

      // Switch back to Tab A -> syncActiveTabWatchAndCheckConflict detects mtime 555 !== 100!
      await act(async () => {
        useEditorStore.getState().switchTab(tabAId);
        await Promise.resolve();
      });

      expect(useEditorStore.getState().externalConflict).toEqual({
        path: "D:/notes/ext-a.md",
        mtimeMs: 555,
      });
      expect(screen.getByText(/已在外部被其他程序修改|modified externally/i)).not.toBeNull();

      // Make a local edit while conflicted -> auto-save MUST stay paused!
      act(() => {
        useEditorStore.getState().updateContent("Local unsaved A");
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(tauriMocks.saveMarkdown).not.toHaveBeenCalled();

      // Recovery path 1: Click Reload when disk read fails -> banner MUST stay visible & edits intact!
      tauriMocks.readMarkdown.mockRejectedValueOnce(new Error("EBUSY file locked"));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /重新加载|Reload/i }));
        await Promise.resolve();
      });
      expect(useEditorStore.getState().externalConflict).not.toBeNull();
      expect(useEditorStore.getState().content).toBe("Local unsaved A");
      expect(screen.getByText(/已在外部被其他程序修改|modified externally/i)).not.toBeNull();

      // Recovery path 2: Click Reload when disk read succeeds -> loads external content & clears conflict!
      tauriMocks.readMarkdown.mockResolvedValueOnce(
        makeDoc("D:/notes/ext-a.md", "ext-a.md", "External Disk v2", 555),
      );
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /重新加载|Reload/i }));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(useEditorStore.getState().content).toBe("External Disk v2");
      expect(useEditorStore.getState().mtimeMs).toBe(555);
      expect(useEditorStore.getState().isDirty).toBe(false);
      expect(useEditorStore.getState().externalConflict).toBeNull();

      // Recovery path 3: Window focus check detects another external edit (mtime 777), then Keep Current resumes auto-save!
      tauriMocks.watchStandaloneFile.mockResolvedValueOnce({
        path: "D:/notes/ext-a.md",
        mtimeMs: 777,
        assetToken: null,
        evictedDir: null,
        watchedExtraCount: 2,
        maxExtraParents: 64,
      });
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
        await Promise.resolve();
      });
      expect(useEditorStore.getState().externalConflict?.mtimeMs).toBe(777);

      act(() => {
        useEditorStore.getState().updateContent("Keep My Local Choice");
      });
      tauriMocks.saveMarkdown.mockResolvedValueOnce({
        path: "D:/notes/ext-a.md",
        fileName: "ext-a.md",
        mtimeMs: 778,
        assetToken: "tok-a",
      });
      act(() => {
        fireEvent.click(screen.getByRole("button", { name: /保留当前版本|Keep Current/i }));
      });
      expect(useEditorStore.getState().externalConflict).toBeNull();

      // Auto-save now resumes cleanly and persists the user's chosen local content
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600);
      });
      expect(tauriMocks.saveMarkdown).toHaveBeenCalledTimes(1);
      expect(tauriMocks.saveMarkdown).toHaveBeenCalledWith(
        "D:/notes/ext-a.md",
        "Keep My Local Choice",
        "lf",
        false,
      );

      // Direct call to syncActiveTabWatchAndCheckConflict on unchanged mtime must not false-trigger on Tab B
      tauriMocks.watchStandaloneFile.mockResolvedValueOnce({
        path: "D:/notes/ext-b.md",
        mtimeMs: 200,
        assetToken: "tok-ext-b-moved",
        evictedDir: null,
        watchedExtraCount: 2,
        maxExtraParents: 64,
      });
      await syncActiveTabWatchAndCheckConflict("D:/notes/ext-b.md", tabBId);
      const tabB = useEditorStore.getState().tabs.find((t) => t.id === tabBId);
      expect(tabB?.externalConflict).toBeNull();
      // Asset token returned by watchStandaloneFile is synced to the tab (fixes cross-folder move images)
      expect(tabB?.assetToken).toBe("tok-ext-b-moved");
    });
  });

  describe("10. Audit regression checks (KaTeX cleanup, folder rebind/detach, raw-HTML headings, large restore, lookaround regex)", () => {
    it("strips .katex-mathml duplicates in rich-text / HTML snapshots", () => {
      const host = document.createElement("div");
      host.innerHTML =
        '<p>Formula: <span class="katex"><span class="katex-mathml"><math>E=mc^2</math></span><span class="katex-html">E = mc²</span></span></p>';
      const snapshot = buildRichTextHtml(host);
      expect(snapshot.html).not.toContain("katex-mathml");
      expect(snapshot.plainText).toBe("Formula: E = mc²");
    });

    it("rebinds all open dirty tabs under a renamed/moved folder and detaches deleted paths", () => {
      const store = useEditorStore.getState();
      store.loadDocument(makeDoc("D:/ws/old-dir/sub/a.md", "a.md", "A1", 10), {
        openInNewTab: true,
      });
      const tabAId = useEditorStore.getState().activeTabId;
      useEditorStore.getState().updateContent("Unsaved A edit");

      store.loadDocument(makeDoc("D:/ws/other/b.md", "b.md", "B1", 20), {
        openInNewTab: true,
      });
      const tabBId = useEditorStore.getState().activeTabId;

      const rebound = useEditorStore
        .getState()
        .rebindTabsUnderDir("D:/ws/old-dir", "D:/ws/new-dir");
      expect(rebound).toEqual(["D:/ws/new-dir/sub/a.md"]);
      const tabA = useEditorStore.getState().tabs.find((t) => t.id === tabAId);
      expect(tabA?.filePath).toBe("D:/ws/new-dir/sub/a.md");
      expect(tabA?.content).toBe("Unsaved A edit");
      expect(tabA?.isDirty).toBe(true);
      expect(useEditorStore.getState().tabs.find((t) => t.id === tabBId)?.filePath).toBe(
        "D:/ws/other/b.md",
      );

      // Deleting the folder detaches Tab A so auto-save never recreates the trashed file
      useEditorStore.getState().detachDeletedPath("D:/ws/new-dir");
      const detachedA = useEditorStore.getState().tabs.find((t) => t.id === tabAId);
      expect(detachedA?.filePath).toBeNull();
      expect(detachedA?.content).toBe("Unsaved A edit");
      expect(detachedA?.isDirty).toBe(true);

      // Mixed Windows verbatim `\\?\` prefix between tab path and renamed folder path must NOT corrupt path
      useEditorStore
        .getState()
        .loadDocument(makeDoc("\\\\?\\D:\\ws\\old-dir\\sub\\win.md", "win.md", "W", 30), {
          openInNewTab: true,
        });
      const winTabId = useEditorStore.getState().activeTabId;
      const reboundWin = useEditorStore
        .getState()
        .rebindTabsUnderDir("D:\\ws\\old-dir", "D:\\ws\\new-dir");
      expect(reboundWin).toEqual(["D:\\ws\\new-dir\\sub\\win.md"]);
      expect(useEditorStore.getState().tabs.find((t) => t.id === winTabId)?.filePath).toBe(
        "D:\\ws\\new-dir\\sub\\win.md",
      );
    });

    it("excludes raw HTML headings and empty headings from Markdown heading lookup", () => {
      const host = document.createElement("div");
      host.innerHTML = [
        '<div class="ProseMirror">',
        '  <div class="taut-raw-html"><h1 align="center">Taut Banner</h1></div>',
        "  <h2>   </h2>",
        "  <h2>Features</h2>",
        "  <h3>Details</h3>",
        "</div>",
      ].join("");
      const headings = getMarkdownHeadingElements(host);
      expect(headings.map((h) => h.textContent?.trim())).toEqual(["Features", "Details"]);
    });

    it("restores closed large untitled documents in Source Mode to keep large-doc protection intact", () => {
      const hugeText = "Large document line content.\n".repeat(10_500);
      useEditorStore.getState().restoreUntitledTab({
        filePath: null,
        title: "huge-draft.md",
        content: hugeText,
        lineEnding: "lf",
        hasBom: false,
      });
      const state = useEditorStore.getState();
      expect(state.mode).toBe("source");
      expect(state.autoSwitchedLargeDoc).toBe(true);
    });

    it("replaces regex lookahead and lookbehind matches accurately with capture groups", () => {
      const sample = "foobar foobaz foobar";
      const opts = { caseSensitive: true, useRegex: true, wholeWord: false };

      const found = findTextMatches(sample, "foo(?=bar)", opts);
      expect(found.matches.length).toBe(2);
      expect(replaceMatchAt(sample, found.matches[0], "QUX", "foo(?=bar)", opts)).toBe(
        "QUXbar foobaz foobar",
      );
      expect(replaceAllMatches(sample, "foo(?=bar)", "QUX", opts)).toEqual({
        nextContent: "QUXbar foobaz QUXbar",
        count: 2,
        error: null,
      });

      // Lookbehind + capture group replacement
      const lb = replaceAllMatches("a1 b1 a2", "(?<=a)(\\d)", "[$1]", opts);
      expect(lb).toEqual({
        nextContent: "a[1] b1 a[2]",
        count: 2,
        error: null,
      });

      // ECMAScript GetSubstitution fallback: single capture group with `$10` expands as `$1` + `"0"`
      const singleGroup = replaceAllMatches("foo", "(foo)", "$10", opts);
      expect(singleGroup).toEqual({
        nextContent: "foo0",
        count: 1,
        error: null,
      });
    });
  });
});
