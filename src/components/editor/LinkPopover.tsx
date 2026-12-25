import { Check, ExternalLink, Pencil, Unlink, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { ActiveLinkRange } from "./milkdown/linkUtils";

export interface LinkPopoverState {
  range: ActiveLinkRange;
  anchorRect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

export interface LinkPopoverProps {
  state: LinkPopoverState | null;
  onOpenHref: (href: string) => void;
  onSave: (range: ActiveLinkRange, next: { text: string; href: string }) => void;
  onUnlink: (range: ActiveLinkRange) => void;
  onClose: () => void;
}

export function LinkPopover({ state, onOpenHref, onSave, onUnlink, onClose }: LinkPopoverProps) {
  const { t } = useI18n();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const [editing, setEditing] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [hrefDraft, setHrefDraft] = useState("");
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 16, top: 64 });

  const rangeText = state?.range.text ?? "";
  const rangeHref = state?.range.href ?? "";
  const rangeKey = state ? `${state.range.from}:${state.range.to}:${rangeHref}:${rangeText}` : "";

  useEffect(() => {
    if (!rangeKey) {
      setEditing(false);
      return;
    }
    setEditing(false);
    setTextDraft(rangeText);
    setHrefDraft(rangeHref);
  }, [rangeHref, rangeKey, rangeText]);

  useEffect(() => {
    if (!state) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setEditing(false);
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, state]);

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => {
        urlInputRef.current?.focus();
        urlInputRef.current?.select();
      });
    }
  }, [editing]);

  useLayoutEffect(() => {
    if (!state) return;
    const el = popoverRef.current;
    const popWidth = el?.offsetWidth || (editing ? 320 : 280);
    const popHeight = el?.offsetHeight || (editing ? 116 : 34);
    const margin = 10;

    let left = state.anchorRect.left;
    if (left + popWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popWidth - margin);
    }
    left = Math.max(margin, left);

    // Prefer above the link; flip below if too close to the top titlebar.
    const aboveTop = state.anchorRect.top - popHeight - 8;
    const belowTop = state.anchorRect.bottom + 8;
    const top =
      aboveTop >= 44 ? aboveTop : Math.min(belowTop, window.innerHeight - popHeight - margin);

    setCoords({ left, top });
  }, [editing, state]);

  if (!state) {
    return null;
  }

  const preventFocusSteal = (e: React.MouseEvent) => e.preventDefault();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedHref = hrefDraft.trim();
    if (!cleanedHref) return;
    onSave(state.range, { text: textDraft, href: cleanedHref });
    setEditing(false);
  };

  return (
    <div
      ref={popoverRef}
      data-taut-link-popover="true"
      role="dialog"
      aria-label={t("link.popoverAria")}
      style={{
        left: coords.left,
        top: coords.top,
        backgroundColor: "var(--taut-bg)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text)",
      }}
      className="taut-no-print fixed z-40 rounded-lg border text-xs shadow-lg"
    >
      {!editing ? (
        <div className="flex items-center gap-1 px-2 py-1">
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => onOpenHref(state.range.href)}
            title={state.range.href}
            style={{ color: "var(--taut-accent)" }}
            className="max-w-[210px] truncate rounded px-1 py-0.5 font-mono text-[11px] hover:underline"
          >
            {state.range.href}
          </button>

          <div className="mx-0.5 h-3.5 w-px" style={{ backgroundColor: "var(--taut-border)" }} />

          <button
            type="button"
            title={t("link.open")}
            aria-label={t("link.open")}
            onMouseDown={preventFocusSteal}
            onClick={() => onOpenHref(state.range.href)}
            style={{ color: "var(--taut-text-muted)" }}
            className="taut-hover flex h-6 w-6 items-center justify-center rounded"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title={t("link.edit")}
            aria-label={t("link.edit")}
            onMouseDown={preventFocusSteal}
            onClick={() => setEditing(true)}
            style={{ color: "var(--taut-text-muted)" }}
            className="taut-hover flex h-6 w-6 items-center justify-center rounded"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title={t("link.unlink")}
            aria-label={t("link.unlink")}
            onMouseDown={preventFocusSteal}
            onClick={() => onUnlink(state.range)}
            style={{ color: "var(--taut-text-muted)" }}
            className="taut-hover flex h-6 w-6 items-center justify-center rounded hover:text-red-500"
          >
            <Unlink className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex w-76 flex-col gap-1.5 p-2.5">
          <input
            type="text"
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                onClose();
              }
            }}
            placeholder={t("link.textPlaceholder")}
            style={{
              backgroundColor: "var(--taut-bg-subtle)",
              borderColor: "var(--taut-border)",
              color: "var(--taut-text)",
            }}
            className="h-7 rounded border px-2 text-xs outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <input
            ref={urlInputRef}
            type="text"
            value={hrefDraft}
            onChange={(e) => setHrefDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                onClose();
              }
            }}
            placeholder={t("link.urlPlaceholder")}
            style={{
              backgroundColor: "var(--taut-bg-subtle)",
              borderColor: "var(--taut-border)",
              color: "var(--taut-text)",
            }}
            className="h-7 rounded border px-2 font-mono text-[11px] outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <div className="flex items-center justify-end gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              style={{ borderColor: "var(--taut-border)", color: "var(--taut-text-muted)" }}
              className="taut-hover flex h-6 items-center gap-1 rounded border px-2 text-[11px]"
            >
              <X className="h-3 w-3" />
              <span>{t("link.cancel")}</span>
            </button>
            <button
              type="submit"
              disabled={!hrefDraft.trim()}
              className="flex h-6 items-center gap-1 rounded bg-blue-600 px-2 text-[11px] font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-45"
            >
              <Check className="h-3 w-3" />
              <span>{t("link.save")}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
