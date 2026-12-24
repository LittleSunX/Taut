import { useI18n } from "@/i18n/useI18n";
import { useEditorStore } from "@/stores/editorStore";

export function Statusbar() {
  const wordCount = useEditorStore((s) => s.wordCount);
  const lineCount = useEditorStore((s) => s.lineCount);
  const lineEnding = useEditorStore((s) => s.lineEnding);
  const hasBom = useEditorStore((s) => s.hasBom);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const saveError = useEditorStore((s) => s.saveError);
  const mode = useEditorStore((s) => s.mode);
  const setLineEnding = useEditorStore((s) => s.setLineEnding);
  const toggleMode = useEditorStore((s) => s.toggleMode);

  const { t } = useI18n();

  const handleToggleLineEnding = () => {
    setLineEnding(lineEnding === "lf" ? "crlf" : "lf");
  };

  return (
    <footer
      className="flex h-6 shrink-0 select-none items-center justify-between border-t px-3 text-[11px]"
      style={{
        backgroundColor: "var(--taut-bg-subtle)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text-muted)",
      }}
    >
      <div className="flex items-center gap-3">
        <span>{t("status.words", { count: wordCount })}</span>
        <span>{t("status.lines", { count: lineCount })}</span>
        {saveStatus === "saving" && <span className="opacity-75">{t("status.saving")}</span>}
        {saveStatus === "saved" && <span className="opacity-75">{t("status.saved")}</span>}
        {saveStatus === "error" && (
          <span title={saveError ?? undefined} className="text-red-600">
            {t("status.saveError")}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {hasBom && <span className="opacity-70">{t("status.bomIndicator")}</span>}

        <button
          type="button"
          title={t("status.toggleLineEnding")}
          onClick={handleToggleLineEnding}
          className="rounded px-1.5 py-0.5 uppercase transition-colors hover:bg-black/5"
        >
          {lineEnding}
        </button>

        <button
          type="button"
          onClick={toggleMode}
          className="rounded px-1.5 py-0.5 transition-colors hover:bg-black/5"
        >
          {mode === "wysiwyg" ? t("status.modeWysiwyg") : t("status.modeSource")}
        </button>
      </div>
    </footer>
  );
}
