function flashFootnoteTarget(el: HTMLElement): void {
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("taut-footnote-flash");
  void el.offsetWidth;
  el.classList.add("taut-footnote-flash");
  window.setTimeout(() => {
    el.classList.remove("taut-footnote-flash");
  }, 1200);
}

/**
 * Handles bidirectional GFM footnote clicks inside a ProseMirror container:
 * - clicking `sup[data-type="footnote_reference"]` jumps smoothly to its definition
 * - clicking `dl[data-type="footnote_definition"] > dt` jumps back to its first reference
 * Returns `true` when the click matched a footnote jump target.
 */
export function tryHandleFootnoteClick(
  container: HTMLElement,
  target: Element | null,
  event: MouseEvent,
): boolean {
  const footnoteRef = target?.closest<HTMLElement>('sup[data-type="footnote_reference"]');
  if (footnoteRef) {
    const label = footnoteRef.dataset.label;
    if (label) {
      const defs = Array.from(
        container.querySelectorAll<HTMLElement>('dl[data-type="footnote_definition"]'),
      );
      const matchedDef = defs.find((d) => d.dataset.label === label);
      if (matchedDef) {
        event.preventDefault();
        flashFootnoteTarget(matchedDef);
        return true;
      }
    }
  }

  const footnoteLabel = target?.closest<HTMLElement>('dl[data-type="footnote_definition"] > dt');
  if (footnoteLabel) {
    const label = footnoteLabel.parentElement?.dataset.label;
    if (label) {
      const refs = Array.from(
        container.querySelectorAll<HTMLElement>('sup[data-type="footnote_reference"]'),
      );
      const matchedRef = refs.find((r) => r.dataset.label === label);
      if (matchedRef) {
        event.preventDefault();
        flashFootnoteTarget(matchedRef);
        return true;
      }
    }
  }

  return false;
}
