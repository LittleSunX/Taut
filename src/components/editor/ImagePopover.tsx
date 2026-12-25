import { Check, FolderOpen, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import {
  isLocalAssetsImageSrc,
  isRelativeAssetSrc,
  parseImageWidthPercent,
  setImageWidthPercent,
  type ImageWidthPreset,
} from "@/services/asset-url";
import { isTauriRuntime } from "@/services/tauri-api";

export interface ImagePopoverTarget {
  pos: number;
  nodeSize: number;
  src: string;
  alt: string;
  title: string;
  anchorRect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
}

export interface ImagePopoverProps {
  target: ImagePopoverTarget | null;
  canRevealLocal: boolean;
  canTrashLocal: boolean;
  onUpdate: (target: ImagePopoverTarget, next: { src: string; alt: string }) => void;
  onRevealLocal: (rawSrc: string) => void;
  onDeleteNode: (target: ImagePopoverTarget) => void;
  onDeleteAndTrash: (target: ImagePopoverTarget) => void;
  onClose: () => void;
}

const WIDTH_PRESETS: { value: ImageWidthPreset; label: string }[] = [
  { value: null, label: "100%" },
  { value: 75, label: "75%" },
  { value: 50, label: "50%" },
  { value: 25, label: "25%" },
];

export function ImagePopover({
  target,
  canRevealLocal,
  canTrashLocal,
  onUpdate,
  onRevealLocal,
  onDeleteNode,
  onDeleteAndTrash,
  onClose,
}: ImagePopoverProps) {
  const { t } = useI18n();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const altInputRef = useRef<HTMLInputElement | null>(null);

  const [editing, setEditing] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [altDraft, setAltDraft] = useState("");
  const [srcDraft, setSrcDraft] = useState("");
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 16, top: 64 });

  const targetAlt = target?.alt ?? "";
  const targetSrc = target?.src ?? "";
  const targetKey = target ? `${target.pos}:${targetSrc}:${targetAlt}` : "";

  useEffect(() => {
    if (!targetKey) {
      setEditing(false);
      setConfirmTrash(false);
      return;
    }
    setEditing(false);
    setConfirmTrash(false);
    setAltDraft(targetAlt);
    setSrcDraft(targetSrc);
  }, [targetAlt, targetKey, targetSrc]);

  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setEditing(false);
        setConfirmTrash(false);
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, target]);

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => {
        altInputRef.current?.focus();
        altInputRef.current?.select();
      });
    }
  }, [editing]);

  useLayoutEffect(() => {
    if (!target) return;
    const el = popoverRef.current;
    const popWidth = el?.offsetWidth || (editing ? 320 : 290);
    const popHeight = el?.offsetHeight || (editing ? 116 : 36);
    const margin = 10;

    let left = target.anchorRect.left;
    if (left + popWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popWidth - margin);
    }
    left = Math.max(margin, left);

    const aboveTop = target.anchorRect.top - popHeight - 8;
    const belowTop = target.anchorRect.bottom + 8;
    const top =
      aboveTop >= 44 ? aboveTop : Math.min(belowTop, window.innerHeight - popHeight - margin);

    setCoords({ left, top });
  }, [confirmTrash, editing, target]);

  if (!target) {
    return null;
  }

  const activeWidth = parseImageWidthPercent(target.src);
  const showReveal = isTauriRuntime() && canRevealLocal && isRelativeAssetSrc(target.src);
  const showTrashOption = isTauriRuntime() && canTrashLocal && isLocalAssetsImageSrc(target.src);

  const preventFocusSteal = (e: React.MouseEvent) => e.preventDefault();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSrc = srcDraft.trim();
    if (!cleanedSrc) return;
    onUpdate(target, { src: cleanedSrc, alt: altDraft });
    setEditing(false);
  };

  return (
    <div
      ref={popoverRef}
      data-taut-image-popover="true"
      role="dialog"
      aria-label={t("image.popoverAria")}
      style={{
        left: coords.left,
        top: coords.top,
        backgroundColor: "var(--taut-bg)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text)",
      }}
      className="taut-no-print fixed z-40 rounded-lg border text-xs shadow-lg"
    >
      {editing ? (
        <form onSubmit={handleSubmit} className="flex w-76 flex-col gap-1.5 p-2.5">
          <input
            ref={altInputRef}
            type="text"
            value={altDraft}
            onChange={(e) => setAltDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                onClose();
              }
            }}
            placeholder={t("image.altPlaceholder")}
            style={{
              backgroundColor: "var(--taut-bg-subtle)",
              borderColor: "var(--taut-border)",
              color: "var(--taut-text)",
            }}
            className="h-7 rounded border px-2 text-xs outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <input
            type="text"
            value={srcDraft}
            onChange={(e) => setSrcDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                onClose();
              }
            }}
            placeholder={t("image.srcPlaceholder")}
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
              disabled={!srcDraft.trim()}
              className="flex h-6 items-center gap-1 rounded bg-blue-600 px-2 text-[11px] font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-45"
            >
              <Check className="h-3 w-3" />
              <span>{t("link.save")}</span>
            </button>
          </div>
        </form>
      ) : confirmTrash ? (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5">
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => onDeleteNode(target)}
            style={{ borderColor: "var(--taut-border)", color: "var(--taut-text)" }}
            className="taut-hover h-6 rounded border px-2 text-[11px]"
          >
            {t("image.deleteNodeOnly")}
          </button>
          <button
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={() => onDeleteAndTrash(target)}
            className="h-6 rounded bg-red-600 px-2 text-[11px] font-medium text-white transition-colors hover:bg-red-700"
          >
            {t("image.deleteAndTrash")}
          </button>
          <button
            type="button"
            aria-label={t("link.cancel")}
            onMouseDown={preventFocusSteal}
            onClick={() => setConfirmTrash(false)}
            style={{ color: "var(--taut-text-muted)" }}
            className="taut-hover flex h-6 w-6 items-center justify-center rounded"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-0.5 px-1.5 py-1">
          {WIDTH_PRESETS.map((preset) => {
            const isSelected = activeWidth === preset.value;
            return (
              <button
                key={preset.label}
                type="button"
                title={t("image.widthPreset", { width: preset.label })}
                onMouseDown={preventFocusSteal}
                onClick={() =>
                  onUpdate(target, {
                    src: setImageWidthPercent(target.src, preset.value),
                    alt: target.alt,
                  })
                }
                style={{
                  backgroundColor: isSelected ? "var(--taut-bg-hover)" : "transparent",
                  color: isSelected ? "var(--taut-accent)" : "var(--taut-text-muted)",
                }}
                className="taut-hover h-6 rounded px-1.5 font-mono text-[11px] font-medium"
              >
                {preset.label}
              </button>
            );
          })}

          <div className="mx-1 h-4 w-px" style={{ backgroundColor: "var(--taut-border)" }} />

          <button
            type="button"
            title={t("image.edit")}
            aria-label={t("image.edit")}
            onMouseDown={preventFocusSteal}
            onClick={() => setEditing(true)}
            style={{ color: "var(--taut-text-muted)" }}
            className="taut-hover flex h-6 w-6 items-center justify-center rounded"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          {showReveal && (
            <button
              type="button"
              title={t("image.reveal")}
              aria-label={t("image.reveal")}
              onMouseDown={preventFocusSteal}
              onClick={() => onRevealLocal(target.src)}
              style={{ color: "var(--taut-text-muted)" }}
              className="taut-hover flex h-6 w-6 items-center justify-center rounded"
            >
              <FolderOpen className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            title={t("image.delete")}
            aria-label={t("image.delete")}
            onMouseDown={preventFocusSteal}
            onClick={() => {
              if (showTrashOption) {
                setConfirmTrash(true);
              } else {
                onDeleteNode(target);
              }
            }}
            style={{ color: "var(--taut-text-muted)" }}
            className="taut-hover flex h-6 w-6 items-center justify-center rounded hover:text-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
