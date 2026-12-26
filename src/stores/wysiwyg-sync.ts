type WysiwygFlusher = () => void;

interface RegisteredFlusher {
  tabId: string;
  flusher: WysiwygFlusher;
}

let activeRegistration: RegisteredFlusher | null = null;
let isFlushing = false;

/**
 * Registers the mounted WYSIWYG editor's synchronous markdown flusher bound to a
 * specific `tabId`, so pending debounced edits are committed to the exact owning tab
 * before mode switches, tab switches, saves, or window close checks.
 */
export function registerActiveWysiwygFlusher(tabId: string, flusher: WysiwygFlusher): () => void {
  const entry: RegisteredFlusher = { tabId, flusher };
  activeRegistration = entry;
  return () => {
    if (activeRegistration === entry) {
      activeRegistration = null;
    }
  };
}

/**
 * Returns the `tabId` of the currently registered WYSIWYG editor flusher, if any.
 */
export function getRegisteredWysiwygTabId(): string | null {
  return activeRegistration?.tabId ?? null;
}

/**
 * Synchronously flushes any pending Milkdown debounced markdown update into the store.
 * When `expectedTabId` is provided, only flushes if the active WYSIWYG instance belongs
 * to that exact tab, preventing cross-tab stale flushes.
 */
export function flushActiveWysiwygEditor(expectedTabId?: string): void {
  if (!activeRegistration || isFlushing) return;
  if (expectedTabId && activeRegistration.tabId !== expectedTabId) return;

  isFlushing = true;
  try {
    activeRegistration.flusher();
  } catch {
    // Ignore flush errors if the underlying editor view is mid-teardown.
  } finally {
    isFlushing = false;
  }
}
