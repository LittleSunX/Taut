import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { detectPandoc, type PandocInfo } from "@/services/tauri-api";
import { useSettingsStore } from "@/stores/settingsStore";

export function ExportTab() {
  const pandocPath = useSettingsStore((s) => s.pandocPath);
  const setPandocPath = useSettingsStore((s) => s.setPandocPath);
  const { t } = useI18n();

  const [pandocDraft, setPandocDraft] = useState(pandocPath);
  const [pandocInfo, setPandocInfo] = useState<PandocInfo | null>(null);
  const [checkingPandoc, setCheckingPandoc] = useState(false);

  const runPandocCheck = useCallback((targetPath: string) => {
    setCheckingPandoc(true);
    void detectPandoc(targetPath)
      .then(setPandocInfo)
      .finally(() => setCheckingPandoc(false));
  }, []);

  useEffect(() => {
    setPandocDraft(pandocPath);
  }, [pandocPath]);

  useEffect(() => {
    if (!pandocInfo) {
      runPandocCheck(pandocPath);
    }
  }, [pandocInfo, pandocPath, runPandocCheck]);

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="taut-pandoc-path" className="text-sm font-medium">
          {t("settings.pandocPathLabel")}
        </label>
        <p className="text-xs leading-relaxed" style={{ color: "var(--taut-text-muted)" }}>
          {t("settings.pandocPathDesc")}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <input
          id="taut-pandoc-path"
          type="text"
          value={pandocDraft}
          onChange={(e) => setPandocDraft(e.target.value)}
          onBlur={() => void setPandocPath(pandocDraft.trim())}
          placeholder="pandoc"
          style={{
            backgroundColor: "var(--taut-bg)",
            borderColor: "var(--taut-border)",
            color: "var(--taut-text)",
          }}
          className="h-8 flex-1 rounded-md border px-2.5 font-mono text-xs outline-none"
        />
        <button
          type="button"
          disabled={checkingPandoc}
          onClick={() => {
            const trimmed = pandocDraft.trim();
            void setPandocPath(trimmed);
            runPandocCheck(trimmed);
          }}
          style={{ borderColor: "var(--taut-border)" }}
          className="h-8 rounded-md border px-3 text-xs font-medium"
        >
          {checkingPandoc ? t("settings.pandocChecking") : t("settings.pandocDetect")}
        </button>
      </div>

      {pandocInfo && (
        <div
          style={{ color: "var(--taut-text)" }}
          className={`rounded-md border p-3 text-xs ${
            pandocInfo.available
              ? "border-emerald-500/35 bg-emerald-500/10"
              : "border-amber-500/35 bg-amber-500/10"
          }`}
        >
          {pandocInfo.available ? (
            <div>
              {t("settings.pandocAvailable", {
                version: pandocInfo.version ?? "pandoc",
              })}
            </div>
          ) : (
            <div>{pandocInfo.error ?? t("export.pandocMissing")}</div>
          )}
        </div>
      )}
    </div>
  );
}
