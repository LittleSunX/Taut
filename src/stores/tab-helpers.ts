import type { DocumentPayload, LineEnding } from "@/services/tauri-api";
import { countLines, countWords, isLargeDocument } from "@/utils/document-metrics";
import { normalizePathForCompare } from "@/utils/file-tree";

export type EditorMode = "wysiwyg" | "source";
export type SaveStatus = "idle" | "saving" | "saved" | "error";

export interface ExternalConflict {
  path: string;
  mtimeMs: number;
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
  externalConflict: ExternalConflict | null;
}

export interface ClosedTabRecord {
  filePath: string | null;
  title: string | null;
  content: string;
  lineEnding: LineEnding;
  hasBom: boolean;
}

export const MAX_CLOSED_TABS = 10;

let tabSeq = 1;

export function nextTabId(): string {
  tabSeq += 1;
  return `tab-${tabSeq}`;
}

export function createInitialTab(welcomeMarkdown: string): DocumentTab {
  return {
    id: "tab-1",
    filePath: null,
    title: null,
    baselineContent: welcomeMarkdown,
    baselineLineEnding: "lf",
    content: welcomeMarkdown,
    isDirty: false,
    isInitialWelcome: true,
    lineEnding: "lf",
    hasBom: false,
    mtimeMs: null,
    assetToken: null,
    mode: "wysiwyg",
    autoSwitchedLargeDoc: false,
    scrollRatio: 0,
    externalConflict: null,
  };
}

export function createBlankTab(lineEnding: LineEnding): DocumentTab {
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
    externalConflict: null,
  };
}

export function createTabFromPayload(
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
    externalConflict: null,
  };
}

export function canReuseUntitledTab(tab: DocumentTab | undefined): tab is DocumentTab {
  return Boolean(
    tab && !tab.filePath && !tab.isDirty && (tab.isInitialWelcome || tab.content.length === 0),
  );
}

export function projectTabToActiveFields(tab: DocumentTab) {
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
    externalConflict: tab.externalConflict,
    saveStatus: "idle" as SaveStatus,
    saveError: null,
    wordCount: countWords(tab.content),
    lineCount: countLines(tab.content),
  };
}

export function updateActiveTabInList(
  tabs: DocumentTab[],
  activeTabId: string,
  patch: Partial<DocumentTab>,
): DocumentTab[] {
  return tabs.map((tab) => (tab.id === activeTabId ? { ...tab, ...patch } : tab));
}

export function findTabIndexByPath(tabs: DocumentTab[], targetPath: string): number {
  const targetKey = normalizePathForCompare(targetPath);
  return tabs.findIndex(
    (tab) => tab.filePath !== null && normalizePathForCompare(tab.filePath) === targetKey,
  );
}

export function pushClosedTabRecord(
  closedTabs: ClosedTabRecord[],
  closing: DocumentTab,
): ClosedTabRecord[] {
  const shouldRecord =
    Boolean(closing.filePath) || (!closing.isInitialWelcome && closing.content.length > 0);
  if (!shouldRecord) {
    return closedTabs;
  }
  return [
    {
      filePath: closing.filePath,
      title: closing.title,
      content: closing.content,
      lineEnding: closing.lineEnding,
      hasBom: closing.hasBom,
    },
    ...closedTabs,
  ].slice(0, MAX_CLOSED_TABS);
}

export function reorderTabList(tabs: DocumentTab[], fromId: string, toId: string): DocumentTab[] {
  if (fromId === toId) return tabs;
  const fromIdx = tabs.findIndex((t) => t.id === fromId);
  const toIdx = tabs.findIndex((t) => t.id === toId);
  if (fromIdx === -1 || toIdx === -1) return tabs;
  const next = [...tabs];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}
