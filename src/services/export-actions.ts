import { slugifyTocHeading } from "@/components/editor/milkdown/tocPlugin";
import type { TranslationKey } from "@/i18n";
import { saveCurrentDocument } from "@/services/document-actions";
import {
  detectPandoc,
  exportHtml,
  exportNativePdf,
  exportWithPandoc,
  importWithPandoc,
  isTauriRuntime,
  pickExportFileDialog,
  pickImportFileDialog,
  type PdfExportPreset,
  type PdfMarginPreset,
  type PdfPaperSize,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { flushActiveWysiwygEditor } from "@/stores/wysiwyg-sync";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export interface ExportOutcome {
  ok: boolean;
  message: string;
}

export interface RichTextSnapshot {
  html: string;
  plainText: string;
}

const CALLOUT_INLINE_PALETTE: Record<string, { border: string; bg: string; title: string }> = {
  note: { border: "#2563eb", bg: "#eff6ff", title: "#1d4ed8" },
  tip: { border: "#16a34a", bg: "#f0fdf4", title: "#15803d" },
  important: { border: "#7c3aed", bg: "#f5f3ff", title: "#6d28d9" },
  warning: { border: "#d97706", bg: "#fffbeb", title: "#b45309" },
  caution: { border: "#dc2626", bg: "#fef2f2", title: "#b91c1c" },
};

function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, "") || "Untitled";
}

function collectLoadedKatexCss(): string {
  const katexRules: string[] = [];
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        const text = rule.cssText;
        if (text.includes(".katex") || text.includes("KaTeX")) {
          katexRules.push(text);
        }
      }
    }
  } catch {
    // Fallback to baseline math styling below if stylesheets are inaccessible.
  }
  return katexRules.join("\n");
}

function collectActiveThemeCss(): string {
  const computed = window.getComputedStyle(document.documentElement);
  const vars = [
    "--taut-bg",
    "--taut-bg-subtle",
    "--taut-border",
    "--taut-text",
    "--taut-text-muted",
    "--taut-heading",
    "--taut-accent",
    "--taut-code-bg",
    "--taut-highlight-bg",
    "--taut-frontmatter-bg",
    "--taut-frontmatter-border",
    "--taut-blockquote-border",
    "--taut-font-sans",
    "--taut-font-mono",
    "--taut-editor-max-width",
    "--taut-editor-font-size",
  ];
  const varLines = vars
    .map((v) => `  ${v}: ${computed.getPropertyValue(v).trim()};`)
    .filter((line) => !line.endsWith(": ;"));

  const userStyle = document.getElementById("taut-user-theme-style")?.textContent ?? "";
  const katexCss = collectLoadedKatexCss();

  return `:root {\n${varLines.join("\n")}\n}
.ProseMirror { font-size: var(--taut-editor-font-size, 16px); }
.ProseMirror h1, .ProseMirror h2, .ProseMirror h3 { color: var(--taut-heading); font-weight: 600; }
.ProseMirror h1 { font-size: 2rem; border-bottom: 1px solid var(--taut-border); padding-bottom: 0.35rem; }
.ProseMirror blockquote { border-left: 3px solid var(--taut-blockquote-border); padding-left: 1rem; color: var(--taut-text-muted); }
.ProseMirror blockquote.taut-callout { border-left-width: 4px; border-radius: 6px; padding: 0.75rem 1rem; color: var(--taut-text); margin: 1rem 0; }
.ProseMirror blockquote.taut-callout-note { border-left-color: #2563eb; background: rgba(37, 99, 235, 0.08); }
.ProseMirror blockquote.taut-callout-tip { border-left-color: #16a34a; background: rgba(22, 163, 74, 0.08); }
.ProseMirror blockquote.taut-callout-important { border-left-color: #7c3aed; background: rgba(124, 58, 237, 0.08); }
.ProseMirror blockquote.taut-callout-warning { border-left-color: #d97706; background: rgba(217, 119, 6, 0.09); }
.ProseMirror blockquote.taut-callout-caution { border-left-color: #dc2626; background: rgba(220, 38, 38, 0.08); }
.ProseMirror .taut-callout-title { display: flex; align-items: center; gap: 6px; font-weight: 600; margin-bottom: 0.35rem; }
.ProseMirror blockquote.taut-callout-note .taut-callout-title { color: #2563eb; }
.ProseMirror blockquote.taut-callout-tip .taut-callout-title { color: #16a34a; }
.ProseMirror blockquote.taut-callout-important .taut-callout-title { color: #7c3aed; }
.ProseMirror blockquote.taut-callout-warning .taut-callout-title { color: #d97706; }
.ProseMirror blockquote.taut-callout-caution .taut-callout-title { color: #dc2626; }
.ProseMirror mark, .ProseMirror .taut-highlight { background: var(--taut-highlight-bg, #fef08a); color: inherit; padding: 0.08em 0.28em; border-radius: 3px; }
.ProseMirror nav.taut-toc { border: 1px solid var(--taut-border); background: var(--taut-bg-subtle); border-radius: 8px; padding: 0.85rem 1.1rem; margin: 1rem 0; }
.ProseMirror .taut-toc-title { font-size: 0.78rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--taut-text-muted); }
.ProseMirror .taut-toc-list { list-style: none; padding-left: 0; margin: 0.5rem 0 0; }
.ProseMirror .taut-toc-item { margin: 0.22rem 0; }
.ProseMirror .taut-toc-link { color: var(--taut-text); text-decoration: none; }
.ProseMirror .taut-toc-link:hover { color: var(--taut-accent); text-decoration: underline; }
.ProseMirror sup[data-type="footnote_reference"] { font-size: 0.75em; color: var(--taut-accent); padding: 0 2px; }
.ProseMirror dl[data-type="footnote_definition"] { display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 0.65rem; font-size: 0.88em; color: var(--taut-text-muted); border-top: 1px solid var(--taut-border); padding-top: 0.6rem; margin-top: 0.8rem; }
.ProseMirror dl[data-type="footnote_definition"] dt { font-weight: 600; color: var(--taut-accent); }
.ProseMirror dl[data-type="footnote_definition"] dd { margin: 0; }
.ProseMirror code { font-family: var(--taut-font-mono); background: var(--taut-code-bg); padding: 0.15em 0.38em; border-radius: 4px; }
.ProseMirror pre { font-family: var(--taut-font-mono); background: var(--taut-code-bg); border: 1px solid var(--taut-border); border-radius: 8px; padding: 0.9rem 1.1rem; overflow-x: auto; }
.ProseMirror table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
.ProseMirror th, .ProseMirror td { border: 1px solid var(--taut-border); padding: 0.5rem 0.75rem; text-align: left; }
.ProseMirror th { background: var(--taut-bg-subtle); }
.ProseMirror img { display: inline-block; vertical-align: middle; max-width: 100%; height: auto; }
.ProseMirror img.taut-image { border-radius: 6px; }
.ProseMirror .taut-raw-html { white-space: normal; }
.ProseMirror .taut-raw-html-block { display: block; width: 100%; }
.ProseMirror a { color: var(--taut-accent); }
.katex-display { display: block; margin: 1em 0; text-align: center; }
.katex { font: normal 1.15em KaTeX_Main, "Times New Roman", serif; line-height: 1.2; }
.katex-mathml { display: none !important; }
${katexCss}
${userStyle}`;
}

export function extractCleanCodeBlockText(block: Element): string {
  const cmLines = block.querySelectorAll(".cm-line");
  if (cmLines.length > 0) {
    return Array.from(cmLines)
      .map((line) => line.textContent ?? "")
      .join("\n");
  }
  return (
    block.querySelector(".taut-code-block-fallback")?.textContent ??
    block.querySelector(".cm-content")?.textContent ??
    ""
  );
}

function cleanClonedEditorDom(clone: HTMLElement): void {
  // Remove editor-only interactive chrome, ProseMirror cursor spacers, hidden raw callout markers,
  // and KaTeX screen-reader `.katex-mathml` duplicates so exported HTML / pasted rich text renders
  // math cleanly without double-printing formulas.
  clone
    .querySelectorAll(
      ".taut-code-block-header, .taut-math-block-header, .taut-math-block-editor, .taut-math-inline-input, .taut-toc-delete, .taut-callout-marker-hidden, .taut-callout-marker-paragraph-hidden, .katex-mathml, img.ProseMirror-separator, script",
    )
    .forEach((el) => el.remove());

  // Unwrap transient in-document search highlight decorations
  clone.querySelectorAll<HTMLElement>(".taut-search-match").forEach((el) => {
    if (el.tagName === "SPAN" && !el.dataset.type) {
      el.replaceWith(...Array.from(el.childNodes));
    } else {
      el.classList.remove("taut-search-match", "taut-search-match-active");
    }
  });
  clone
    .querySelectorAll<HTMLElement>(".taut-search-block-match, .taut-search-block-match-active")
    .forEach((el) => {
      el.classList.remove("taut-search-block-match", "taut-search-block-match-active");
    });

  // Assign deterministic heading ids so exported [TOC] anchor links jump cleanly
  const slugCounts = new Map<string, number>();
  clone.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6").forEach((heading) => {
    const text = heading.textContent?.trim() ?? "";
    if (!text) return;
    const base = slugifyTocHeading(text);
    const count = slugCounts.get(base) ?? 0;
    slugCounts.set(base, count + 1);
    heading.id = count === 0 ? base : `${base}-${count}`;
  });

  // Replace embedded CodeMirror DOM inside regular code blocks with clean <pre><code>
  clone.querySelectorAll<HTMLElement>(".taut-code-block").forEach((block) => {
    if (block.dataset.language === "mermaid") {
      const preview = block.querySelector(".taut-mermaid-preview");
      if (preview) {
        block.replaceWith(preview.cloneNode(true));
      }
      return;
    }
    const text = extractCleanCodeBlockText(block);
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    if (block.dataset.language) {
      code.className = `language-${block.dataset.language}`;
    }
    code.textContent = text;
    pre.appendChild(code);
    block.replaceWith(pre);
  });
}

function snapshotCleanRenderedHtml(): string {
  const proseMirror = document.querySelector(".taut-editor .ProseMirror");
  if (!proseMirror) {
    const raw = useEditorStore.getState().content;
    const pre = document.createElement("pre");
    pre.textContent = raw;
    return pre.outerHTML;
  }

  const clone = proseMirror.cloneNode(true) as HTMLElement;
  cleanClonedEditorDom(clone);
  return clone.innerHTML;
}

function appendInlineStyle(el: HTMLElement, style: string): void {
  const existing = el.getAttribute("style")?.trim();
  el.setAttribute("style", existing ? `${existing}; ${style}` : style);
}

/**
 * Produces self-contained rich-text HTML with inline styles designed for pasting
 * cleanly into WeChat Official Accounts, Feishu, Yuque, Word, and email clients.
 * Always uses a high-contrast light-paper ink palette so pasted content remains legible
 * regardless of whether Taut is currently in dark mode.
 */
export function buildRichTextHtml(
  sourceElement: Element,
  options?: { fontFamily?: string; monoFont?: string; fontSize?: string },
): RichTextSnapshot {
  const fontFamily =
    options?.fontFamily ||
    '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
  const monoFont =
    options?.monoFont ||
    '"JetBrains Mono", "Cascadia Code", Consolas, "Liberation Mono", Menlo, monospace';
  const fontSize = options?.fontSize || "15px";

  const wrapper = document.createElement("section");
  wrapper.setAttribute(
    "style",
    `font-family: ${fontFamily}; font-size: ${fontSize}; line-height: 1.75; color: #1f2328;`,
  );

  const clone = sourceElement.cloneNode(true) as HTMLElement;
  cleanClonedEditorDom(clone);

  // Move cleaned children into our styled wrapper section
  while (clone.firstChild) {
    wrapper.appendChild(clone.firstChild);
  }

  // Inline typography styles for maximum paste compatibility across rich-text editors
  const headingStyles: Record<string, string> = {
    H1: "font-size: 1.85em; font-weight: 700; line-height: 1.35; color: #111827; margin: 1.4em 0 0.6em; padding-bottom: 0.3em; border-bottom: 1px solid #e5e8ee;",
    H2: "font-size: 1.45em; font-weight: 600; line-height: 1.35; color: #111827; margin: 1.3em 0 0.55em;",
    H3: "font-size: 1.2em; font-weight: 600; line-height: 1.4; color: #111827; margin: 1.15em 0 0.45em;",
    H4: "font-size: 1.05em; font-weight: 600; line-height: 1.4; color: #111827; margin: 1em 0 0.4em;",
    H5: "font-size: 0.95em; font-weight: 600; color: #1f2328; margin: 0.9em 0 0.35em;",
    H6: "font-size: 0.9em; font-weight: 600; color: #656d76; margin: 0.9em 0 0.35em;",
  };

  wrapper.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6").forEach((el) => {
    const s = headingStyles[el.tagName];
    if (s) appendInlineStyle(el, s);
  });

  wrapper.querySelectorAll<HTMLElement>("p").forEach((el) => {
    appendInlineStyle(el, "margin: 0.65em 0;");
  });

  wrapper.querySelectorAll<HTMLElement>("ul").forEach((el) => {
    if (!el.classList.contains("taut-toc-list")) {
      appendInlineStyle(el, "padding-left: 1.5em; margin: 0.65em 0;");
    }
  });

  wrapper.querySelectorAll<HTMLElement>("ol").forEach((el) => {
    appendInlineStyle(el, "padding-left: 1.5em; margin: 0.65em 0;");
  });

  wrapper.querySelectorAll<HTMLElement>("blockquote").forEach((el) => {
    const calloutKind = el.dataset.callout;
    if (calloutKind && CALLOUT_INLINE_PALETTE[calloutKind]) {
      const palette = CALLOUT_INLINE_PALETTE[calloutKind];
      appendInlineStyle(
        el,
        `border-left: 4px solid ${palette.border}; background-color: ${palette.bg}; color: #1f2328; padding: 10px 14px; border-radius: 6px; margin: 0.9em 0;`,
      );
      const titleBar = el.querySelector<HTMLElement>(".taut-callout-title");
      if (titleBar) {
        appendInlineStyle(
          titleBar,
          `display: flex; align-items: center; gap: 6px; font-weight: 600; color: ${palette.title}; margin-bottom: 4px;`,
        );
      }
    } else {
      appendInlineStyle(
        el,
        "border-left: 3px solid #d0d7de; padding-left: 14px; margin: 0.85em 0; color: #57606a;",
      );
    }
  });

  wrapper.querySelectorAll<HTMLElement>("mark").forEach((el) => {
    appendInlineStyle(
      el,
      "background-color: #fef08a; color: #1f2328; padding: 1px 4px; border-radius: 3px;",
    );
  });

  wrapper.querySelectorAll<HTMLElement>("code").forEach((el) => {
    if (el.parentElement?.tagName === "PRE") {
      appendInlineStyle(el, `font-family: ${monoFont}; background: transparent; padding: 0;`);
    } else {
      appendInlineStyle(
        el,
        `font-family: ${monoFont}; font-size: 0.88em; background-color: #f3f5f8; color: #1f2328; padding: 2px 5px; border-radius: 4px;`,
      );
    }
  });

  wrapper.querySelectorAll<HTMLElement>("pre").forEach((el) => {
    appendInlineStyle(
      el,
      `font-family: ${monoFont}; font-size: 13px; line-height: 1.6; background-color: #f6f8fa; color: #1f2328; border: 1px solid #d8dee4; border-radius: 6px; padding: 12px 14px; overflow-x: auto; white-space: pre-wrap; word-break: break-word; margin: 0.9em 0;`,
    );
  });

  wrapper.querySelectorAll<HTMLElement>("table").forEach((el) => {
    appendInlineStyle(
      el,
      "width: 100%; border-collapse: collapse; margin: 0.9em 0; font-size: 0.94em;",
    );
  });

  wrapper.querySelectorAll<HTMLElement>("th").forEach((el) => {
    appendInlineStyle(
      el,
      "border: 1px solid #d0d7de; background-color: #f6f8fa; font-weight: 600; padding: 7px 11px; text-align: left;",
    );
  });

  wrapper.querySelectorAll<HTMLElement>("td").forEach((el) => {
    appendInlineStyle(el, "border: 1px solid #d0d7de; padding: 7px 11px;");
  });

  wrapper.querySelectorAll<HTMLElement>("a").forEach((el) => {
    appendInlineStyle(el, "color: #2563eb; text-decoration: underline;");
  });

  wrapper.querySelectorAll<HTMLElement>("img").forEach((el) => {
    appendInlineStyle(el, "max-width: 100%; height: auto; border-radius: 6px;");
  });

  wrapper.querySelectorAll<HTMLElement>("hr").forEach((el) => {
    appendInlineStyle(el, "border: none; border-top: 1px solid #d8dee4; margin: 1.4em 0;");
  });

  wrapper.querySelectorAll<HTMLElement>("nav.taut-toc").forEach((el) => {
    appendInlineStyle(
      el,
      "border: 1px solid #d8dee4; background-color: #f8f9fb; border-radius: 8px; padding: 10px 14px; margin: 0.9em 0;",
    );
    const list = el.querySelector<HTMLElement>(".taut-toc-list");
    if (list) {
      appendInlineStyle(list, "list-style: none; padding-left: 0; margin: 6px 0 0;");
    }
  });

  wrapper.querySelectorAll<HTMLElement>('sup[data-type="footnote_reference"]').forEach((el) => {
    appendInlineStyle(el, "font-size: 0.75em; color: #2563eb; padding: 0 2px;");
  });

  wrapper.querySelectorAll<HTMLElement>('dl[data-type="footnote_definition"]').forEach((el) => {
    appendInlineStyle(
      el,
      "font-size: 0.88em; color: #57606a; border-top: 1px solid #e5e8ee; padding-top: 8px; margin-top: 12px;",
    );
  });

  const plainText = (wrapper.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
  return {
    html: wrapper.outerHTML,
    plainText,
  };
}

async function waitForWysiwygMount(timeoutMs = 2000): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (document.querySelector(".taut-editor .ProseMirror")) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      return;
    }
    await new Promise<void>((resolve) => window.setTimeout(resolve, 30));
  }
}

/**
 * Copies the current document (or active WYSIWYG selection) as clean inline-styled rich text
 * (`text/html` + `text/plain`) ready to paste into WeChat, Feishu, Yuque, Word, and email.
 */
export async function copyCurrentDocumentAsRichText(t: TranslateFn): Promise<ExportOutcome> {
  const flush = flushActiveWysiwygEditor(useEditorStore.getState().activeTabId);
  if (!flush.ok) {
    return { ok: false, message: t("editor.syncFlushFailed") };
  }
  const store = useEditorStore.getState();
  let switchedTemporarily = false;
  if (store.mode === "source") {
    store.setMode("wysiwyg");
    switchedTemporarily = true;
    await waitForWysiwygMount();
    await waitForPrintAssetsReady();
  }

  try {
    const proseMirror = document.querySelector(".taut-editor .ProseMirror");
    if (!proseMirror) {
      return { ok: false, message: t("export.richTextFailed") };
    }

    let targetEl: Element = proseMirror;
    const sel = window.getSelection();
    if (
      sel &&
      sel.rangeCount > 0 &&
      !sel.isCollapsed &&
      proseMirror.contains(sel.anchorNode) &&
      proseMirror.contains(sel.focusNode)
    ) {
      const container = document.createElement("div");
      container.appendChild(sel.getRangeAt(0).cloneContents());
      if ((container.textContent ?? "").trim().length > 0) {
        targetEl = container;
      }
    }

    const computed = window.getComputedStyle(document.documentElement);
    const snapshot = buildRichTextHtml(targetEl, {
      fontFamily: computed.getPropertyValue("--taut-font-sans").trim() || undefined,
      monoFont: computed.getPropertyValue("--taut-font-mono").trim() || undefined,
      fontSize: computed.getPropertyValue("--taut-editor-font-size").trim() || undefined,
    });

    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      const item = new ClipboardItem({
        "text/html": new Blob([snapshot.html], { type: "text/html" }),
        "text/plain": new Blob([snapshot.plainText], { type: "text/plain" }),
      });
      await navigator.clipboard.write([item]);
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(snapshot.plainText);
    } else {
      return { ok: false, message: t("export.richTextFailed") };
    }

    return { ok: true, message: t("editor.copiedAsRichText") };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : t("export.richTextFailed"),
    };
  } finally {
    if (switchedTemporarily) {
      useEditorStore.getState().setMode("source");
    }
  }
}

async function waitForAsyncBlocksReady(timeoutMs = 3000): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    const mermaidBlocks = Array.from(
      document.querySelectorAll<HTMLElement>(
        '.taut-editor .taut-code-block[data-language="mermaid"]',
      ),
    );
    const hasPendingMermaid = mermaidBlocks.some((block) => {
      const code = extractCleanCodeBlockText(block).trim();
      if (!code) return false;
      const preview = block.querySelector(".taut-mermaid-preview");
      return Boolean(preview && !preview.querySelector("svg, .taut-mermaid-error"));
    });

    const mathNodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".taut-editor .taut-math-inline, .taut-editor .taut-math-block",
      ),
    );
    const hasPendingMath = mathNodes.some((node) => {
      const hasRendered = Boolean(node.querySelector(".katex, .taut-math-error"));
      if (hasRendered) return false;
      const rawValue =
        node.dataset.value ??
        node.querySelector<HTMLTextAreaElement | HTMLInputElement>("textarea, input")?.value ??
        "";
      return rawValue.trim().length > 0;
    });

    if (!hasPendingMermaid && !hasPendingMath) {
      break;
    }
    await new Promise<void>((resolve) => window.setTimeout(resolve, 40));
  }
}

async function waitForPrintAssetsReady(): Promise<void> {
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }
  await waitForAsyncBlocksReady();
  const images = Array.from(
    document.querySelectorAll<HTMLImageElement>(".taut-editor img:not(.ProseMirror-separator)"),
  );
  await Promise.all(
    images.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
        window.setTimeout(done, 2500);
      });
    }),
  );
  // Allow two animation frames so lazy KaTeX / Mermaid SVGs finish layout.
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

const PDF_PAGE_STYLE_ID = "taut-pdf-page-style";

const PDF_PAPER_CSS_SIZES: Record<PdfPaperSize, string> = {
  a4: "A4",
  letter: "Letter",
  legal: "Legal",
};

const PDF_MARGIN_CSS_VALUES: Record<PdfMarginPreset, string> = {
  default: "18mm 16mm",
  compact: "12mm 10mm",
  wide: "25.4mm",
  none: "0mm",
};

export function getStoredPdfExportPreset(): PdfExportPreset {
  const s = useSettingsStore.getState();
  return {
    paperSize: s.pdfPaperSize,
    orientation: s.pdfOrientation,
    marginPreset: s.pdfMarginPreset,
    printBackground: s.pdfPrintBackground,
    showHeaderFooter: s.pdfShowHeaderFooter,
    forceLightPaper: s.pdfForceLightPaper,
  };
}

/**
 * Generates a temporary `@page` rule matching the user's selected PDF layout preset.
 */
export function buildPdfDynamicPageCss(preset: PdfExportPreset): string {
  const paper = PDF_PAPER_CSS_SIZES[preset.paperSize] ?? "A4";
  const orientation = preset.orientation === "landscape" ? "landscape" : "portrait";
  const margin = PDF_MARGIN_CSS_VALUES[preset.marginPreset] ?? "18mm 16mm";
  const colorAdjust = preset.printBackground ? "exact" : "economy";
  return `@media print {
  @page {
    size: ${paper} ${orientation};
    margin: ${margin};
  }
  .taut-editor .ProseMirror pre,
  .taut-editor .ProseMirror .taut-code-block,
  .taut-editor .ProseMirror blockquote.taut-callout,
  .taut-editor .ProseMirror mark,
  .taut-editor .ProseMirror nav.taut-toc,
  .taut-editor .ProseMirror table th {
    -webkit-print-color-adjust: ${colorAdjust} !important;
    print-color-adjust: ${colorAdjust} !important;
  }
}`;
}

function applyTemporaryPdfRenderState(
  preset: PdfExportPreset,
  options: { hideAppChrome: boolean },
): () => void {
  const root = document.documentElement;
  const prevTheme = root.dataset.theme;
  const switchedDarkToLight = preset.forceLightPaper && prevTheme === "taut-dark";

  if (options.hideAppChrome) {
    root.classList.add("taut-exporting-pdf");
  }
  if (preset.forceLightPaper) {
    root.dataset.pdfLightPaper = "true";
  }
  if (switchedDarkToLight) {
    root.dataset.theme = "taut-light";
    window.dispatchEvent(
      new CustomEvent("taut:theme-changed", { detail: { themeId: "taut-light" } }),
    );
  }

  let styleEl = document.getElementById(PDF_PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = PDF_PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = buildPdfDynamicPageCss(preset);

  return () => {
    root.classList.remove("taut-exporting-pdf");
    delete root.dataset.pdfLightPaper;
    if (switchedDarkToLight && prevTheme) {
      root.dataset.theme = prevTheme;
      window.dispatchEvent(
        new CustomEvent("taut:theme-changed", { detail: { themeId: prevTheme } }),
      );
    }
    const existing = document.getElementById(PDF_PAGE_STYLE_ID);
    existing?.remove();
  };
}

/**
 * Triggers native system Print dialog (`Ctrl+P` / `⌘+P`) after ensuring WYSIWYG
 * rendering, fonts, images, KaTeX, Mermaid, and saved print layout presets are ready.
 */
export async function exportPrintToPdf(presetOverride?: PdfExportPreset): Promise<void> {
  const flush = flushActiveWysiwygEditor(useEditorStore.getState().activeTabId);
  if (!flush.ok) {
    return;
  }
  const preset = presetOverride ?? getStoredPdfExportPreset();
  const store = useEditorStore.getState();
  const wasSource = store.mode === "source";
  if (wasSource) {
    store.setMode("wysiwyg");
    await waitForWysiwygMount();
  }

  const restoreRenderState = applyTemporaryPdfRenderState(preset, { hideAppChrome: false });
  try {
    await waitForPrintAssetsReady();
    window.print();
  } finally {
    restoreRenderState();
    if (wasSource) {
      useEditorStore.getState().setMode("source");
    }
  }
}

/**
 * Silently renders and saves a native vector PDF directly to disk using the OS WebView engine
 * (WebView2 `PrintToPdf` on Windows, `WKWebView.createPDF` on macOS, `WebKitPrintOperation` on Linux).
 */
export async function exportCurrentDocumentNativePdf(
  preset: PdfExportPreset,
  t: TranslateFn,
): Promise<ExportOutcome> {
  if (!isTauriRuntime()) {
    return { ok: false, message: t("export.desktopOnly") };
  }

  const flush = flushActiveWysiwygEditor(useEditorStore.getState().activeTabId);
  if (!flush.ok) {
    return { ok: false, message: t("editor.syncFlushFailed") };
  }

  const store = useEditorStore.getState();
  const baseName = stripExtension(store.title ?? t("app.untitled"));
  const outputPath = await pickExportFileDialog(
    t("export.pdfTitle"),
    "PDF Document",
    ["pdf"],
    `${baseName}.pdf`,
  );
  if (!outputPath) {
    return { ok: false, message: "" };
  }

  const wasSource = store.mode === "source";
  if (wasSource) {
    store.setMode("wysiwyg");
    await waitForWysiwygMount();
  }

  const restoreRenderState = applyTemporaryPdfRenderState(preset, { hideAppChrome: true });
  try {
    await waitForPrintAssetsReady();
    const savedPath = await exportNativePdf({
      outputPath,
      paperSize: preset.paperSize,
      orientation: preset.orientation,
      marginPreset: preset.marginPreset,
      printBackground: preset.printBackground,
      showHeaderFooter: preset.showHeaderFooter,
      headerTitle: baseName,
    });
    return { ok: true, message: t("export.success", { path: savedPath }) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  } finally {
    restoreRenderState();
    if (wasSource) {
      useEditorStore.getState().setMode("source");
    }
  }
}

export async function exportCurrentDocumentHtml(t: TranslateFn): Promise<ExportOutcome> {
  if (!isTauriRuntime()) {
    return { ok: false, message: t("export.desktopOnly") };
  }

  const flush = flushActiveWysiwygEditor(useEditorStore.getState().activeTabId);
  if (!flush.ok) {
    return { ok: false, message: t("editor.syncFlushFailed") };
  }
  const store = useEditorStore.getState();
  const baseName = stripExtension(store.title ?? t("app.untitled"));
  const outputPath = await pickExportFileDialog(
    t("export.htmlTitle"),
    "HTML",
    ["html"],
    `${baseName}.html`,
  );
  if (!outputPath) {
    return { ok: false, message: "" };
  }

  const wasSource = store.mode === "source";
  if (wasSource) {
    store.setMode("wysiwyg");
    await waitForWysiwygMount();
  }

  try {
    await waitForPrintAssetsReady();
    const htmlBody = snapshotCleanRenderedHtml();
    const themeCss = collectActiveThemeCss();

    await exportHtml({
      docPath: store.filePath,
      htmlBody,
      title: baseName,
      themeCss,
      outputPath,
      inlineImages: true,
    });
    return { ok: true, message: t("export.success", { path: outputPath }) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  } finally {
    if (wasSource) {
      useEditorStore.getState().setMode("source");
    }
  }
}

export async function exportCurrentDocumentPandoc(
  format: "docx" | "epub",
  t: TranslateFn,
): Promise<ExportOutcome> {
  if (!isTauriRuntime()) {
    return { ok: false, message: t("export.desktopOnly") };
  }

  const pandocPath = useSettingsStore.getState().pandocPath;
  const info = await detectPandoc(pandocPath);
  if (!info.available) {
    return {
      ok: false,
      message: info.error ?? t("export.pandocMissing"),
    };
  }

  const flush = flushActiveWysiwygEditor(useEditorStore.getState().activeTabId);
  if (!flush.ok) {
    return { ok: false, message: t("editor.syncFlushFailed") };
  }
  let state = useEditorStore.getState();
  if (!state.filePath || state.isDirty) {
    const saved = await saveCurrentDocument(t);
    if (!saved) {
      return { ok: false, message: "" };
    }
    state = useEditorStore.getState();
  }
  if (!state.filePath) {
    return { ok: false, message: t("export.saveFirst") };
  }

  const baseName = stripExtension(state.title ?? t("app.untitled"));
  const filterName = format === "docx" ? "Word Document" : "EPUB Book";
  const outputPath = await pickExportFileDialog(
    format === "docx" ? t("export.docxTitle") : t("export.epubTitle"),
    filterName,
    [format],
    `${baseName}.${format}`,
  );
  if (!outputPath) {
    return { ok: false, message: "" };
  }

  try {
    const out = await exportWithPandoc({
      input: state.filePath,
      output: outputPath,
      format,
      pandocPath,
    });
    return { ok: true, message: t("export.success", { path: out }) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Imports a `.docx`, `.html`, `.epub`, `.rst`, `.tex`, `.org`, `.rtf`, or `.odt` file
 * into a fresh GFM Markdown document tab via Pandoc.
 */
export async function importDocumentWithPandoc(t: TranslateFn): Promise<ExportOutcome> {
  if (!isTauriRuntime()) {
    return { ok: false, message: t("import.desktopOnly") };
  }

  const pandocPath = useSettingsStore.getState().pandocPath;
  const info = await detectPandoc(pandocPath);
  if (!info.available) {
    return {
      ok: false,
      message: info.error ?? t("export.pandocMissing"),
    };
  }

  const inputPath = await pickImportFileDialog(t("import.dialogTitle"), t("import.filterName"));
  if (!inputPath) {
    return { ok: false, message: "" };
  }

  try {
    const imported = await importWithPandoc({ input: inputPath, pandocPath });
    useEditorStore.getState().openImportedDocument(imported.markdown, imported.suggestedTitle);
    return {
      ok: true,
      message: t("import.success", { name: imported.suggestedTitle }),
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
