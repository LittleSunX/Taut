import { AlertTriangle, CheckCircle2, Code2, Image, Info, RefreshCw } from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import { openDocumentFromPath } from "@/services/document-actions";
import type { EditorMode, EditorNotice } from "@/stores/editorStore";

export interface EditorBannersProps {
  notice: EditorNotice | null;
  onDismissNotice: () => void;
  externalConflict: { path: string; mtimeMs: number } | null;
  filePath: string | null;
  onDismissConflict: () => void;
  imageNotice: string | null;
  onDismissImageNotice: () => void;
  showAutoSourceBanner: boolean;
  showLargeDocPrompt: boolean;
  lineCount: number;
  onSwitchMode: (mode: EditorMode) => void;
  onDismissLargeDocBanner: () => void;
}

export function EditorBanners({
  notice,
  onDismissNotice,
  externalConflict,
  filePath,
  onDismissConflict,
  imageNotice,
  onDismissImageNotice,
  showAutoSourceBanner,
  showLargeDocPrompt,
  lineCount,
  onSwitchMode,
  onDismissLargeDocBanner,
}: EditorBannersProps) {
  const { t } = useI18n();

  return (
    <>
      {notice && (
        <div
          style={{ color: "var(--taut-text)" }}
          className={`taut-no-print flex shrink-0 items-center justify-between gap-3 border-b px-4 py-1.5 text-xs ${
            notice.kind === "error"
              ? "border-red-500/35 bg-red-500/10"
              : notice.kind === "success"
                ? "border-emerald-500/35 bg-emerald-500/10"
                : "border-blue-500/35 bg-blue-500/10"
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            {notice.kind === "error" ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-500" />
            ) : notice.kind === "success" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            ) : (
              <Info className="h-3.5 w-3.5 shrink-0 text-blue-500" />
            )}
            <span className="truncate" title={notice.text}>
              {notice.text}
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissNotice}
            className="shrink-0 rounded px-1.5 py-0.5 taut-hover"
          >
            {t("settings.close")}
          </button>
        </div>
      )}

      {externalConflict && filePath && (
        <div
          style={{ color: "var(--taut-text)" }}
          className="taut-no-print flex shrink-0 items-center justify-between gap-3 border-b border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>{t("conflict.externalModified")}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onDismissConflict();
                void openDocumentFromPath(filePath, { forceReload: true });
              }}
              className="flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 font-medium text-white transition-colors hover:bg-amber-700"
            >
              <RefreshCw className="h-3 w-3" />
              <span>{t("conflict.reload")}</span>
            </button>
            <button
              type="button"
              onClick={onDismissConflict}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover rounded border px-2.5 py-1 font-medium transition-colors"
            >
              {t("conflict.keepCurrent")}
            </button>
          </div>
        </div>
      )}

      {imageNotice && (
        <div
          style={{ color: "var(--taut-text)" }}
          className="taut-no-print flex shrink-0 items-center justify-between gap-3 border-b border-amber-500/35 bg-amber-500/10 px-4 py-1.5 text-xs"
        >
          <div className="flex items-center gap-2">
            <Image className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>{imageNotice}</span>
          </div>
          <button
            type="button"
            onClick={onDismissImageNotice}
            className="taut-hover rounded px-1.5 py-0.5"
          >
            {t("settings.close")}
          </button>
        </div>
      )}

      {showAutoSourceBanner && (
        <div
          style={{ color: "var(--taut-text)" }}
          className="taut-no-print flex shrink-0 items-center justify-between gap-3 border-b border-blue-500/35 bg-blue-500/10 px-4 py-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <Code2 className="h-3.5 w-3.5 shrink-0 text-blue-500" />
            <span>{t("editor.largeFileAutoSource", { lines: lineCount })}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onSwitchMode("wysiwyg")}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover rounded border px-2.5 py-1 font-medium"
            >
              {t("editor.switchToWysiwyg")}
            </button>
            <button
              type="button"
              onClick={onDismissLargeDocBanner}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover rounded border px-2 py-1"
            >
              {t("settings.close")}
            </button>
          </div>
        </div>
      )}

      {showLargeDocPrompt && (
        <div
          style={{ color: "var(--taut-text)" }}
          className="taut-no-print flex shrink-0 items-center justify-between gap-3 border-b border-blue-500/35 bg-blue-500/10 px-4 py-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <Code2 className="h-3.5 w-3.5 shrink-0 text-blue-500" />
            <span>{t("editor.largeFileHint", { lines: lineCount })}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onSwitchMode("source")}
              className="rounded bg-blue-600 px-2.5 py-1 font-medium text-white transition-colors hover:bg-blue-700"
            >
              {t("editor.switchToSource")}
            </button>
            <button
              type="button"
              onClick={onDismissLargeDocBanner}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover rounded border px-2 py-1"
            >
              {t("settings.close")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
