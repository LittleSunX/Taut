import { nodeViewCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import type { NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import DOMPurify from "dompurify";
import { resolveAssetUrl, resolveSrcset, type Platform } from "@/services/asset-url";

const FORBIDDEN_HTML_TAGS = [
  "script",
  "iframe",
  "object",
  "embed",
  "form",
  "style",
  "meta",
  "link",
  "base",
];

const FORBIDDEN_HTML_ATTRS = [
  "onerror",
  "onload",
  "onclick",
  "onmouseover",
  "onfocus",
  "onblur",
  "onmouseenter",
  "onmouseleave",
];

const BLOCK_HTML_TAG_RE =
  /^\s*<(?:p|div|h[1-6]|table|thead|tbody|tr|details|figure|figcaption|section|article|header|footer|nav|aside|blockquote|ul|ol|dl|hr|pre|center|picture)\b/i;

export interface RawHtmlViewOptions {
  getAssetToken: () => string | null;
  getPlatform: () => Platform;
}

/**
 * Sanitizes raw inline/block HTML embedded inside Markdown documents before
 * rendering into the WebView DOM, preventing XSS -> Tauri IPC escalation.
 */
export function sanitizeRawHtml(rawHtml: string): string {
  return DOMPurify.sanitize(rawHtml, {
    FORBID_TAGS: FORBIDDEN_HTML_TAGS,
    FORBID_ATTR: FORBIDDEN_HTML_ATTRS,
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

function hydrateRawHtmlAssets(
  root: HTMLElement,
  assetToken: string | null,
  platform: Platform,
): void {
  root.querySelectorAll<HTMLImageElement>("img[src]").forEach((img) => {
    const rawSrc = img.getAttribute("src") ?? "";
    img.dataset.rawSrc = rawSrc;
    const resolved = resolveAssetUrl(rawSrc, assetToken, platform);
    if (resolved !== rawSrc) {
      img.setAttribute("src", resolved);
    }
  });

  root.querySelectorAll<HTMLSourceElement>("source[srcset]").forEach((source) => {
    const rawSrcset = source.getAttribute("srcset") ?? "";
    source.dataset.rawSrcset = rawSrcset;
    const resolved = resolveSrcset(rawSrcset, assetToken, platform);
    if (resolved !== rawSrcset) {
      source.setAttribute("srcset", resolved);
    }
  });
}

/**
 * Registers a ProseMirror NodeView for Markdown `html` nodes that renders
 * sanitized HTML, resolves local relative `<img>` / `<source>` paths via
 * `taut-img` without mutating Markdown source, and preserves `node.attrs.value`
 * verbatim for round-trip fidelity.
 */
export function createRawHtmlViewPlugin(options?: RawHtmlViewOptions): MilkdownPlugin {
  return (ctx) => async () => {
    await ctx.wait(SchemaReady);

    const viewConstructor: NodeViewConstructor = (initialNode: ProseMirrorNode): NodeView => {
      const wrapper = document.createElement("span");
      wrapper.className = "taut-raw-html";
      wrapper.dataset.type = "html";
      wrapper.contentEditable = "false";

      const renderNode = (node: ProseMirrorNode) => {
        const rawValue = typeof node.attrs.value === "string" ? node.attrs.value : "";
        wrapper.dataset.value = rawValue;

        const sanitized = sanitizeRawHtml(rawValue).trim();
        if (sanitized.length > 0) {
          wrapper.innerHTML = sanitized;
          wrapper.classList.remove("taut-raw-html-placeholder");
          wrapper.classList.toggle("taut-raw-html-block", BLOCK_HTML_TAG_RE.test(sanitized));
          hydrateRawHtmlAssets(
            wrapper,
            options?.getAssetToken() ?? null,
            options?.getPlatform() ?? "web",
          );
        } else {
          wrapper.textContent = rawValue.startsWith("<!--") ? "<!-- comment -->" : "[HTML]";
          wrapper.classList.remove("taut-raw-html-block");
          wrapper.classList.add("taut-raw-html-placeholder");
        }
      };

      renderNode(initialNode);

      return {
        dom: wrapper,
        update: (updatedNode) => {
          if (updatedNode.type.name !== "html") {
            return false;
          }
          renderNode(updatedNode);
          return true;
        },
        ignoreMutation: () => true,
      };
    };

    const entry: [string, NodeViewConstructor] = ["html", viewConstructor];
    ctx.update(nodeViewCtx, (prev) => [...prev.filter(([id]) => id !== "html"), entry]);
  };
}

export const rawHtmlViewPlugin: MilkdownPlugin = createRawHtmlViewPlugin();
