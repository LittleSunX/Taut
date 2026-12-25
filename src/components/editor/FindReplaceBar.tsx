import {
  CaseSensitive,
  ChevronDown,
  ChevronUp,
  Regex,
  Replace,
  ReplaceAll,
  WholeWord,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { findTextMatches, type FindOptions, type TextMatch } from "@/utils/text-search";
import type { SearchMatchSummary } from "./milkdown/searchHighlightPlugin";

export interface ActiveSearchPayload extends FindOptions {
  query: string;
  activeIndex: number;
  matches: TextMatch[];
  scrollToActive: boolean;
}

export interface FindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  mode: "wysiwyg" | "source";
  content: string;
  wysiwygSummary: SearchMatchSummary | null;
  onClose: () => void;
  onToggleReplace: () => void;
  onSearchChange: (payload: ActiveSearchPayload | null) => void;
  onReplaceCurrent: (
    replacement: string,
    options: FindOptions & { query: string; match?: TextMatch },
  ) => void;
  onReplaceAll: (replacement: string, options: FindOptions & { query: string }) => void;
}

export function FindReplaceBar({
  open,
  showReplace,
  mode,
  content,
  wysiwygSummary,
  onClose,
  onToggleReplace,
  onSearchChange,
  onReplaceCurrent,
  onReplaceAll,
}: FindReplaceBarProps) {
  const { t } = useI18n();
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const lastNavKeyRef = useRef("");

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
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

  const sourceResult = useMemo(() => {
    if (!open || mode !== "source" || !debouncedQuery) {
      return { matches: [] as TextMatch[], truncated: false, error: null as string | null };
    }
    return findTextMatches(content, debouncedQuery, { caseSensitive, wholeWord, useRegex });
  }, [open, mode, content, debouncedQuery, caseSensitive, wholeWord, useRegex]);

  const totalCount =
    mode === "wysiwyg" ? (wysiwygSummary?.count ?? 0) : sourceResult.matches.length;
  const truncated =
    mode === "wysiwyg" ? (wysiwygSummary?.truncated ?? false) : sourceResult.truncated;
  const searchError = mode === "wysiwyg" ? (wysiwygSummary?.error ?? null) : sourceResult.error;
  const safeIndex = totalCount > 0 ? Math.min(activeIdx, totalCount - 1) : 0;

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      });
    }
  }, [open, showReplace]);

  useEffect(() => {
    if (!open || !debouncedQuery) {
      lastNavKeyRef.current = "";
      onSearchChange(null);
      return;
    }

    const navKey = `${mode}|${debouncedQuery}|${caseSensitive}|${wholeWord}|${useRegex}|${safeIndex}`;
    const scrollToActive = navKey !== lastNavKeyRef.current;
    lastNavKeyRef.current = navKey;

    onSearchChange({
      query: debouncedQuery,
      caseSensitive,
      wholeWord,
      useRegex,
      activeIndex: safeIndex,
      matches: sourceResult.matches,
      scrollToActive,
    });
  }, [
    open,
    mode,
    debouncedQuery,
    caseSensitive,
    wholeWord,
    useRegex,
    safeIndex,
    sourceResult.matches,
    content,
    onSearchChange,
  ]);

  useEffect(() => {
    if (!open) return;
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => window.removeEventListener("keydown", handleWindowKeyDown);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  const stepMatch = (delta: number) => {
    if (totalCount === 0) return;
    const next = (safeIndex + delta + totalCount) % totalCount;
    setActiveIdx(next);
  };

  const handleReplaceCurrent = () => {
    if (!debouncedQuery || totalCount === 0) return;
    const match = mode === "source" ? sourceResult.matches[safeIndex] : undefined;
    onReplaceCurrent(replacement, {
      query: debouncedQuery,
      caseSensitive,
      wholeWord,
      useRegex,
      match,
    });
  };

  const handleReplaceAll = () => {
    if (!debouncedQuery || totalCount === 0) return;
    onReplaceAll(replacement, {
      query: debouncedQuery,
      caseSensitive,
      wholeWord,
      useRegex,
    });
    setActiveIdx(0);
  };

  return (
    <div
      role="region"
      aria-label={t("find.ariaLabel")}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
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

          <div
            style={{
              backgroundColor: "var(--taut-bg)",
              borderColor: searchError ? "#dc2626" : "var(--taut-border)",
              color: "var(--taut-text)",
            }}
            className="flex h-7 flex-1 items-center gap-0.5 rounded border pr-1 focus-within:ring-2 focus-within:ring-blue-500/30"
          >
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
              style={{ color: "var(--taut-text)" }}
              className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-xs outline-none"
            />

            <button
              type="button"
              title={t("find.caseSensitive")}
              aria-pressed={caseSensitive}
              onClick={() => {
                setCaseSensitive((v) => !v);
                setActiveIdx(0);
              }}
              style={{
                backgroundColor: caseSensitive ? "var(--taut-bg-hover)" : "transparent",
                color: caseSensitive ? "var(--taut-accent)" : "var(--taut-text-muted)",
              }}
              className="flex h-5 w-6 items-center justify-center rounded transition-colors taut-hover"
            >
              <CaseSensitive className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title={t("find.wholeWord")}
              aria-pressed={wholeWord}
              onClick={() => {
                setWholeWord((v) => !v);
                setActiveIdx(0);
              }}
              style={{
                backgroundColor: wholeWord ? "var(--taut-bg-hover)" : "transparent",
                color: wholeWord ? "var(--taut-accent)" : "var(--taut-text-muted)",
              }}
              className="flex h-5 w-6 items-center justify-center rounded transition-colors taut-hover"
            >
              <WholeWord className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title={t("find.useRegex")}
              aria-pressed={useRegex}
              onClick={() => {
                setUseRegex((v) => !v);
                setActiveIdx(0);
              }}
              style={{
                backgroundColor: useRegex ? "var(--taut-bg-hover)" : "transparent",
                color: useRegex ? "var(--taut-accent)" : "var(--taut-text-muted)",
              }}
              className="flex h-5 w-6 items-center justify-center rounded transition-colors taut-hover"
            >
              <Regex className="h-3.5 w-3.5" />
            </button>
          </div>

          <span
            className="min-w-16 text-center text-[11px]"
            style={{ color: searchError ? "#dc2626" : "var(--taut-text-muted)" }}
          >
            {searchError
              ? t("find.invalidRegex")
              : !debouncedQuery
                ? ""
                : totalCount === 0
                  ? t("find.noResults")
                  : `${safeIndex + 1} / ${totalCount}${truncated ? "+" : ""}`}
          </span>

          <button
            type="button"
            title={t("find.previous")}
            disabled={totalCount === 0}
            onClick={() => stepMatch(-1)}
            className="taut-hover flex h-7 w-7 items-center justify-center rounded disabled:opacity-35"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t("find.next")}
            disabled={totalCount === 0}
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
              disabled={totalCount === 0}
              onClick={handleReplaceCurrent}
              style={{ borderColor: "var(--taut-border)" }}
              className="taut-hover flex h-7 items-center gap-1 rounded border px-2.5 text-xs disabled:opacity-40"
            >
              <Replace className="h-3 w-3" />
              <span>{t("find.replace")}</span>
            </button>
            <button
              type="button"
              disabled={totalCount === 0}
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
