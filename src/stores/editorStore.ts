import { create } from "zustand";
import type { Platform } from "@/services/asset-url";
import type { DocumentPayload, LineEnding, SaveResult } from "@/services/tauri-api";

export type EditorMode = "wysiwyg" | "source";
export type SaveStatus = "idle" | "saving" | "saved" | "error";

const INITIAL_WELCOME_MARKDOWN = `---
title: Welcome to Taut
---

# Welcome to Taut

**Taut** — A lightweight, local-first, Typora-style WYSIWYG Markdown editor built with Tauri 2.0.

- Press \`Ctrl+O\` to open a local \`.md\` file
- Press \`Ctrl+S\` to save atomically (preserving \`LF\`/\`CRLF\` & UTF-8 BOM)
- Press \`Ctrl+/\` to switch between WYSIWYG and Source mode
- Press \`Ctrl+,\` to open Preferences (Language & Auto-Save)
`;

export function countWords(markdown: string): number {
  const withoutFrontmatter = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  const cjkChars = withoutFrontmatter.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g)?.length ?? 0;
  const latinWords =
    withoutFrontmatter.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ").match(/[A-Za-z0-9_'-]+/g)
      ?.length ?? 0;
  return cjkChars + latinWords;
}

export function countLines(markdown: string): number {
  if (!markdown) return 0;
  return markdown.split(/\r?\n/).length;
}

interface EditorStoreState {
  platform: Platform;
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
  assetToken: string | null;
  mode: EditorMode;
  sidebarOpen: boolean;
  focusMode: boolean;
  typewriterMode: boolean;
  wordCount: number;
  lineCount: number;
  setPlatform: (platform: Platform) => void;
  setAssetToken: (token: string | null) => void;
  updateContent: (markdown: string) => void;
  setLineEnding: (ending: LineEnding) => void;
  loadDocument: (payload: DocumentPayload) => void;
  newDocument: () => void;
  setSaveStatus: (status: SaveStatus, error?: string | null) => void;
  markSaved: (result: SaveResult, savedContent: string, savedLineEnding: LineEnding) => void;
  setMode: (mode: EditorMode) => void;
  toggleMode: () => void;
  toggleSidebar: () => void;
  toggleFocusMode: () => void;
  toggleTypewriterMode: () => void;
}

export const useEditorStore = create<EditorStoreState>((set) => ({
  platform: "web",
  filePath: null,
  title: null,
  documentVersion: 0,
  baselineContent: INITIAL_WELCOME_MARKDOWN,
  baselineLineEnding: "lf",
  content: INITIAL_WELCOME_MARKDOWN,
  isDirty: false,
  isInitialWelcome: true,
  lineEnding: "lf",
  hasBom: false,
  mtimeMs: null,
  saveStatus: "idle",
  saveError: null,
  assetToken: null,
  mode: "wysiwyg",
  sidebarOpen: false,
  focusMode: false,
  typewriterMode: false,
  wordCount: countWords(INITIAL_WELCOME_MARKDOWN),
  lineCount: countLines(INITIAL_WELCOME_MARKDOWN),

  setPlatform: (platform) =>
    set((state) => {
      // For untouched untitled documents, default new-file line ending to OS convention.
      if (!state.filePath && !state.isDirty) {
        const osEnding: LineEnding = platform === "windows" ? "crlf" : "lf";
        return { platform, lineEnding: osEnding, baselineLineEnding: osEnding };
      }
      return { platform };
    }),

  setAssetToken: (assetToken) => set({ assetToken }),

  updateContent: (markdown) =>
    set((state) => {
      if (markdown === state.content) {
        return state;
      }
      const nextDirty =
        markdown !== state.baselineContent || state.lineEnding !== state.baselineLineEnding;
      return {
        content: markdown,
        isDirty: nextDirty,
        isInitialWelcome: false,
        saveStatus: nextDirty ? "idle" : state.saveStatus,
        saveError: null,
        wordCount: countWords(markdown),
        lineCount: countLines(markdown),
      };
    }),

  setLineEnding: (lineEnding) =>
    set((state) => ({
      lineEnding,
      isDirty: state.content !== state.baselineContent || lineEnding !== state.baselineLineEnding,
      isInitialWelcome: false,
      saveStatus: "idle",
    })),

  loadDocument: (payload) =>
    set((state) => ({
      filePath: payload.path,
      title: payload.fileName,
      documentVersion: state.documentVersion + 1,
      baselineContent: payload.content,
      baselineLineEnding: payload.lineEnding,
      content: payload.content,
      isDirty: false,
      isInitialWelcome: false,
      lineEnding: payload.lineEnding,
      hasBom: payload.hasBom,
      mtimeMs: payload.mtimeMs,
      saveStatus: "idle",
      saveError: null,
      assetToken: payload.assetToken,
      wordCount: countWords(payload.content),
      lineCount: countLines(payload.content),
    })),

  newDocument: () =>
    set((state) => {
      const osEnding: LineEnding = state.platform === "windows" ? "crlf" : "lf";
      return {
        filePath: null,
        title: null,
        documentVersion: state.documentVersion + 1,
        baselineContent: "",
        baselineLineEnding: osEnding,
        content: "",
        isDirty: false,
        isInitialWelcome: false,
        lineEnding: osEnding,
        hasBom: false,
        mtimeMs: null,
        saveStatus: "idle",
        saveError: null,
        assetToken: null,
        wordCount: 0,
        lineCount: 0,
      };
    }),

  setSaveStatus: (saveStatus, saveError = null) => set({ saveStatus, saveError }),

  markSaved: (result, savedContent, savedLineEnding) =>
    set((state) => {
      const stillDirty = state.content !== savedContent || state.lineEnding !== savedLineEnding;
      return {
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

  setMode: (mode) => set({ mode }),
  toggleMode: () => set((state) => ({ mode: state.mode === "wysiwyg" ? "source" : "wysiwyg" })),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),
  toggleTypewriterMode: () => set((state) => ({ typewriterMode: !state.typewriterMode })),
}));
