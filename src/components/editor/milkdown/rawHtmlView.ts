import { nodeViewCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import type { NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import DOMPurify from "dompurify";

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

/**
 * Registers a ProseMirror NodeView for Markdown `html` nodes that renders
 * sanitized HTML while preserving `node.attrs.value` verbatim for round-trip.
 */
export const rawHtmlViewPlugin: MilkdownPlugin = (ctx) => async () => {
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
      } else {
        wrapper.textContent = rawValue.startsWith("<!--") ? "<!-- comment -->" : "[HTML]";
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
