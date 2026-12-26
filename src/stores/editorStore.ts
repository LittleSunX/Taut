import { create } from "zustand";
import { translate, type Locale } from "@/i18n";
import type { Platform } from "@/services/asset-url";
import type { DocumentPayload, LineEnding, SaveResult } from "@/services/tauri-api";
import { useSettingsStore } from "@/stores/settingsStore";
import {
  countLines,
  countWords,
  detectInitialWelcomeLocale,
  getWelcomeMarkdown,
  isLargeDocument,
  LARGE_DOCUMENT_BYTE_THRESHOLD,
  LARGE_DOCUMENT_LINE_THRESHOLD,
} from "@/utils/document-metrics";
import { normalizePathForCompare } from "@/utils/file-tree";
import {
  canReuseUntitledTab,
  createBlankTab,
  createInitialTab,
  createTabFromPayload,
  findTabIndexByPath,
  MAX_CLOSED_TABS,
  nextTabId,
  projectTabToActiveFields,
  pushClosedTabRecord,
  reorderTabList,
  updateActiveTabInList,
  type ClosedTabRecord,
  type DocumentTab,
  type EditorMode,
  type ExternalConflict,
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
  type ExternalConflict,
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

function getSyncFlushErrorMessage(detail?: string): string {
  const base = translate(useSettingsStore.getState().locale, "editor.syncFlushFailed");
  return detail ? `${base} (${detail})` : base;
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
  externalConflict: ExternalConflict | null;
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
  setAssetToken: (token: string | null, targetTabId?: string) => void;
  setActiveScrollRatio: (ratio: number) => void;
  updateTabContent: (tabId: string, markdown: string) => void;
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
  pushClosedTabBack: (record: ClosedTabRecord) => void;
  restoreUntitledTab: (record: ClosedTabRecord) => void;
  openImportedDocument: (markdown: string, title: string) => void;
  findTabByPath: (path: string) => DocumentTab | undefined;
  hasAnyDirtyTab: () => boolean;
  markExternalConflictForPath: (path: string, mtimeMs: number) => void;
  clearExternalConflict: (tabId?: string) => void;
  rebindTabPath: (oldPath: string, newPath: string, newTitle: string) => void;
  rebindTabsUnderDir: (oldDirPath: string, newDirPath: string) => string[];
  detachDeletedPath: (deletedPath: string) => void;
  syncWelcomeLocale: (locale: Locale) => void;
  setSaveStatus: (status: SaveStatus, error?: string | null) => void;
  setTabSaveStatus: (tabId: string, status: SaveStatus, error?: string | null) => void;
  showNotice: (notice: EditorNotice | null) => void;
  markSaved: (
    result: SaveResult,
    savedContent: string,
    savedLineEnding: LineEnding,
    targetTabId?: string,
  ) => void;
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
  externalConflict: null,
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

  setAssetToken: (assetToken, targetTabId) =>
    set((state) => {
      const tabId = targetTabId ?? state.activeTabId;
      if (!state.tabs.some((t) => t.id === tabId)) {
        return state;
      }
      const nextTabs = updateActiveTabInList(state.tabs, tabId, { assetToken });
      return {
        tabs: nextTabs,
        ...(tabId === state.activeTabId ? { assetToken } : {}),
      };
    }),

  setActiveScrollRatio: (ratio) =>
    set((state) => ({
      activeScrollRatio: ratio,
      tabs: updateActiveTabInList(state.tabs, state.activeTabId, { scrollRatio: ratio }),
    })),

  updateTabContent: (tabId, markdown) =>
    set((state) => {
      const targetTab = state.tabs.find((t) => t.id === tabId);
      if (!targetTab || markdown === targetTab.content) {
        return state;
      }

      const nextDirty =
        markdown !== targetTab.baselineContent ||
        targetTab.lineEnding !== targetTab.baselineLineEnding;
      const nextTabs = updateActiveTabInList(state.tabs, tabId, {
        content: markdown,
        isDirty: nextDirty,
        isInitialWelcome: false,
      });

      // Late or teardown updates from a non-active tab update ONLY that background tab,
      // never overwriting the newly active tab's projected buffer or metrics.
      if (tabId !== state.activeTabId) {
        return { tabs: nextTabs };
      }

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

  updateContent: (markdown) => {
    get().updateTabContent(get().activeTabId, markdown);
  },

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
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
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
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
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
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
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
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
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
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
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
    if (tabId === get().activeTabId) {
      const flush = flushActiveWysiwygEditor(tabId);
      if (!flush.ok) {
        set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
        return;
      }
    }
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

  pushClosedTabBack: (record) =>
    set((state) => ({
      closedTabs: [record, ...state.closedTabs].slice(0, MAX_CLOSED_TABS),
    })),

  restoreUntitledTab: (record) => {
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
    set((state) => {
      clearPendingMetricsTimer();
      const lines = countLines(record.content);
      const large = isLargeDocument(record.content, lines);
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
        mode: large ? "source" : "wysiwyg",
        autoSwitchedLargeDoc: large,
        scrollRatio: 0,
        externalConflict: null,
      };
      return {
        tabs: [...state.tabs, restored],
        ...projectTabToActiveFields(restored),
        documentVersion: state.documentVersion + 1,
      };
    });
  },

  openImportedDocument: (markdown, title) => {
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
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
        externalConflict: null,
      };

      const nextTabs = reuseActive
        ? state.tabs.map((t, idx) => (idx === activeIdx ? importedTab : t))
        : [...state.tabs.slice(0, activeIdx + 1), importedTab, ...state.tabs.slice(activeIdx + 1)];

      return {
        tabs: nextTabs,
        ...projectTabToActiveFields(importedTab),
        documentVersion: state.documentVersion + 1,
      };
    });
  },

  findTabByPath: (path) => {
    const idx = findTabIndexByPath(get().tabs, path);
    return idx === -1 ? undefined : get().tabs[idx];
  },

  hasAnyDirtyTab: () => {
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      // Fail safe: if pending WYSIWYG edits could not be synchronized, treat the window as dirty
      // so window close or updater restart prompts rather than silently discarding edits.
      return true;
    }
    return get().tabs.some((t) => t.isDirty);
  },

  markExternalConflictForPath: (path, mtimeMs) =>
    set((state) => {
      const targetKey = normalizePathForCompare(path);
      let changed = false;
      let activeConflict = state.externalConflict;

      const nextTabs = state.tabs.map((tab) => {
        if (!tab.filePath || normalizePathForCompare(tab.filePath) !== targetKey) {
          return tab;
        }
        if (tab.mtimeMs !== null && tab.mtimeMs === mtimeMs) {
          return tab;
        }
        changed = true;
        const conflict: ExternalConflict = { path, mtimeMs };
        if (tab.id === state.activeTabId) {
          activeConflict = conflict;
        }
        return { ...tab, externalConflict: conflict };
      });

      if (!changed) {
        return state;
      }
      return {
        tabs: nextTabs,
        externalConflict: activeConflict,
      };
    }),

  clearExternalConflict: (tabId) =>
    set((state) => {
      const targetId = tabId ?? state.activeTabId;
      const target = state.tabs.find((t) => t.id === targetId);
      if (!target || !target.externalConflict) {
        return state;
      }
      const nextTabs = updateActiveTabInList(state.tabs, targetId, { externalConflict: null });
      return {
        tabs: nextTabs,
        ...(targetId === state.activeTabId ? { externalConflict: null } : {}),
      };
    }),

  rebindTabPath: (oldPath, newPath, newTitle) =>
    set((state) => {
      const oldKey = normalizePathForCompare(oldPath);
      let matched = false;
      let activeUpdated = false;
      const nextTabs = state.tabs.map((tab) => {
        if (!tab.filePath || normalizePathForCompare(tab.filePath) !== oldKey) {
          return tab;
        }
        matched = true;
        if (tab.id === state.activeTabId) {
          activeUpdated = true;
        }
        return {
          ...tab,
          filePath: newPath,
          title: newTitle,
          externalConflict: null,
        };
      });
      if (!matched) {
        return state;
      }
      return {
        tabs: nextTabs,
        ...(activeUpdated
          ? {
              filePath: newPath,
              title: newTitle,
              externalConflict: null,
            }
          : {}),
      };
    }),

  rebindTabsUnderDir: (oldDirPath, newDirPath) => {
    const stripVerbatimPrefix = (p: string) => p.replace(/^(?:\\\\\?\\|\/\/\?\/)/, "");
    const oldDirStripped = stripVerbatimPrefix(oldDirPath).replace(/[\\/]+$/, "");
    const oldPrefix = `${normalizePathForCompare(oldDirStripped)}/`;
    const newDirClean = newDirPath.replace(/[\\/]+$/, "");
    const sep = newDirPath.includes("\\") ? "\\" : "/";
    const reboundPaths: string[] = [];

    set((state) => {
      let matched = false;
      let activeNextPath: string | null = null;
      const nextTabs = state.tabs.map((tab) => {
        if (!tab.filePath) return tab;
        const normalizedTab = normalizePathForCompare(tab.filePath);
        if (!normalizedTab.startsWith(oldPrefix)) {
          return tab;
        }
        matched = true;
        // Strip any optional Windows `\\?\` prefix from BOTH paths before slicing the relative suffix.
        const tabStripped = stripVerbatimPrefix(tab.filePath);
        const relSuffix = tabStripped.slice(oldDirStripped.length).replace(/^[\\/]+/, "");
        const nextPath = `${newDirClean}${sep}${relSuffix.replace(/[\\/]+/g, sep)}`;
        reboundPaths.push(nextPath);
        if (tab.id === state.activeTabId) {
          activeNextPath = nextPath;
        }
        return {
          ...tab,
          filePath: nextPath,
          externalConflict: null,
        };
      });

      if (!matched) {
        return state;
      }
      return {
        tabs: nextTabs,
        ...(activeNextPath !== null
          ? {
              filePath: activeNextPath,
              externalConflict: null,
            }
          : {}),
      };
    });

    return reboundPaths;
  },

  detachDeletedPath: (deletedPath) =>
    set((state) => {
      const targetKey = normalizePathForCompare(deletedPath).replace(/\/+$/, "");
      const targetDirPrefix = `${targetKey}/`;
      let matched = false;
      let activeDetached: DocumentTab | null = null;

      const nextTabs = state.tabs.map((tab) => {
        if (!tab.filePath) return tab;
        const tabKey = normalizePathForCompare(tab.filePath);
        if (tabKey !== targetKey && !tabKey.startsWith(targetDirPrefix)) {
          return tab;
        }
        matched = true;
        const detached: DocumentTab = {
          ...tab,
          filePath: null,
          mtimeMs: null,
          externalConflict: null,
          baselineContent: "",
          isDirty: tab.content.length > 0,
        };
        if (tab.id === state.activeTabId) {
          activeDetached = detached;
        }
        return detached;
      });

      if (!matched) {
        return state;
      }
      return {
        tabs: nextTabs,
        ...(activeDetached
          ? {
              filePath: null,
              mtimeMs: null,
              externalConflict: null,
              baselineContent: "",
              isDirty: (activeDetached as DocumentTab).isDirty,
            }
          : {}),
      };
    }),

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

  setTabSaveStatus: (tabId, saveStatus, saveError = null) =>
    set((state) => {
      if (state.activeTabId !== tabId) {
        return state;
      }
      return { saveStatus, saveError };
    }),

  showNotice: (notice) => set({ notice }),

  markSaved: (result, savedContent, savedLineEnding, targetTabId) =>
    set((state) => {
      const tabId = targetTabId ?? state.activeTabId;
      const targetTab = state.tabs.find((t) => t.id === tabId);
      if (!targetTab) {
        // Tab was closed while its save IPC was in flight; never clobber another tab.
        return state;
      }

      const stillDirty =
        targetTab.content !== savedContent || targetTab.lineEnding !== savedLineEnding;
      const nextTabs = updateActiveTabInList(state.tabs, tabId, {
        filePath: result.path,
        title: result.fileName,
        mtimeMs: result.mtimeMs,
        assetToken: result.assetToken,
        baselineContent: savedContent,
        baselineLineEnding: savedLineEnding,
        isDirty: stillDirty,
        isInitialWelcome: false,
        externalConflict: null,
      });

      if (tabId !== state.activeTabId) {
        return { tabs: nextTabs };
      }

      return {
        tabs: nextTabs,
        filePath: result.path,
        title: result.fileName,
        mtimeMs: result.mtimeMs,
        assetToken: result.assetToken,
        baselineContent: savedContent,
        baselineLineEnding: savedLineEnding,
        isDirty: stillDirty,
        isInitialWelcome: false,
        externalConflict: null,
        saveStatus: stillDirty ? "idle" : "saved",
        saveError: null,
      };
    }),

  setMode: (mode) => {
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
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
    const flush = flushActiveWysiwygEditor(get().activeTabId);
    if (!flush.ok) {
      set({ notice: { kind: "error", text: getSyncFlushErrorMessage(flush.error) } });
      return;
    }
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
