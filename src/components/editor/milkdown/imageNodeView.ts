import { nodeViewCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import type { NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { resolveAssetUrl, type Platform } from "@/services/asset-url";

export interface ImageProxyOptions {
  getAssetToken: () => string | null;
  getPlatform: () => Platform;
}

/**
 * Registers a ProseMirror NodeView for Markdown `image` nodes that maps relative
 * paths to platform-specific `taut-img` URLs on the rendered <img> element while
 * keeping `node.attrs.src` untouched so Markdown serialization stays clean.
 */
export function createImageProxyPlugin(options: ImageProxyOptions): MilkdownPlugin {
  return (ctx) => async () => {
    await ctx.wait(SchemaReady);

    const viewConstructor: NodeViewConstructor = (initialNode: ProseMirrorNode): NodeView => {
      const img = document.createElement("img");
      img.className = "taut-image";
      img.loading = "lazy";

      const applyAttrs = (node: ProseMirrorNode) => {
        const rawSrc = typeof node.attrs.src === "string" ? node.attrs.src : "";
        const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
        const title = typeof node.attrs.title === "string" ? node.attrs.title : "";

        img.dataset.rawSrc = rawSrc;
        img.src = resolveAssetUrl(rawSrc, options.getAssetToken(), options.getPlatform());
        img.alt = alt;
        if (title) {
          img.title = title;
        } else {
          img.removeAttribute("title");
        }
      };

      applyAttrs(initialNode);

      return {
        dom: img,
        update: (updatedNode) => {
          if (updatedNode.type.name !== "image") {
            return false;
          }
          applyAttrs(updatedNode);
          return true;
        },
      };
    };

    const entry: [string, NodeViewConstructor] = ["image", viewConstructor];

    ctx.update(nodeViewCtx, (prev) => [...prev.filter(([id]) => id !== "image"), entry]);
  };
}
