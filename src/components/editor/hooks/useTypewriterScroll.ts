import { useEffect, type RefObject } from "react";

/**
 * Gently centers the active caret line vertically inside the scroll container
 * whenever Typewriter Mode is enabled.
 */
export function useTypewriterScroll(
  enabled: boolean,
  containerRef: RefObject<HTMLDivElement | null>,
  scrollContainerRef?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!enabled) return;
    const container = containerRef.current;
    const scroller = scrollContainerRef?.current;
    if (!container || !scroller) return;

    const centerCaret = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !container.contains(sel.anchorNode)) {
        return;
      }
      const range = sel.getRangeAt(0).cloneRange();
      range.collapse(true);
      const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
      if (!rect || (rect.top === 0 && rect.height === 0)) {
        return;
      }
      const scrollerRect = scroller.getBoundingClientRect();
      const targetCenter = scrollerRect.top + scrollerRect.height / 2;
      const delta = rect.top - targetCenter;
      if (Math.abs(delta) > 16) {
        scroller.scrollTo({
          top: scroller.scrollTop + delta,
          behavior: "smooth",
        });
      }
    };

    container.addEventListener("keyup", centerCaret);
    container.addEventListener("mouseup", centerCaret);
    return () => {
      container.removeEventListener("keyup", centerCaret);
      container.removeEventListener("mouseup", centerCaret);
    };
  }, [containerRef, enabled, scrollContainerRef]);
}
