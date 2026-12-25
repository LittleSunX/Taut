import { prosePluginsCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

const smartPastePluginKey = new PluginKey("taut-smart-paste");

/**
 * Returns a normalized standalone HTTP(S) URL if `raw` is a single clean web URL
 * (no whitespace or newlines), or `null` otherwise.
 */
export function parseStandaloneHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Strips noisy clipboard HTML boilerplate (Word/browser meta/style/script tags,
 * fragment comments, empty Office `<o:p>` wrappers, and zero-width characters)
 * while preserving semantic document structure for ProseMirror paste parsing.
 */
export function cleanPastedHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(
      /<(?:meta|style|script|link|title)\b[^>]*>[\s\S]*?<\/(?:meta|style|script|link|title)>/gi,
      "",
    )
    .replace(/<(?:meta|link)\b[^>]*\/?>/gi, "")
    .replace(/<\/?o:p\b[^>]*>/gi, "")
    .replace(/[\u200B\uFEFF]/g, "");
}

/**
 * Applies smart URL-over-selection paste in WYSIWYG mode:
 * if text is selected outside a code/math/frontmatter block and `plainText` is a
 * standalone HTTP(S) URL, wraps the selection in a `link` mark via one undoable transaction.
 */
export function trySmartPasteUrlOnSelection(view: EditorView, plainText: string): boolean {
  const url = parseStandaloneHttpUrl(plainText);
  if (!url) return false;

  const { state } = view;
  const { from, to, empty, $from } = state.selection;
  if (empty || from === to) return false;

  // Never turn code block / math block / frontmatter text into links.
  if ($from.parent.type.spec.code) return false;

  const linkType = state.schema.marks.link;
  if (!linkType) return false;

  const linkMark = linkType.create({ href: url, title: "" });
  view.dispatch(state.tr.addMark(from, to, linkMark).scrollIntoView());
  return true;
}

export const smartPastePlugin: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(SchemaReady);

  const plugin = new Plugin({
    key: smartPastePluginKey,
    props: {
      transformPastedHTML(html) {
        return cleanPastedHtml(html);
      },
      handlePaste(view, event) {
        const clipboard = event.clipboardData;
        if (!clipboard) return false;

        // Let imagePastePlugin handle binary image pastes first.
        const hasImageFile = Array.from(clipboard.files ?? []).some((f) =>
          f.type.startsWith("image/"),
        );
        if (hasImageFile) return false;

        const plain = clipboard.getData("text/plain");
        if (!plain) return false;

        if (trySmartPasteUrlOnSelection(view, plain)) {
          event.preventDefault();
          return true;
        }
        return false;
      },
    },
  });

  ctx.update(prosePluginsCtx, (prev) => [...prev, plugin]);
};
