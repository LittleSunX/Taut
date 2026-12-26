type WysiwygFlusher = () => void;

export interface FlushResult {
  ok: boolean;
  flushed: boolean;
  usedFallback: boolean;
  error?: string;
}

interface RegisteredFlusher {
  tabId: string;
  flusher: WysiwygFlusher;
  fallbackFlusher?: WysiwygFlusher;
}

let activeRegistration: RegisteredFlusher | null = null;
let isFlushing = false;

function formatFlushError(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === "string" && err.trim().length > 0) return err;
  return "Unknown editor synchronization error";
}

/**
 * Registers the mounted WYSIWYG editor's synchronous markdown flusher bound to a
 * specific `tabId`, with an optional fallback direct-serialization flusher used if the
 * primary listener flush throws.
 */
export function registerActiveWysiwygFlusher(
  tabId: string,
  flusher: WysiwygFlusher,
  fallbackFlusher?: WysiwygFlusher,
): () => void {
  const entry: RegisteredFlusher = { tabId, flusher, fallbackFlusher };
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
 *
 * Returns a structured `FlushResult` instead of swallowing failures so callers can
 * transparently recover via fallback serialization or safely abort destructive transitions
 * (save, close, mode/tab switch) rather than silently losing edits.
 */
export function flushActiveWysiwygEditor(expectedTabId?: string): FlushResult {
  if (!activeRegistration || isFlushing) {
    return { ok: true, flushed: false, usedFallback: false };
  }
  if (expectedTabId && activeRegistration.tabId !== expectedTabId) {
    return { ok: true, flushed: false, usedFallback: false };
  }

  const registration = activeRegistration;
  isFlushing = true;
  try {
    try {
      registration.flusher();
      return { ok: true, flushed: true, usedFallback: false };
    } catch (primaryErr) {
      if (registration.fallbackFlusher) {
        try {
          registration.fallbackFlusher();
          return { ok: true, flushed: true, usedFallback: true };
        } catch (fallbackErr) {
          return {
            ok: false,
            flushed: false,
            usedFallback: true,
            error: formatFlushError(fallbackErr),
          };
        }
      }
      return {
        ok: false,
        flushed: false,
        usedFallback: false,
        error: formatFlushError(primaryErr),
      };
    }
  } finally {
    isFlushing = false;
  }
}
