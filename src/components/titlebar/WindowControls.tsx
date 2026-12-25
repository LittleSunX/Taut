import { AlignCenterVertical, Code2, Copy, Focus, Minus, Square, X } from "lucide-react";
import { formatShortcut } from "@/constants/shortcuts";
import { useI18n } from "@/i18n/useI18n";
import type { EditorMode } from "@/stores/editorStore";

export interface WindowControlsProps {
  isMac: boolean;
  isMaximized: boolean;
  focusMode: boolean;
  typewriterMode: boolean;
  mode: EditorMode;
  onToggleFocusMode: () => void;
  onToggleTypewriterMode: () => void;
  onToggleMode: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export function WindowControls({
  isMac,
  isMaximized,
  focusMode,
  typewriterMode,
  mode,
  onToggleFocusMode,
  onToggleTypewriterMode,
  onToggleMode,
  onMinimize,
  onToggleMaximize,
  onClose,
}: WindowControlsProps) {
  const { t } = useI18n();
  const sourceShortcut = formatShortcut("sourceMode", isMac);

  return (
    <div className="flex h-full shrink-0 items-center">
      <button
        type="button"
        title={t("titlebar.focusMode")}
        aria-label={t("titlebar.focusMode")}
        aria-pressed={focusMode}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggleFocusMode}
        className={`flex h-7 w-7 items-center justify-center rounded transition-colors taut-hover ${
          focusMode ? "text-blue-600" : ""
        }`}
      >
        <Focus className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        title={t("titlebar.typewriterMode")}
        aria-label={t("titlebar.typewriterMode")}
        aria-pressed={typewriterMode}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggleTypewriterMode}
        className={`flex h-7 w-7 items-center justify-center rounded transition-colors taut-hover ${
          typewriterMode ? "text-blue-600" : ""
        }`}
      >
        <AlignCenterVertical className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        title={t("titlebar.toggleSourceMode", { shortcut: sourceShortcut })}
        aria-label={t("titlebar.toggleSourceMode", { shortcut: sourceShortcut })}
        aria-pressed={mode === "source"}
        onClick={onToggleMode}
        className={`mr-1 flex h-7 w-7 items-center justify-center rounded transition-colors taut-hover ${
          mode === "source" ? "text-blue-600" : ""
        }`}
      >
        <Code2 className="h-3.5 w-3.5" />
      </button>

      {!isMac && (
        <div
          className="flex h-full items-center border-l pl-0.5"
          style={{ borderColor: "var(--taut-border)" }}
        >
          <button
            type="button"
            aria-label={t("titlebar.minimize")}
            onClick={onMinimize}
            className="flex h-full w-10 items-center justify-center transition-colors taut-hover"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={isMaximized ? t("titlebar.restore") : t("titlebar.maximize")}
            onClick={onToggleMaximize}
            className="flex h-full w-10 items-center justify-center transition-colors taut-hover"
          >
            {isMaximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
          </button>
          <button
            type="button"
            aria-label={t("titlebar.close")}
            onClick={onClose}
            className="flex h-full w-10 items-center justify-center transition-colors hover:bg-red-500 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
