import { CaseSensitive, ChevronDown, ChevronUp, Regex, Replace, ReplaceAll, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import {
  findTextMatches,
  replaceAllMatches,
  replaceMatchAt,
  type TextMatch,
} from "@/utils/text-search";

export interface FindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  content: string;
  onClose: () => void;
  onToggleReplace: () => void;
  onNavigateMatch: (match: TextMatch) => void;
  onApplyContent: (nextContent: string) => void;
}

export function FindReplaceBar({
  open,
  showReplace,
  content,
  onClose,
  onToggleReplace,
  onNavigateMatch,
  onApplyContent,
}: FindReplaceBarProps) {
  const { t } = useI18n();
  const findInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  // Debounce search query on large documents (>100KB) so typing in Find stays 60fps.
  useEffect(() => {
    if (!open || !query) {
      setDebouncedQuery(query);
      return;
    }
    if (content.length <= 100_000) {
      setDebouncedQuery(query);
      return;
    }
    const timer = window.setTimeout(() => setDebouncedQuery(query), 120);
    return () => window.clearTimeout(timer);
  }, [content.length, open, query]);

  const result = useMemo(() => {
    if (!open || !debouncedQuery) {
      return { matches: [], truncated: false, error: null };
    }
    return findTextMatches(content, debouncedQuery, { caseSensitive, useRegex });
  }, [open, content, debouncedQuery, caseSensitive, useRegex]);

  const safeIndex = result.matches.length > 0 ? Math.min(activeIdx, result.matches.length - 1) : 0;

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      });
    }
  }, [open, showReplace]);

  useEffect(() => {
    if (!open || result.matches.length === 0) return;
    const target = result.matches[safeIndex];
    if (target) {
      onNavigateMatch(target);
    }
  }, [open, safeIndex, result.matches, onNavigateMatch]);

  if (!open) {
    return null;
  }

  const stepMatch = (delta: number) => {
    if (result.matches.length === 0) return;
    const next = (safeIndex + delta + result.matches.length) % result.matches.length;
    setActiveIdx(next);
  };

  const handleReplaceCurrent = () => {
    const target = result.matches[safeIndex];
    if (!target || !debouncedQuery) return;
    const nextContent = replaceMatchAt(content, target, replacement, debouncedQuery, {
      caseSensitive,
      useRegex,
    });
    onApplyContent(nextContent);
  };

  const handleReplaceAll = () => {
    if (!debouncedQuery) return;
    const res = replaceAllMatches(content, debouncedQuery, replacement, {
      caseSensitive,
      useRegex,
    });
    if (res.count > 0) {
      onApplyContent(res.nextContent);
      setActiveIdx(0);
    }
  };

  return (
    <div
      role="region"
      aria-label={t("find.ariaLabel")}
      style={{
        backgroundColor: "var(--taut-bg-subtle)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text)",
      }}
      className="taut-no-print shrink-0 border-b px-4 py-2 text-xs"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title={t("find.toggleReplace")}
            onClick={onToggleReplace}
            className="taut-hover flex h-7 w-7 items-center justify-center rounded transition-colors"
            style={{
              backgroundColor: showReplace ? "var(--taut-bg-hover)" : "transparent",
              color: "var(--taut-text-muted)",
            }}
          >
            <Replace className="h-3.5 w-3.5" />
          </button>

          <input
            ref={findInputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "Enter") {
                e.preventDefault();
                stepMatch(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder={t("find.placeholder")}
            style={{
              backgroundColor: "var(--taut-bg)",
              borderColor: result.error ? "#dc2626" : "var(--taut-border)",
              color: "var(--taut-text)",
            }}
            className="h-7 flex-1 rounded border px-2.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/30"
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
            className="flex h-7 w-7 items-center justify-center rounded border border-transparent"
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
            className="flex h-7 w-7 items-center justify-center rounded border border-transparent"
          >
            <Regex className="h-3.5 w-3.5" />
          </button>

          <span
            className="min-w-16 text-center text-[11px]"
            style={{ color: result.error ? "#dc2626" : "var(--taut-text-muted)" }}
          >
            {result.error
              ? t("find.invalidRegex")
              : !debouncedQuery
                ? ""
                : result.matches.length === 0
                  ? t("find.noResults")
                  : `${safeIndex + 1} / ${result.matches.length}${result.truncated ? "+" : ""}`}
          </span>

          <button
            type="button"
            title={t("find.previous")}
            disabled={result.matches.length === 0}
            onClick={() => stepMatch(-1)}
            className="taut-hover flex h-7 w-7 items-center justify-center rounded disabled:opacity-35"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t("find.next")}
            disabled={result.matches.length === 0}
            onClick={() => stepMatch(1)}
            className="taut-hover flex h-7 w-7 items-center justify-center rounded disabled:opacity-35"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t("settings.close")}
            aria-label={t("settings.close")}
            onClick={onClose}
            className="taut-hover flex h-7 w-7 items-center justify-center rounded"
            style={{ color: "var(--taut-text-muted)" }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {showReplace && (
          <div className="flex items-center gap-1.5 pl-8.5">
            <input
              type="text"
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  onClose();
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  handleReplaceCurrent();
                }
              }}
              placeholder={t("find.replacePlaceholder")}
              style={{
                backgroundColor: "var(--taut-bg)",
                borderColor: "var(--taut-border)",
                color: "var(--taut-text)",
              }}
              className="h-7 flex-1 rounded border px-2.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <button
              type="button"
              disabled={result.matches.length === 0}
              onClick={handleReplaceCurrent}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover flex h-7 items-center gap-1 rounded border px-2.5 text-xs disabled:opacity-40"
            >
              <Replace className="h-3 w-3" />
              <span>{t("find.replace")}</span>
            </button>
            <button
              type="button"
              disabled={result.matches.length === 0}
              onClick={handleReplaceAll}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover flex h-7 items-center gap-1 rounded border px-2.5 text-xs disabled:opacity-40"
            >
              <ReplaceAll className="h-3 w-3" />
              <span>{t("find.replaceAll")}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
