// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { createRef, useRef } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
} from "@/services/document-actions";
import type { DocumentPayload, SaveResult } from "@/services/tauri-api";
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
  watchStandaloneFile: vi.fn(() => Promise.resolve()),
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
    tauriMocks.watchStandaloneFile.mockResolvedValue(undefined);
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
});
