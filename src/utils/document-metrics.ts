import { isValidLocaleSetting, resolveLocale, type Locale } from "@/i18n";

export const LARGE_DOCUMENT_LINE_THRESHOLD = 10_000;
export const LARGE_DOCUMENT_BYTE_THRESHOLD = 512_000;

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

export function detectInitialWelcomeLocale(): Locale {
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
