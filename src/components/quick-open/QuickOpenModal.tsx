import { Clock, FileText, FolderOpen, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import {
  confirmDiscardIfDirty,
  openDocumentFromPath,
  openRecentFileInNewWindow,
  openRecentFileWithGuard,
  openRecentWorkspace,
} from "@/services/document-actions";
import { openNewWindow } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useRecentStore } from "@/stores/recentStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { collectWorkspaceFiles, normalizePathForCompare } from "@/utils/file-tree";
import { fuzzyMatch } from "@/utils/fuzzy-match";

type CandidateKind = "recent-file" | "workspace-file" | "recent-workspace";

interface QuickOpenCandidate {
  id: string;
  kind: CandidateKind;
  path: string;
  name: string;
  subtitle: string;
  matchTarget: string;
}

interface RankedCandidate extends QuickOpenCandidate {
  score: number;
  indices: number[];
}

function shortenPathDisplay(rawPath: string, rootPath: string | null): string {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/\/\?\//, "");
  if (rootPath) {
    const normRoot = rootPath
      .replace(/\\/g, "/")
      .replace(/^\/\/\?\//, "")
      .replace(/\/$/, "");
    if (normalized.toLowerCase().startsWith(`${normRoot.toLowerCase()}/`)) {
      return normalized.slice(normRoot.length + 1);
    }
  }
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length <= 3) return normalized;
  return `…/${parts.slice(-3).join("/")}`;
}

function HighlightedText({ text, indices }: { text: string; indices: number[] }) {
  if (indices.length === 0) {
    return <>{text}</>;
  }
  const hitSet = new Set(indices);
  return (
    <>
      {Array.from(text).map((ch, idx) =>
        hitSet.has(idx) ? (
          <span key={idx} className="font-semibold" style={{ color: "var(--taut-accent)" }}>
            {ch}
          </span>
        ) : (
          <span key={idx}>{ch}</span>
        ),
      )}
    </>
  );
}

export function QuickOpenModal() {
  const quickOpenOpen = useSettingsStore((s) => s.quickOpenOpen);
  const closeQuickOpen = useSettingsStore((s) => s.closeQuickOpen);
  const platform = useEditorStore((s) => s.platform);
  const activeFilePath = useEditorStore((s) => s.filePath);
  const tree = useWorkspaceStore((s) => s.tree);
  const rootPath = useWorkspaceStore((s) => s.rootPath);
  const recentFiles = useRecentStore((s) => s.files);
  const recentWorkspaces = useRecentStore((s) => s.workspaces);
  const refreshRecent = useRecentStore((s) => s.refreshRecent);
  const { t } = useI18n();

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const modKey = platform === "macos" ? "⌘" : "Ctrl";

  useEffect(() => {
    if (!quickOpenOpen) return;
    setQuery("");
    setSelectedIndex(0);
    void refreshRecent();
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [quickOpenOpen, refreshRecent]);

  const candidates = useMemo<QuickOpenCandidate[]>(() => {
    const items: QuickOpenCandidate[] = [];
    const seenFiles = new Set<string>();

    // 1. Recent files first (deduplicated)
    for (const file of recentFiles) {
      const key = normalizePathForCompare(file.path);
      if (seenFiles.has(key)) continue;
      seenFiles.add(key);
      const subtitle = shortenPathDisplay(file.path, rootPath);
      items.push({
        id: `rf:${key}`,
        kind: "recent-file",
        path: file.path,
        name: file.name,
        subtitle,
        matchTarget: subtitle,
      });
    }

    // 2. All workspace Markdown files
    const wsFiles = collectWorkspaceFiles(tree);
    for (const wsFile of wsFiles) {
      const key = normalizePathForCompare(wsFile.path);
      if (seenFiles.has(key)) continue;
      seenFiles.add(key);
      items.push({
        id: `wf:${key}`,
        kind: "workspace-file",
        path: wsFile.path,
        name: wsFile.name,
        subtitle: wsFile.relativePath,
        matchTarget: wsFile.relativePath,
      });
    }

    // 3. Recent workspaces
    const normCurrentRoot = rootPath ? normalizePathForCompare(rootPath) : null;
    for (const ws of recentWorkspaces) {
      const key = normalizePathForCompare(ws.path);
      if (normCurrentRoot && key === normCurrentRoot) continue;
      items.push({
        id: `rw:${key}`,
        kind: "recent-workspace",
        path: ws.path,
        name: ws.name,
        subtitle: shortenPathDisplay(ws.path, null),
        matchTarget: `${ws.name} ${ws.path}`,
      });
    }

    return items;
  }, [recentFiles, recentWorkspaces, rootPath, tree]);

  const ranked = useMemo<RankedCandidate[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return candidates.slice(0, 50).map((item) => ({
        ...item,
        score: 0,
        indices: [],
      }));
    }

    const hits: RankedCandidate[] = [];
    for (const item of candidates) {
      const matched = fuzzyMatch(trimmed, item.matchTarget);
      if (!matched) continue;
      const recencyBonus =
        item.kind === "recent-file" ? 12 : item.kind === "workspace-file" ? 6 : 0;
      hits.push({
        ...item,
        score: matched.score + recencyBonus,
        indices: matched.indices,
      });
    }

    hits.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return hits.slice(0, 50);
  }, [candidates, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!quickOpenOpen || !listRef.current) return;
    const activeRow = listRef.current.querySelector<HTMLElement>(
      `[data-quickopen-idx="${selectedIndex}"]`,
    );
    activeRow?.scrollIntoView({ block: "nearest" });
  }, [quickOpenOpen, selectedIndex]);

  const activateCandidate = useCallback(
    async (item: RankedCandidate, openInNewWin: boolean) => {
      closeQuickOpen();

      if (item.kind === "recent-workspace") {
        await openRecentWorkspace(item.path);
        return;
      }

      if (openInNewWin) {
        if (item.kind === "recent-file") {
          await openRecentFileInNewWindow(item.path);
        } else {
          await openNewWindow(item.path);
        }
        return;
      }

      if (item.kind === "recent-file") {
        await openRecentFileWithGuard(item.path, t);
        return;
      }

      const existing = useEditorStore.getState().findTabByPath(item.path);
      if (existing) {
        useEditorStore.getState().switchTab(existing.id);
        return;
      }
      if (!useSettingsStore.getState().openFilesInNewTab) {
        const ok = await confirmDiscardIfDirty(t);
        if (!ok) return;
      }
      await openDocumentFromPath(item.path);
    },
    [closeQuickOpen, t],
  );

  if (!quickOpenOpen) {
    return null;
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeQuickOpen();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (ranked.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % ranked.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (ranked.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + ranked.length) % ranked.length);
      }
      return;
    }
    if (event.key === "Enter" && ranked.length > 0) {
      event.preventDefault();
      const target = ranked[Math.min(selectedIndex, ranked.length - 1)];
      if (target) {
        void activateCandidate(target, event.ctrlKey || event.metaKey);
      }
    }
  };

  const normActive = activeFilePath ? normalizePathForCompare(activeFilePath) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("quickOpen.ariaLabel")}
      onClick={closeQuickOpen}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-[12vh] backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-[560px] max-w-[92vw] flex-col overflow-hidden rounded-xl border shadow-2xl"
        style={{
          backgroundColor: "var(--taut-bg)",
          borderColor: "var(--taut-border)",
          color: "var(--taut-text)",
        }}
      >
        <div
          className="flex items-center gap-2.5 border-b px-3.5 py-2.5"
          style={{ borderColor: "var(--taut-border)" }}
        >
          <Search className="h-4 w-4 shrink-0 opacity-60" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t("quickOpen.placeholder")}
            className="w-full bg-transparent text-sm outline-none placeholder:opacity-50"
            style={{ color: "var(--taut-text)" }}
          />
          <kbd
            className="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] opacity-60"
            style={{ borderColor: "var(--taut-border)" }}
          >
            Esc
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[52vh] overflow-y-auto py-1.5">
          {ranked.length === 0 ? (
            <div
              className="px-4 py-8 text-center text-xs"
              style={{ color: "var(--taut-text-muted)" }}
            >
              {candidates.length === 0 ? t("quickOpen.emptyWorkspace") : t("quickOpen.noMatches")}
            </div>
          ) : (
            ranked.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              const isCurrent =
                item.kind !== "recent-workspace" &&
                normActive !== null &&
                normalizePathForCompare(item.path) === normActive;
              const Icon =
                item.kind === "recent-workspace"
                  ? FolderOpen
                  : item.kind === "recent-file"
                    ? Clock
                    : FileText;
              const highlightSubtitle = item.subtitle === item.matchTarget;

              return (
                <button
                  key={item.id}
                  data-quickopen-idx={idx}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={(e) => void activateCandidate(item, e.ctrlKey || e.metaKey)}
                  style={{
                    backgroundColor: isSelected ? "var(--taut-bg-hover)" : "transparent",
                  }}
                  className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className="h-3.5 w-3.5 shrink-0 opacity-70"
                      style={isSelected ? { color: "var(--taut-accent)" } : undefined}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate text-xs font-medium">
                        <span className="truncate">{item.name}</span>
                        {isCurrent && (
                          <span
                            className="shrink-0 rounded px-1 py-0.2 text-[10px]"
                            style={{
                              backgroundColor: "var(--taut-bg-subtle)",
                              color: "var(--taut-accent)",
                            }}
                          >
                            {t("quickOpen.activeBadge")}
                          </span>
                        )}
                      </div>
                      <div
                        className="truncate font-mono text-[11px]"
                        style={{ color: "var(--taut-text-muted)" }}
                      >
                        {highlightSubtitle ? (
                          <HighlightedText text={item.subtitle} indices={item.indices} />
                        ) : (
                          item.subtitle
                        )}
                      </div>
                    </div>
                  </div>

                  <span
                    className="shrink-0 rounded px-1.5 py-0.5 text-[10px]"
                    style={{
                      backgroundColor: "var(--taut-bg-subtle)",
                      color: "var(--taut-text-muted)",
                    }}
                  >
                    {item.kind === "recent-workspace"
                      ? t("quickOpen.kindWorkspace")
                      : item.kind === "recent-file"
                        ? t("quickOpen.kindRecent")
                        : t("quickOpen.kindFile")}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div
          className="flex items-center justify-between border-t px-3.5 py-1.5 text-[11px]"
          style={{
            borderColor: "var(--taut-border)",
            backgroundColor: "var(--taut-bg-subtle)",
            color: "var(--taut-text-muted)",
          }}
        >
          <span>{t("quickOpen.hintNavigate", { mod: modKey })}</span>
          <span>{t("quickOpen.count", { count: ranked.length })}</span>
        </div>
      </div>
    </div>
  );
}
