import type { TranslationKey } from "@/i18n";
import { saveCurrentDocument } from "@/services/document-actions";
import {
  detectPandoc,
  exportHtml,
  exportWithPandoc,
  isTauriRuntime,
  pickExportFileDialog,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export interface ExportOutcome {
  ok: boolean;
  message: string;
}

function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, "") || "Untitled";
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

  return `:root {\n${varLines.join("\n")}\n}
.ProseMirror { font-size: var(--taut-editor-font-size, 16px); }
.ProseMirror h1, .ProseMirror h2, .ProseMirror h3 { color: var(--taut-heading); font-weight: 600; }
.ProseMirror h1 { font-size: 2rem; border-bottom: 1px solid var(--taut-border); padding-bottom: 0.35rem; }
.ProseMirror blockquote { border-left: 3px solid var(--taut-blockquote-border); padding-left: 1rem; color: var(--taut-text-muted); }
.ProseMirror code { font-family: var(--taut-font-mono); background: var(--taut-code-bg); padding: 0.15em 0.38em; border-radius: 4px; }
.ProseMirror pre { font-family: var(--taut-font-mono); background: var(--taut-code-bg); border: 1px solid var(--taut-border); border-radius: 8px; padding: 0.9rem 1.1rem; overflow-x: auto; }
.ProseMirror table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
.ProseMirror th, .ProseMirror td { border: 1px solid var(--taut-border); padding: 0.5rem 0.75rem; text-align: left; }
.ProseMirror th { background: var(--taut-bg-subtle); }
.ProseMirror img { max-width: 100%; height: auto; border-radius: 6px; }
.ProseMirror a { color: var(--taut-accent); }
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

function snapshotCleanRenderedHtml(): string {
  const proseMirror = document.querySelector(".taut-editor .ProseMirror");
  if (!proseMirror) {
    const raw = useEditorStore.getState().content;
    const pre = document.createElement("pre");
    pre.textContent = raw;
    return pre.outerHTML;
  }

  const clone = proseMirror.cloneNode(true) as HTMLElement;
  // Remove editor-only interactive chrome before exporting static HTML
  clone
    .querySelectorAll(
      ".taut-code-block-header, .taut-math-block-header, .taut-math-block-editor, .taut-math-inline-input, script",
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

  return clone.innerHTML;
}

async function waitForPrintAssetsReady(): Promise<void> {
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }
  const images = Array.from(document.querySelectorAll<HTMLImageElement>(".taut-editor img"));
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

/**
 * Triggers native system Print / Save-as-PDF dialog after ensuring WYSIWYG
 * rendering, fonts, images, KaTeX, and Mermaid diagrams have settled.
 */
export async function exportPrintToPdf(): Promise<void> {
  const store = useEditorStore.getState();
  const wasSource = store.mode === "source";
  if (wasSource) {
    store.setMode("wysiwyg");
    await new Promise<void>((resolve) => window.setTimeout(resolve, 250));
  }

  await waitForPrintAssetsReady();
  window.print();
}

export async function exportCurrentDocumentHtml(t: TranslateFn): Promise<ExportOutcome> {
  if (!isTauriRuntime()) {
    return { ok: false, message: t("export.desktopOnly") };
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
    await new Promise<void>((resolve) => window.setTimeout(resolve, 250));
  }
  await waitForPrintAssetsReady();

  const htmlBody = snapshotCleanRenderedHtml();
  const themeCss = collectActiveThemeCss();

  try {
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
