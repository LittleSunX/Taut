import type { Extension } from "@codemirror/state";
import type { Decoration as CmDecoration } from "@codemirror/view";

export interface EmbeddedSearchHighlightRange {
  from: number;
  to: number;
  active: boolean;
}

export interface LanguageOption {
  value: string;
  label: string;
}

export const CODE_BLOCK_LANGUAGES: readonly LanguageOption[] = [
  { value: "", label: "Plain Text" },
  { value: "typescript", label: "TypeScript" },
  { value: "javascript", label: "JavaScript" },
  { value: "rust", label: "Rust" },
  { value: "python", label: "Python" },
  { value: "json", label: "JSON" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "sql", label: "SQL" },
  { value: "yaml", label: "YAML" },
  { value: "markdown", label: "Markdown" },
  { value: "mermaid", label: "Mermaid" },
  { value: "bash", label: "Bash" },
] as const;

export function normalizeLanguageAlias(lang: string): string {
  const lower = lang.trim().toLowerCase();
  const aliases: Record<string, string> = {
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    rs: "rust",
    py: "python",
    yml: "yaml",
    md: "markdown",
    sh: "bash",
    shell: "bash",
    zsh: "bash",
  };
  return aliases[lower] ?? lower;
}

/**
 * Dynamically imports only the requested CodeMirror 6 language grammar so
 * unused language parsers never impact startup bundle size.
 */
export async function loadCodeMirrorLanguage(language: string): Promise<Extension[]> {
  const normalized = normalizeLanguageAlias(language);
  switch (normalized) {
    case "typescript": {
      const { javascript } = await import("@codemirror/lang-javascript");
      return [javascript({ typescript: true, jsx: true })];
    }
    case "javascript": {
      const { javascript } = await import("@codemirror/lang-javascript");
      return [javascript({ jsx: true })];
    }
    case "rust": {
      const { rust } = await import("@codemirror/lang-rust");
      return [rust()];
    }
    case "python": {
      const { python } = await import("@codemirror/lang-python");
      return [python()];
    }
    case "json": {
      const { json } = await import("@codemirror/lang-json");
      return [json()];
    }
    case "html": {
      const { html } = await import("@codemirror/lang-html");
      return [html()];
    }
    case "css": {
      const { css } = await import("@codemirror/lang-css");
      return [css()];
    }
    case "sql": {
      const { sql } = await import("@codemirror/lang-sql");
      return [sql()];
    }
    case "yaml": {
      const { yaml } = await import("@codemirror/lang-yaml");
      return [yaml()];
    }
    case "markdown": {
      const { markdown } = await import("@codemirror/lang-markdown");
      return [markdown()];
    }
    default:
      return [];
  }
}

export async function createEmbeddedCodeMirror(options: {
  parent: HTMLElement;
  initialCode: string;
  language: string;
  onChange: (nextCode: string) => void;
}) {
  const [
    { Compartment, EditorState, RangeSetBuilder, StateEffect, StateField },
    { Decoration, EditorView, drawSelection, keymap },
    { defaultKeymap, history, historyKeymap, indentWithTab },
    { HighlightStyle, syntaxHighlighting },
    { tags },
    langExt,
  ] = await Promise.all([
    import("@codemirror/state"),
    import("@codemirror/view"),
    import("@codemirror/commands"),
    import("@codemirror/language"),
    import("@lezer/highlight"),
    loadCodeMirrorLanguage(options.language),
  ]);

  const languageCompartment = new Compartment();
  const setSearchHighlightsEffect = StateEffect.define<EmbeddedSearchHighlightRange[]>();
  const searchMatchMark = Decoration.mark({ class: "cm-taut-search-match" });
  const searchActiveMatchMark = Decoration.mark({
    class: "cm-taut-search-match cm-taut-search-match-active",
  });

  const searchHighlightField = StateField.define({
    create() {
      return Decoration.none;
    },
    update(decorations, tr) {
      let next = tr.docChanged ? decorations.map(tr.changes) : decorations;
      for (const effect of tr.effects) {
        if (effect.is(setSearchHighlightsEffect)) {
          const ranges = effect.value;
          if (ranges.length === 0) {
            next = Decoration.none;
            continue;
          }
          const docLen = tr.state.doc.length;
          const sorted = [...ranges].sort((a, b) => a.from - b.from || a.to - b.to);
          const builder = new RangeSetBuilder<CmDecoration>();
          for (const range of sorted) {
            const from = Math.max(0, Math.min(range.from, docLen));
            const to = Math.max(from, Math.min(range.to, docLen));
            if (to > from) {
              builder.add(from, to, range.active ? searchActiveMatchMark : searchMatchMark);
            }
          }
          next = builder.finish();
        }
      }
      return next;
    },
    provide: (field) => EditorView.decorations.from(field),
  });

  const highlight = HighlightStyle.define([
    { tag: tags.keyword, color: "var(--taut-syn-keyword, #cf222e)" },
    { tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: "var(--taut-text)" },
    {
      tag: [tags.function(tags.variableName), tags.labelName],
      color: "var(--taut-syn-fn, #8250df)",
    },
    {
      tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)],
      color: "var(--taut-syn-const, #0550ae)",
    },
    { tag: [tags.typeName, tags.className, tags.number], color: "var(--taut-syn-type, #0550ae)" },
    { tag: [tags.string, tags.inserted], color: "var(--taut-syn-string, #0a3069)" },
    { tag: tags.comment, color: "var(--taut-syn-comment, #6e7781)", fontStyle: "italic" },
    { tag: tags.operator, color: "var(--taut-syn-keyword, #cf222e)" },
  ]);

  const theme = EditorView.theme({
    "&": {
      backgroundColor: "transparent",
      color: "var(--taut-text)",
      fontFamily: "var(--taut-font-mono)",
      fontSize: "0.88rem",
    },
    ".cm-scroller": {
      lineHeight: "1.6",
      overflowX: "auto",
    },
    ".cm-content": {
      padding: "10px 14px",
      caretColor: "var(--taut-accent)",
    },
    "&.cm-focused": {
      outline: "none",
    },
  });

  const view = new EditorView({
    state: EditorState.create({
      doc: options.initialCode,
      extensions: [
        history(),
        drawSelection(),
        searchHighlightField,
        syntaxHighlighting(highlight),
        theme,
        languageCompartment.of(langExt),
        keymap.of([
          indentWithTab,
          ...defaultKeymap.filter(
            (binding) =>
              binding.key !== "Mod-/" && binding.key !== "Shift-Mod-k" && binding.key !== "Mod-i",
          ),
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            options.onChange(update.state.doc.toString());
          }
        }),
      ],
    }),
    parent: options.parent,
  });

  return {
    view,
    setCode(nextCode: string) {
      const current = view.state.doc.toString();
      if (nextCode !== current) {
        view.dispatch({ changes: { from: 0, to: current.length, insert: nextCode } });
      }
    },
    setSearchHighlights(ranges: EmbeddedSearchHighlightRange[]) {
      view.dispatch({ effects: setSearchHighlightsEffect.of(ranges) });
    },
    async setLanguage(nextLang: string) {
      const ext = await loadCodeMirrorLanguage(nextLang);
      view.dispatch({ effects: languageCompartment.reconfigure(ext) });
    },
    destroy() {
      view.destroy();
    },
  };
}
