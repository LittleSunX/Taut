import { prosePluginsCtx } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

const imagePasteKey = new PluginKey("taut-image-paste");
const MAX_PASTED_IMAGE_BYTES = 20 * 1024 * 1024;

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/bmp": "bmp",
  "image/svg+xml": "svg",
};

export interface ImagePasteOptions {
  onSaveImage: (bytes: number[], ext: string, alt: string) => Promise<string | null>;
}

export function inferImageExtension(file: Pick<File, "name" | "type">): string | null {
  const fromMime = MIME_TO_EXT[file.type.toLowerCase()];
  if (fromMime) {
    return fromMime;
  }
  const match = /\.([a-zA-Z0-9]+)$/.exec(file.name);
  if (!match) {
    return null;
  }
  const ext = match[1].toLowerCase();
  if (["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg"].includes(ext)) {
    return ext === "jpeg" ? "jpg" : ext;
  }
  return null;
}

function extractImageFiles(fileList: FileList | null | undefined): File[] {
  if (!fileList || fileList.length === 0) {
    return [];
  }
  const result: File[] = [];
  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i];
    if (file && inferImageExtension(file)) {
      result.push(file);
    }
  }
  return result;
}

async function insertImageFiles(
  view: EditorView,
  files: File[],
  onSaveImage: ImagePasteOptions["onSaveImage"],
  dropCoords?: { left: number; top: number },
): Promise<void> {
  const imageType = view.state.schema.nodes.image;
  if (!imageType) return;

  let insertPos = view.state.selection.from;
  if (dropCoords) {
    const resolved = view.posAtCoords(dropCoords);
    if (resolved) {
      insertPos = resolved.pos;
    }
  }

  for (const file of files) {
    if (view.isDestroyed) return;
    if (file.size > MAX_PASTED_IMAGE_BYTES) continue;

    const ext = inferImageExtension(file);
    if (!ext) continue;

    const buffer = await file.arrayBuffer();
    if (view.isDestroyed) return;

    const bytes = Array.from(new Uint8Array(buffer));
    const alt = file.name ? file.name.replace(/\.[^.]+$/, "") : "image";

    const relativePath = await onSaveImage(bytes, ext, alt);
    if (!relativePath || view.isDestroyed) continue;

    const { state } = view;
    const clampedPos = Math.min(insertPos, state.doc.content.size);
    const node = imageType.create({ src: relativePath, alt });
    const tr = state.tr.insert(clampedPos, node);
    view.dispatch(tr);
    insertPos = clampedPos + node.nodeSize;
  }
}

/**
 * Intercepts image paste (Ctrl+V screenshots) and drag-and-drop image files,
 * delegates persistence to Rust `save_pasted_image`, and inserts clean relative
 * Markdown image nodes without polluting source paths.
 */
export function createImagePastePlugin(options: ImagePasteOptions): MilkdownPlugin {
  return (ctx) => () => {
    const plugin = new Plugin({
      key: imagePasteKey,
      props: {
        handlePaste(view, event) {
          const files = extractImageFiles(event.clipboardData?.files);
          if (files.length === 0) {
            return false;
          }
          event.preventDefault();
          void insertImageFiles(view, files, options.onSaveImage);
          return true;
        },
        handleDrop(view, event) {
          const files = extractImageFiles(event.dataTransfer?.files);
          if (files.length === 0) {
            return false;
          }
          event.preventDefault();
          void insertImageFiles(view, files, options.onSaveImage, {
            left: event.clientX,
            top: event.clientY,
          });
          return true;
        },
      },
    });

    ctx.update(prosePluginsCtx, (prev) => [...prev, plugin]);
  };
}
