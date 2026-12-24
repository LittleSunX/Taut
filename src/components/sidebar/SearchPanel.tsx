import { CaseSensitive, FileText, FolderOpen, Regex, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { openWorkspaceWithDialog } from "@/services/document-actions";
import { searchWorkspace, type SearchMatch } from "@/services/tauri-api";
import { useWorkspaceStore } from "@/stores/workspaceStore";

export interface SearchPanelProps {
  onSelectMatch: (path: string, line: number) => void;
}

export function SearchPanel({ onSelectMatch }: SearchPanelProps) {
  const rootPath = useWorkspaceStore((s) => s.rootPath);
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [loading, setLoading] = useState(false);
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [meta, setMeta] = useState<{
    elapsedMs: number;
    scannedFiles: number;
    truncated: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!rootPath || !query.trim()) {
      setMatches([]);
      setMeta(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void searchWorkspace(rootPath, query, caseSensitive, useRegex)
        .then((res) => {
          if (cancelled) return;
          setMatches(res.matches);
          setMeta({
            elapsedMs: res.elapsedMs,
            scannedFiles: res.scannedFiles,
            truncated: res.truncated,
          });
          setError(null);
        })
        .catch((err) => {
          if (cancelled) return;
          setMatches([]);
          setMeta(null);
          setError(err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [caseSensitive, query, rootPath, useRegex]);

  const groupedMatches = useMemo(() => {
    const map = new Map<string, { fileName: string; relativePath: string; items: SearchMatch[] }>();
    for (const item of matches) {
      const existing = map.get(item.path);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.path, {
          fileName: item.fileName,
          relativePath: item.relativePath,
          items: [item],
        });
      }
    }
    return Array.from(map.entries());
  }, [matches]);

  if (!rootPath) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
        <Search className="h-8 w-8 opacity-35" />
        <p className="text-xs leading-relaxed opacity-75">{t("search.noWorkspaceHint")}</p>
        <button
          type="button"
          onClick={() => void openWorkspaceWithDialog(t)}
          className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors"
          style={{
            borderColor: "var(--taut-border)",
            color: "var(--taut-text)",
          }}
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span>{t("sidebar.openFolder")}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b p-2.5" style={{ borderColor: "var(--taut-border)" }}>
        <div className="flex items-center gap-1">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search.placeholder")}
            style={{
              backgroundColor: "var(--taut-bg)",
              borderColor: error ? "#dc2626" : "var(--taut-border)",
              color: "var(--taut-text)",
            }}
            className="h-7 min-w-0 flex-1 rounded border px-2 text-xs outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <button
            type="button"
            title={t("find.caseSensitive")}
            aria-pressed={caseSensitive}
            onClick={() => setCaseSensitive((v) => !v)}
            style={{
              backgroundColor: caseSensitive ? "var(--taut-bg-hover)" : "transparent",
              color: caseSensitive ? "var(--taut-accent)" : "var(--taut-text-muted)",
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded"
          >
            <CaseSensitive className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t("find.useRegex")}
            aria-pressed={useRegex}
            onClick={() => setUseRegex((v) => !v)}
            style={{
              backgroundColor: useRegex ? "var(--taut-bg-hover)" : "transparent",
              color: useRegex ? "var(--taut-accent)" : "var(--taut-text-muted)",
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded"
          >
            <Regex className="h-3.5 w-3.5" />
          </button>
        </div>

        {error && <div className="text-[11px] text-red-600">{error}</div>}
        {!error && meta && (
          <div className="flex items-center justify-between text-[11px] opacity-70">
            <span>
              {t("search.summary", {
                count: matches.length,
                files: groupedMatches.length,
              })}
              {meta.truncated ? "+" : ""}
            </span>
            <span>{meta.elapsedMs} ms</span>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {loading && query.trim() && (
          <div className="px-3 py-4 text-center text-xs opacity-60">{t("search.searching")}</div>
        )}
        {!loading && query.trim() && matches.length === 0 && !error && (
          <div className="px-3 py-6 text-center text-xs opacity-60">{t("find.noResults")}</div>
        )}

        {groupedMatches.map(([filePath, group]) => (
          <div key={filePath} className="mb-2">
            <div
              className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold"
              style={{ color: "var(--taut-text)" }}
              title={group.relativePath}
            >
              <FileText className="h-3 w-3 shrink-0 opacity-65" />
              <span className="truncate">{group.fileName}</span>
              <span className="ml-auto shrink-0 opacity-50">{group.items.length}</span>
            </div>

            {group.items.map((item, idx) => {
              const before = item.lineText.slice(0, item.column);
              const matched = item.lineText.slice(item.column, item.column + item.matchLen);
              const after = item.lineText.slice(item.column + item.matchLen);
              return (
                <button
                  key={`${item.line}-${item.column}-${idx}`}
                  type="button"
                  onClick={() => onSelectMatch(item.path, item.line)}
                  className="flex w-full items-baseline gap-2 px-3 py-1 text-left text-[11px] transition-colors hover:bg-black/5"
                  style={{ color: "var(--taut-text-muted)" }}
                >
                  <span className="w-7 shrink-0 font-mono text-[10px] opacity-55">{item.line}</span>
                  <span className="truncate font-mono">
                    {before}
                    <mark
                      className="rounded px-0.5 font-semibold"
                      style={{
                        backgroundColor: "rgba(37, 99, 235, 0.18)",
                        color: "var(--taut-text)",
                      }}
                    >
                      {matched}
                    </mark>
                    {after}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
