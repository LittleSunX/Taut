type WysiwygFlusher = () => void;

let activeFlusher: WysiwygFlusher | null = null;

/**
 * Registers the mounted WYSIWYG editor's synchronous markdown flusher so pending
 * debounced edits are committed to `editorStore` before mode switches, tab switches,
 * saves, or window close checks.
 */
export function registerActiveWysiwygFlusher(flusher: WysiwygFlusher): () => void {
  activeFlusher = flusher;
  return () => {
    if (activeFlusher === flusher) {
      activeFlusher = null;
    }
  };
}

/**
 * Synchronously flushes any pending Milkdown debounced markdown update into the store.
 */
export function flushActiveWysiwygEditor(): void {
  if (!activeFlusher) return;
  try {
    activeFlusher();
  } catch {
    // Ignore flush errors if the underlying editor view is mid-teardown.
  }
}
