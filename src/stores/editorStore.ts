import { create } from "zustand";
import { isValidLocaleSetting, resolveLocale, type Locale } from "@/i18n";
import type { Platform } from "@/services/asset-url";
import type { DocumentPayload, LineEnding, SaveResult } from "@/services/tauri-api";
import { normalizePathForCompare } from "@/utils/file-tree";

export type EditorMode = "wysiwyg" | "source";
export type SaveStatus = "idle" | "saving" | "saved" | "error";

export interface EditorNotice {
  kind: "info" | "success" | "error";
  text: string;
}

export interface DocumentTab {
  id: string;
  filePath: string | null;
  title: string | null;
  baselineContent: string;
  baselineLineEnding: LineEnding;
  content: string;
  isDirty: boolean;
  isInitialWelcome: boolean;
  lineEnding: LineEnding;
  hasBom: boolean;
  mtimeMs: number | null;
  assetToken: string | null;
  mode: EditorMode;
  autoSwitchedLargeDoc: boolean;
  scrollRatio: number;
}

export interface ClosedTabRecord {
  filePath: string | null;
  title: string | null;
  content: string;
  lineEnding: LineEnding;
  hasBom: boolean;
}

const LARGE_TEXT_THROTTLE_BYTES = 50_000;
const MAX_CLOSED_TABS = 10;
export const LARGE_DOCUMENT_LINE_THRESHOLD = 10_000;
export const LARGE_DOCUMENT_BYTE_THRESHOLD = 512_000;
let metricsTimer: ReturnType<typeof setTimeout> | null = null;
let tabSeq = 1;

function nextTabId(): string {
  tabSeq += 1;
  return `tab-${tabSeq}`;
}

function clearPendingMetricsTimer(): void {
  if (metricsTimer !== null) {
    clearTimeout(metricsTimer);
    metricsTimer = null;
  }
}

export function isLargeDocument(content: string, lineCount: number): boolean {
  return (
    lineCount >= LARGE_DOCUMENT_LINE_THRESHOLD || content.length >= LARGE_DOCUMENT_BYTE_THRESHOLD
  );
}

const WELCOME_MARKDOWN_EN = `---
title: Welcome to Taut
---

# Welcome to Taut

**Taut** — A lightweight, local-first WYSIWYG Markdown editor built with Tauri 2.0.

- Press \`Ctrl+O\` to open a local \`.md\` file or \`Ctrl+Shift+O\` to open a workspace folder
- Press \`Ctrl+S\` to save atomically (preserving \`LF\`/\`CRLF\` & UTF-8 BOM)
- Press \`Ctrl+/\` to toggle WYSIWYG and CodeMirror 6 Source mode
- Press \`Ctrl+F\` / \`Ctrl+Shift+F\` to search in file or across the entire workspace
- Press \`Ctrl+,\` to customize Theme, Typography, Language, Auto-Save, Updates & Export
`;

const WELCOME_MARKDOWN_ZH = `---
title: 欢迎使用 Taut
---

# 欢迎使用 Taut

**Taut** — 轻量、本地优先的所见即所得 Markdown 编辑器，基于 Tauri 2.0 构建。

- 按 \`Ctrl+O\` 打开本地 \`.md\` 文件，或按 \`Ctrl+Shift+O\` 打开工作区文件夹
- 按 \`Ctrl+S\` 原子保存文档（原样保留 \`LF\`/\`CRLF\` 换行符与 UTF-8 BOM）
- 按 \`Ctrl+/\` 在所见即所得与 CodeMirror 6 源码模式间自由切换
- 按 \`Ctrl+F\` / \`Ctrl+Shift+F\` 在当前文档或整个工作区内检索内容
- 按 \`Ctrl+,\` 自定义主题、排版字号、界面语言、自动保存、更新与导出设置
`;

export function getWelcomeMarkdown(locale: Locale): string {
  return locale === "zh-CN" ? WELCOME_MARKDOWN_ZH : WELCOME_MARKDOWN_EN;
}

function detectInitialWelcomeLocale(): Locale {
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage?.getItem("taut.localeSetting");
      if (isValidLocaleSetting(saved)) {
        return resolveLocale(saved);
      }
    } catch {
      // Ignore storage access errors.
    }
  }
  return resolveLocale("system");
}

const INITIAL_WELCOME_MARKDOWN = getWelcomeMarkdown(detectInitialWelcomeLocale());

function skipLeadingFrontmatterOffset(markdown: string): number {
  const len = markdown.length;
  if (
    len < 7 ||
    markdown.charCodeAt(0) !== 45 ||
    markdown.charCodeAt(1) !== 45 ||
    markdown.charCodeAt(2) !== 45
  ) {
    return 0;
  }
  let pos = 3;
  if (pos < len && markdown.charCodeAt(pos) === 13) pos++;
  if (pos >= len || markdown.charCodeAt(pos) !== 10) return 0;
  pos++;

  while (pos < len) {
    const lineEnd = markdown.indexOf("\n", pos);
    const end = lineEnd === -1 ? len : lineEnd;
    const trimmedEnd = end > pos && markdown.charCodeAt(end - 1) === 13 ? end - 1 : end;
    if (
      trimmedEnd - pos === 3 &&
      markdown.charCodeAt(pos) === 45 &&
      markdown.charCodeAt(pos + 1) === 45 &&
      markdown.charCodeAt(pos + 2) === 45
    ) {
      return lineEnd === -1 ? len : lineEnd + 1;
    }
    if (lineEnd === -1) break;
    pos = lineEnd + 1;
  }
  return 0;
}

function isWordAsciiCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 95 || // _
    code === 39 || // '
    code === 45 // -
  );
}

/**
 * Zero-allocation single-pass word counter supporting CJK characters and Latin/numeric tokens.
 */
export function countWords(markdown: string): number {
  const start = skipLeadingFrontmatterOffset(markdown);
  const len = markdown.length;
  let words = 0;
  let inLatinWord = false;

  for (let i = start; i < len; i++) {
    const code = markdown.charCodeAt(i);
    if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf)) {
      words++;
      inLatinWord = false;
    } else if (isWordAsciiCode(code)) {
      if (!inLatinWord) {
        words++;
        inLatinWord = true;
      }
    } else {
      inLatinWord = false;
    }
  }
  return words;
}

/**
 * Zero-allocation single-pass line counter.
 */
export function countLines(markdown: string): number {
  const len = markdown.length;
  if (len === 0) return 0;
  let lines = 1;
  for (let i = 0; i < len; i++) {
    if (markdown.charCodeAt(i) === 10) {
      lines++;
    }
  }
  return lines;
}

function createInitialTab(): DocumentTab {
  return {
    id: "tab-1",
    filePath: null,
    title: null,
    baselineContent: INITIAL_WELCOME_MARKDOWN,
    baselineLineEnding: "lf",
    content: INITIAL_WELCOME_MARKDOWN,
    isDirty: false,
    isInitialWelcome: true,
    lineEnding: "lf",
    hasBom: false,
    mtimeMs: null,
    assetToken: null,
    mode: "wysiwyg",
    autoSwitchedLargeDoc: false,
    scrollRatio: 0,
  };
}

function createBlankTab(lineEnding: LineEnding): DocumentTab {
  return {
    id: nextTabId(),
    filePath: null,
    title: null,
    baselineContent: "",
    baselineLineEnding: lineEnding,
    content: "",
    isDirty: false,
    isInitialWelcome: false,
    lineEnding,
    hasBom: false,
    mtimeMs: null,
    assetToken: null,
    mode: "wysiwyg",
    autoSwitchedLargeDoc: false,
    scrollRatio: 0,
  };
}

function createTabFromPayload(
  payload: DocumentPayload,
  fallbackMode: EditorMode,
  existingId?: string,
): DocumentTab {
  const lines = countLines(payload.content);
  const large = isLargeDocument(payload.content, lines);
  return {
    id: existingId ?? nextTabId(),
    filePath: payload.path,
    title: payload.fileName,
    baselineContent: payload.content,
    baselineLineEnding: payload.lineEnding,
    content: payload.content,
    isDirty: false,
    isInitialWelcome: false,
    lineEnding: payload.lineEnding,
    hasBom: payload.hasBom,
    mtimeMs: payload.mtimeMs,
    assetToken: payload.assetToken,
    mode: large ? "source" : fallbackMode,
    autoSwitchedLargeDoc: large,
    scrollRatio: 0,
  };
}

function projectTabToActiveFields(tab: DocumentTab) {
  return {
    activeTabId: tab.id,
    filePath: tab.filePath,
    title: tab.title,
    baselineContent: tab.baselineContent,
    baselineLineEnding: tab.baselineLineEnding,
    content: tab.content,
    isDirty: tab.isDirty,
    isInitialWelcome: tab.isInitialWelcome,
    lineEnding: tab.lineEnding,
    hasBom: tab.hasBom,
    mtimeMs: tab.mtimeMs,
    assetToken: tab.assetToken,
    mode: tab.mode,
    autoSwitchedLargeDoc: tab.autoSwitchedLargeDoc,
    activeScrollRatio: tab.scrollRatio,
    saveStatus: "idle" as SaveStatus,
    saveError: null,
    wordCount: countWords(tab.content),
    lineCount: countLines(tab.content),
  };
}

function updateActiveTabInList(
  tabs: DocumentTab[],
  activeTabId: string,
  patch: Partial<DocumentTab>,
): DocumentTab[] {
  return tabs.map((tab) => (tab.id === activeTabId ? { ...tab, ...patch } : tab));
}

export interface LoadDocumentOptions {
  openInNewTab?: boolean;
  forceReload?: boolean;
}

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

const INITIAL_TAB = createInitialTab();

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

  loadDocument: (payload, options) =>
    set((state) => {
      clearPendingMetricsTimer();
      const targetKey = normalizePathForCompare(payload.path);
      const existingIdx = state.tabs.findIndex(
        (t) => t.filePath !== null && normalizePathForCompare(t.filePath) === targetKey,
      );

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

      // 2. Reuse active tab if it is an untouched welcome/empty untitled buffer or openInNewTab is false.
      const activeIdx = Math.max(
        0,
        state.tabs.findIndex((t) => t.id === state.activeTabId),
      );
      const activeTab = state.tabs[activeIdx];
      const canReuseActive =
        activeTab &&
        !activeTab.filePath &&
        !activeTab.isDirty &&
        (activeTab.isInitialWelcome || activeTab.content.length === 0);

      if (canReuseActive || !options?.openInNewTab) {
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
    }),

  newDocument: () =>
    set((state) => {
      clearPendingMetricsTimer();
      const osEnding: LineEnding = state.platform === "windows" ? "crlf" : "lf";
      const blank = createBlankTab(osEnding);
      return {
        tabs: [blank],
        ...projectTabToActiveFields(blank),
        documentVersion: state.documentVersion + 1,
      };
    }),

  openNewTab: () =>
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
    }),

  switchTab: (tabId) =>
    set((state) => {
      if (tabId === state.activeTabId) return state;
      const target = state.tabs.find((t) => t.id === tabId);
      if (!target) return state;
      clearPendingMetricsTimer();
      return {
        ...projectTabToActiveFields(target),
        documentVersion: state.documentVersion + 1,
      };
    }),

  cycleTab: (delta) =>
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
    }),

  closeTab: (tabId) =>
    set((state) => {
      const idx = state.tabs.findIndex((t) => t.id === tabId);
      if (idx === -1) return state;
      clearPendingMetricsTimer();

      const closing = state.tabs[idx];
      const shouldRecordClosed =
        Boolean(closing.filePath) || (!closing.isInitialWelcome && closing.content.length > 0);
      const nextClosedTabs = shouldRecordClosed
        ? [
            {
              filePath: closing.filePath,
              title: closing.title,
              content: closing.content,
              lineEnding: closing.lineEnding,
              hasBom: closing.hasBom,
            },
            ...state.closedTabs,
          ].slice(0, MAX_CLOSED_TABS)
        : state.closedTabs;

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
        return {
          tabs: remaining,
          closedTabs: nextClosedTabs,
        };
      }

      const nextActive = remaining[Math.min(idx, remaining.length - 1)];
      return {
        tabs: remaining,
        closedTabs: nextClosedTabs,
        ...projectTabToActiveFields(nextActive),
        documentVersion: state.documentVersion + 1,
      };
    }),

  reorderTabs: (fromId, toId) =>
    set((state) => {
      if (fromId === toId) return state;
      const fromIdx = state.tabs.findIndex((t) => t.id === fromId);
      const toIdx = state.tabs.findIndex((t) => t.id === toId);
      if (fromIdx === -1 || toIdx === -1) return state;
      const nextTabs = [...state.tabs];
      const [moved] = nextTabs.splice(fromIdx, 1);
      nextTabs.splice(toIdx, 0, moved);
      return { tabs: nextTabs };
    }),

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
      const canReuseActive =
        activeTab &&
        !activeTab.filePath &&
        !activeTab.isDirty &&
        (activeTab.isInitialWelcome || activeTab.content.length === 0);

      const importedTab: DocumentTab = {
        id: canReuseActive ? activeTab.id : nextTabId(),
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

      const nextTabs = canReuseActive
        ? state.tabs.map((t, idx) => (idx === activeIdx ? importedTab : t))
        : [...state.tabs.slice(0, activeIdx + 1), importedTab, ...state.tabs.slice(activeIdx + 1)];

      return {
        tabs: nextTabs,
        ...projectTabToActiveFields(importedTab),
        documentVersion: state.documentVersion + 1,
      };
    }),

  findTabByPath: (path) => {
    const key = normalizePathForCompare(path);
    return get().tabs.find(
      (t) => t.filePath !== null && normalizePathForCompare(t.filePath) === key,
    );
  },

  hasAnyDirtyTab: () => get().tabs.some((t) => t.isDirty),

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

  setMode: (mode) =>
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
    }),

  toggleMode: () =>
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
    }),

  toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),
  toggleTypewriterMode: () => set((state) => ({ typewriterMode: !state.typewriterMode })),
}));
