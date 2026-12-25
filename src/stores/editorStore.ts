import { create } from "zustand";
import type { Locale } from "@/i18n";
import type { Platform } from "@/services/asset-url";
import type { DocumentPayload, LineEnding, SaveResult } from "@/services/tauri-api";
import {
  countLines,
  countWords,
  detectInitialWelcomeLocale,
  getWelcomeMarkdown,
  isLargeDocument,
  LARGE_DOCUMENT_BYTE_THRESHOLD,
  LARGE_DOCUMENT_LINE_THRESHOLD,
} from "@/utils/document-metrics";
import {
  canReuseUntitledTab,
  createBlankTab,
  createInitialTab,
  createTabFromPayload,
  findTabIndexByPath,
  nextTabId,
  projectTabToActiveFields,
  pushClosedTabRecord,
  reorderTabList,
  updateActiveTabInList,
  type ClosedTabRecord,
  type DocumentTab,
  type EditorMode,
  type SaveStatus,
} from "./tab-helpers";
import { flushActiveWysiwygEditor } from "./wysiwyg-sync";

export {
  countLines,
  countWords,
  getWelcomeMarkdown,
  isLargeDocument,
  LARGE_DOCUMENT_BYTE_THRESHOLD,
  LARGE_DOCUMENT_LINE_THRESHOLD,
  type ClosedTabRecord,
  type DocumentTab,
  type EditorMode,
  type SaveStatus,
};

export interface EditorNotice {
  kind: "info" | "success" | "error";
  text: string;
}

export interface LoadDocumentOptions {
  openInNewTab?: boolean;
  forceReload?: boolean;
}

const LARGE_TEXT_THROTTLE_BYTES = 50_000;
let metricsTimer: ReturnType<typeof setTimeout> | null = null;

function clearPendingMetricsTimer(): void {
  if (metricsTimer !== null) {
    clearTimeout(metricsTimer);
    metricsTimer = null;
  }
}

const INITIAL_WELCOME_MARKDOWN = getWelcomeMarkdown(detectInitialWelcomeLocale());
const INITIAL_TAB = createInitialTab(INITIAL_WELCOME_MARKDOWN);

interface EditorStoreState {
  platform: Platform;
  tabs: DocumentTab[];
  activeTabId: string;
  activeScrollRatio: number;
  closedTabs: ClosedTabRecord[];
  filePath: string | null;
  title: string | null;
  documentVersion: number;
  baselineContent: string;
  baselineLineEnding: LineEnding;
  content: string;
  isDirty: boolean;
  isInitialWelcome: boolean;
  lineEnding: LineEnding;
  hasBom: boolean;
  mtimeMs: number | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  notice: EditorNotice | null;
  assetToken: string | null;
  mode: EditorMode;
  autoSwitchedLargeDoc: boolean;
  focusMode: boolean;
  typewriterMode: boolean;
  wordCount: number;
  lineCount: number;
  setPlatform: (platform: Platform) => void;
  setAssetToken: (token: string | null) => void;
  setActiveScrollRatio: (ratio: number) => void;
  updateContent: (markdown: string) => void;
  replaceContentWithReload: (markdown: string) => void;
  setLineEnding: (ending: LineEnding) => void;
  loadDocument: (payload: DocumentPayload, options?: LoadDocumentOptions) => void;
  newDocument: () => void;
  openNewTab: () => void;
  switchTab: (tabId: string) => void;
  cycleTab: (delta: -1 | 1) => void;
  closeTab: (tabId: string) => void;
  reorderTabs: (fromId: string, toId: string) => void;
  popClosedTab: () => ClosedTabRecord | null;
  restoreUntitledTab: (record: ClosedTabRecord) => void;
  openImportedDocument: (markdown: string, title: string) => void;
  findTabByPath: (path: string) => DocumentTab | undefined;
  hasAnyDirtyTab: () => boolean;
  syncWelcomeLocale: (locale: Locale) => void;
  setSaveStatus: (status: SaveStatus, error?: string | null) => void;
  showNotice: (notice: EditorNotice | null) => void;
  markSaved: (result: SaveResult, savedContent: string, savedLineEnding: LineEnding) => void;
  setMode: (mode: EditorMode) => void;
  toggleMode: () => void;
  toggleFocusMode: () => void;
  toggleTypewriterMode: () => void;
}

export const useEditorStore = create<EditorStoreState>((set, get) => ({
  platform: "web",
  tabs: [INITIAL_TAB],
  activeTabId: INITIAL_TAB.id,
  activeScrollRatio: 0,
  closedTabs: [],
  filePath: INITIAL_TAB.filePath,
  title: INITIAL_TAB.title,
  documentVersion: 0,
  baselineContent: INITIAL_TAB.baselineContent,
  baselineLineEnding: INITIAL_TAB.baselineLineEnding,
  content: INITIAL_TAB.content,
  isDirty: false,
  isInitialWelcome: true,
  lineEnding: INITIAL_TAB.lineEnding,
  hasBom: false,
  mtimeMs: null,
  saveStatus: "idle",
  saveError: null,
  notice: null,
  assetToken: null,
  mode: "wysiwyg",
  autoSwitchedLargeDoc: false,
  focusMode: false,
  typewriterMode: false,
  wordCount: countWords(INITIAL_WELCOME_MARKDOWN),
  lineCount: countLines(INITIAL_WELCOME_MARKDOWN),

  setPlatform: (platform) =>
    set((state) => {
      if (!state.filePath && !state.isDirty) {
        const osEnding: LineEnding = platform === "windows" ? "crlf" : "lf";
        return {
          platform,
          lineEnding: osEnding,
          baselineLineEnding: osEnding,
          tabs: updateActiveTabInList(state.tabs, state.activeTabId, {
            lineEnding: osEnding,
            baselineLineEnding: osEnding,
          }),
        };
      }
      return { platform };
    }),

  setAssetToken: (assetToken) =>
    set((state) => ({
      assetToken,
      tabs: updateActiveTabInList(state.tabs, state.activeTabId, { assetToken }),
    })),

  setActiveScrollRatio: (ratio) =>
    set((state) => ({
      activeScrollRatio: ratio,
      tabs: updateActiveTabInList(state.tabs, state.activeTabId, { scrollRatio: ratio }),
    })),

  updateContent: (markdown) =>
    set((state) => {
      if (markdown === state.content) {
        return state;
      }
      const nextDirty =
        markdown !== state.baselineContent || state.lineEnding !== state.baselineLineEnding;
      const nextTabs = updateActiveTabInList(state.tabs, state.activeTabId, {
        content: markdown,
        isDirty: nextDirty,
        isInitialWelcome: false,
      });

      clearPendingMetricsTimer();

      // Throttle word/line scans for very large documents (>50KB) to keep keystroke latency flat.
      if (markdown.length > LARGE_TEXT_THROTTLE_BYTES) {
        metricsTimer = setTimeout(() => {
          metricsTimer = null;
          set((curr) => ({
            wordCount: countWords(curr.content),
            lineCount: countLines(curr.content),
          }));
        }, 160);
        return {
          tabs: nextTabs,
          content: markdown,
          isDirty: nextDirty,
          isInitialWelcome: false,
          saveStatus: nextDirty ? "idle" : state.saveStatus,
          saveError: null,
        };
      }

      return {
        tabs: nextTabs,
        content: markdown,
        isDirty: nextDirty,
        isInitialWelcome: false,
        saveStatus: nextDirty ? "idle" : state.saveStatus,
        saveError: null,
        wordCount: countWords(markdown),
        lineCount: countLines(markdown),
      };
    }),

  replaceContentWithReload: (markdown) =>
    set((state) => {
      if (markdown === state.content) {
        return state;
      }
      clearPendingMetricsTimer();
      const nextDirty =
        markdown !== state.baselineContent || state.lineEnding !== state.baselineLineEnding;
      return {
        tabs: updateActiveTabInList(state.tabs, state.activeTabId, {
          content: markdown,
          isDirty: nextDirty,
          isInitialWelcome: false,
        }),
        content: markdown,
        documentVersion: state.documentVersion + 1,
        isDirty: nextDirty,
        isInitialWelcome: false,
        saveStatus: nextDirty ? "idle" : state.saveStatus,
        saveError: null,
        wordCount: countWords(markdown),
        lineCount: countLines(markdown),
      };
    }),

  setLineEnding: (lineEnding) =>
    set((state) => {
      const nextDirty =
        state.content !== state.baselineContent || lineEnding !== state.baselineLineEnding;
      return {
        tabs: updateActiveTabInList(state.tabs, state.activeTabId, {
          lineEnding,
          isDirty: nextDirty,
          isInitialWelcome: false,
        }),
        lineEnding,
        isDirty: nextDirty,
        isInitialWelcome: false,
        saveStatus: "idle",
      };
    }),

  loadDocument: (payload, options) => {
    flushActiveWysiwygEditor();
    set((state) => {
      clearPendingMetricsTimer();
      const existingIdx = findTabIndexByPath(state.tabs, payload.path);

      // 1. If already open in a tab: either activate it or force-reload it in place.
      if (existingIdx !== -1) {
        const existingTab = state.tabs[existingIdx];
        if (!options?.forceReload && existingTab.id !== state.activeTabId) {
          return {
            ...projectTabToActiveFields(existingTab),
            documentVersion: state.documentVersion + 1,
          };
        }
        const reloaded = createTabFromPayload(payload, existingTab.mode, existingTab.id);
        const nextTabs = state.tabs.map((t, idx) => (idx === existingIdx ? reloaded : t));
        return {
          tabs: nextTabs,
          ...projectTabToActiveFields(reloaded),
          documentVersion: state.documentVersion + 1,
        };
      }

      // 2. Reuse active tab if untouched welcome/empty buffer or openInNewTab is false.
      const activeIdx = Math.max(
        0,
        state.tabs.findIndex((t) => t.id === state.activeTabId),
      );
      const activeTab = state.tabs[activeIdx];
      if (canReuseUntitledTab(activeTab) || !options?.openInNewTab) {
        const replaced = createTabFromPayload(payload, state.mode, activeTab?.id);
        const nextTabs =
          state.tabs.length > 0
            ? state.tabs.map((t, idx) => (idx === activeIdx ? replaced : t))
            : [replaced];
        return {
          tabs: nextTabs,
          ...projectTabToActiveFields(replaced),
          documentVersion: state.documentVersion + 1,
        };
      }

      // 3. Open in a brand-new tab right after the active tab.
      const freshTab = createTabFromPayload(payload, "wysiwyg");
      const nextTabs = [...state.tabs];
      nextTabs.splice(activeIdx + 1, 0, freshTab);
      return {
        tabs: nextTabs,
        ...projectTabToActiveFields(freshTab),
        documentVersion: state.documentVersion + 1,
      };
    });
  },

  newDocument: () => {
    flushActiveWysiwygEditor();
    set((state) => {
      clearPendingMetricsTimer();
      const osEnding: LineEnding = state.platform === "windows" ? "crlf" : "lf";
      const blank = createBlankTab(osEnding);
      return {
        tabs: [blank],
        ...projectTabToActiveFields(blank),
        documentVersion: state.documentVersion + 1,
      };
    });
  },

  openNewTab: () => {
    flushActiveWysiwygEditor();
    set((state) => {
      clearPendingMetricsTimer();
      const osEnding: LineEnding = state.platform === "windows" ? "crlf" : "lf";
      const blank = createBlankTab(osEnding);
      const activeIdx = Math.max(
        0,
        state.tabs.findIndex((t) => t.id === state.activeTabId),
      );
      const nextTabs = [...state.tabs];
      nextTabs.splice(activeIdx + 1, 0, blank);
      return {
        tabs: nextTabs,
        ...projectTabToActiveFields(blank),
        documentVersion: state.documentVersion + 1,
      };
    });
  },

  switchTab: (tabId) => {
    flushActiveWysiwygEditor();
    set((state) => {
      if (tabId === state.activeTabId) return state;
      const target = state.tabs.find((t) => t.id === tabId);
      if (!target) return state;
      clearPendingMetricsTimer();
      return {
        ...projectTabToActiveFields(target),
        documentVersion: state.documentVersion + 1,
      };
    });
  },

  cycleTab: (delta) => {
    flushActiveWysiwygEditor();
    set((state) => {
      if (state.tabs.length <= 1) return state;
      const activeIdx = state.tabs.findIndex((t) => t.id === state.activeTabId);
      if (activeIdx === -1) return state;
      const nextIdx = (activeIdx + delta + state.tabs.length) % state.tabs.length;
      const target = state.tabs[nextIdx];
      if (!target || target.id === state.activeTabId) return state;
      clearPendingMetricsTimer();
      return {
        ...projectTabToActiveFields(target),
        documentVersion: state.documentVersion + 1,
      };
    });
  },

  closeTab: (tabId) => {
    flushActiveWysiwygEditor();
    set((state) => {
      const idx = state.tabs.findIndex((t) => t.id === tabId);
      if (idx === -1) return state;
      clearPendingMetricsTimer();

      const nextClosedTabs = pushClosedTabRecord(state.closedTabs, state.tabs[idx]);
      const remaining = state.tabs.filter((t) => t.id !== tabId);
      if (remaining.length === 0) {
        const osEnding: LineEnding = state.platform === "windows" ? "crlf" : "lf";
        const blank = createBlankTab(osEnding);
        return {
          tabs: [blank],
          closedTabs: nextClosedTabs,
          ...projectTabToActiveFields(blank),
          documentVersion: state.documentVersion + 1,
        };
      }

      if (tabId !== state.activeTabId) {
        return { tabs: remaining, closedTabs: nextClosedTabs };
      }

      const nextActive = remaining[Math.min(idx, remaining.length - 1)];
      return {
        tabs: remaining,
        closedTabs: nextClosedTabs,
        ...projectTabToActiveFields(nextActive),
        documentVersion: state.documentVersion + 1,
      };
    });
  },

  reorderTabs: (fromId, toId) =>
    set((state) => ({ tabs: reorderTabList(state.tabs, fromId, toId) })),

  popClosedTab: () => {
    const current = get().closedTabs;
    if (current.length === 0) return null;
    const [top, ...rest] = current;
    set({ closedTabs: rest });
    return top;
  },

  restoreUntitledTab: (record) =>
    set((state) => {
      clearPendingMetricsTimer();
      const restored: DocumentTab = {
        id: nextTabId(),
        filePath: null,
        title: record.title,
        baselineContent: "",
        baselineLineEnding: record.lineEnding,
        content: record.content,
        isDirty: record.content.length > 0,
        isInitialWelcome: false,
        lineEnding: record.lineEnding,
        hasBom: record.hasBom,
        mtimeMs: null,
        assetToken: null,
        mode: "wysiwyg",
        autoSwitchedLargeDoc: false,
        scrollRatio: 0,
      };
      return {
        tabs: [...state.tabs, restored],
        ...projectTabToActiveFields(restored),
        documentVersion: state.documentVersion + 1,
      };
    }),

  openImportedDocument: (markdown, title) =>
    set((state) => {
      clearPendingMetricsTimer();
      const osEnding: LineEnding = state.platform === "windows" ? "crlf" : "lf";
      const lines = countLines(markdown);
      const large = isLargeDocument(markdown, lines);

      const activeIdx = Math.max(
        0,
        state.tabs.findIndex((t) => t.id === state.activeTabId),
      );
      const activeTab = state.tabs[activeIdx];
      const reuseActive = canReuseUntitledTab(activeTab);

      const importedTab: DocumentTab = {
        id: reuseActive ? activeTab.id : nextTabId(),
        filePath: null,
        title,
        baselineContent: "",
        baselineLineEnding: osEnding,
        content: markdown,
        isDirty: markdown.length > 0,
        isInitialWelcome: false,
        lineEnding: osEnding,
        hasBom: false,
        mtimeMs: null,
        assetToken: null,
        mode: large ? "source" : "wysiwyg",
        autoSwitchedLargeDoc: large,
        scrollRatio: 0,
      };

      const nextTabs = reuseActive
        ? state.tabs.map((t, idx) => (idx === activeIdx ? importedTab : t))
        : [...state.tabs.slice(0, activeIdx + 1), importedTab, ...state.tabs.slice(activeIdx + 1)];

      return {
        tabs: nextTabs,
        ...projectTabToActiveFields(importedTab),
        documentVersion: state.documentVersion + 1,
      };
    }),

  findTabByPath: (path) => {
    const idx = findTabIndexByPath(get().tabs, path);
    return idx === -1 ? undefined : get().tabs[idx];
  },

  hasAnyDirtyTab: () => {
    flushActiveWysiwygEditor();
    return get().tabs.some((t) => t.isDirty);
  },

  syncWelcomeLocale: (locale) =>
    set((state) => {
      if (!state.isInitialWelcome || state.isDirty || state.filePath !== null) {
        return state;
      }
      const nextWelcome = getWelcomeMarkdown(locale);
      if (state.content === nextWelcome && state.baselineContent === nextWelcome) {
        return state;
      }
      clearPendingMetricsTimer();
      return {
        tabs: updateActiveTabInList(state.tabs, state.activeTabId, {
          baselineContent: nextWelcome,
          content: nextWelcome,
          isDirty: false,
          isInitialWelcome: true,
        }),
        documentVersion: state.documentVersion + 1,
        baselineContent: nextWelcome,
        content: nextWelcome,
        isDirty: false,
        isInitialWelcome: true,
        wordCount: countWords(nextWelcome),
        lineCount: countLines(nextWelcome),
      };
    }),

  setSaveStatus: (saveStatus, saveError = null) => set({ saveStatus, saveError }),
  showNotice: (notice) => set({ notice }),

  markSaved: (result, savedContent, savedLineEnding) =>
    set((state) => {
      const stillDirty = state.content !== savedContent || state.lineEnding !== savedLineEnding;
      return {
        tabs: updateActiveTabInList(state.tabs, state.activeTabId, {
          filePath: result.path,
          title: result.fileName,
          mtimeMs: result.mtimeMs,
          assetToken: result.assetToken,
          baselineContent: savedContent,
          baselineLineEnding: savedLineEnding,
          isDirty: stillDirty,
          isInitialWelcome: false,
        }),
        filePath: result.path,
        title: result.fileName,
        mtimeMs: result.mtimeMs,
        assetToken: result.assetToken,
        baselineContent: savedContent,
        baselineLineEnding: savedLineEnding,
        isDirty: stillDirty,
        isInitialWelcome: false,
        saveStatus: stillDirty ? "idle" : "saved",
        saveError: null,
      };
    }),

  setMode: (mode) => {
    flushActiveWysiwygEditor();
    set((state) => {
      const nextAutoSwitched = mode === "wysiwyg" ? false : state.autoSwitchedLargeDoc;
      return {
        tabs: updateActiveTabInList(state.tabs, state.activeTabId, {
          mode,
          autoSwitchedLargeDoc: nextAutoSwitched,
        }),
        mode,
        autoSwitchedLargeDoc: nextAutoSwitched,
      };
    });
  },

  toggleMode: () => {
    flushActiveWysiwygEditor();
    set((state) => {
      const next: EditorMode = state.mode === "wysiwyg" ? "source" : "wysiwyg";
      const nextAutoSwitched = next === "wysiwyg" ? false : state.autoSwitchedLargeDoc;
      return {
        tabs: updateActiveTabInList(state.tabs, state.activeTabId, {
          mode: next,
          autoSwitchedLargeDoc: nextAutoSwitched,
        }),
        mode: next,
        autoSwitchedLargeDoc: nextAutoSwitched,
      };
    });
  },

  toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),
  toggleTypewriterMode: () => set((state) => ({ typewriterMode: !state.typewriterMode })),
}));
