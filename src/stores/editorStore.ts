import { create } from "zustand";
import type { Platform } from "@/services/asset-url";

export type EditorMode = "wysiwyg" | "source";

const INITIAL_SPIKE_MARKDOWN = `---
title: Taut Phase 0 Spike
theme: taut-light
style: typora
---

# Taut — Phase 0 Spike

欢迎来到 **Taut**：一款基于 Tauri 2.0、Typora 风格极简交互的本地优先所见即所得 Markdown 编辑器。

## 核心技术 Spike 验证清单

- [x] **React 19 + \`@milkdown/kit\` 挂载**：StrictMode 双次挂载/销毁安全，无重复实例
- [x] **中文输入法（IME）保护**：组合输入期间禁止 InputRule 提前改写节点结构
- [x] **YAML Frontmatter 专属节点**：保留文档头部元数据，不被误解析为普通分割线
- [x] **异步 \`taut-img\` 本地图片协议**：DOM 渲染层按平台映射，Markdown 源码保持原始相对路径

![Taut Async Protocol Spike](./assets/taut-spike.svg)

> 切换到右下角 **Source** 模式，可以确认上方图片的源码依然是 \`./assets/taut-spike.svg\`，且顶部 YAML Frontmatter 完整保留。

| 验证维度 | 当前方案 | 目标 |
| :--- | :--- | :--- |
| 窗口模型 | Typora 单窗单文档 + 原生多窗口 | 零标签栏干扰 |
| 序列化策略 | Milkdown \`preserveSource\` + 黄金测试 | 最小化 Git Diff |
| 安全边界 | 路径白名单 + DOMPurify + 异步图片协议 | 阻断路径穿越与 XSS |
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
  content: string;
  isDirty: boolean;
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
  resetDocument: (title?: string | null, content?: string, filePath?: string | null) => void;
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
  baselineContent: INITIAL_SPIKE_MARKDOWN,
  content: INITIAL_SPIKE_MARKDOWN,
  isDirty: false,
  assetToken: null,
  mode: "wysiwyg",
  sidebarOpen: false,
  focusMode: false,
  typewriterMode: false,
  wordCount: countWords(INITIAL_SPIKE_MARKDOWN),
  lineCount: countLines(INITIAL_SPIKE_MARKDOWN),

  setPlatform: (platform) => set({ platform }),
  setAssetToken: (assetToken) => set({ assetToken }),

  updateContent: (markdown) =>
    set((state) => ({
      content: markdown,
      isDirty: markdown !== state.baselineContent,
      wordCount: countWords(markdown),
      lineCount: countLines(markdown),
    })),

  resetDocument: (title = null, content = "", filePath = null) =>
    set((state) => ({
      filePath,
      title,
      documentVersion: state.documentVersion + 1,
      baselineContent: content,
      content,
      isDirty: false,
      wordCount: countWords(content),
      lineCount: countLines(content),
    })),

  setMode: (mode) => set({ mode }),
  toggleMode: () => set((state) => ({ mode: state.mode === "wysiwyg" ? "source" : "wysiwyg" })),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),
  toggleTypewriterMode: () => set((state) => ({ typewriterMode: !state.typewriterMode })),
}));
