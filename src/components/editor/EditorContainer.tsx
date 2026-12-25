import { AlertTriangle, CheckCircle2, Code2, Image, Info, RefreshCw } from "lucide-react";
import {
  forwardRef,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useI18n } from "@/i18n/useI18n";
import { openDocumentFromPath } from "@/services/document-actions";
import { copyCurrentDocumentAsRichText } from "@/services/export-actions";
import { savePastedImage } from "@/services/tauri-api";
import { isLargeDocument, useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { extractHeadingsFromMarkdown, type OutlineHeading } from "@/utils/outline";
import {
  findTextMatches,
  replaceMatchedFragment,
  type FindOptions,
  type TextMatch,
} from "@/utils/text-search";
import type { EditorCommandId, EditorCommandPayload } from "./editor-commands";
import {
  EditorContextMenu,
  type ContextMenuBlockTarget,
  type EditorContextMenuState,
} from "./EditorContextMenu";
import { FindReplaceBar, type ActiveSearchPayload } from "./FindReplaceBar";
import { InsertDialog, type InsertDialogKind } from "./InsertDialog";
import type { SearchMatchSummary } from "./milkdown/searchHighlightPlugin";
import type { SourceEditorHandle } from "./SourceEditor";
import { TabBar } from "@/components/tabs/TabBar";
import { WysiwygEditor, type WysiwygEditorHandle } from "./WysiwygEditor";

const LazySourceEditor = lazy(() => import("./SourceEditor"));

export interface EditorContainerHandle {
  scrollToHeading: (heading: OutlineHeading) => void;
  jumpToLine: (line: number) => void;
  openFind: () => void;
  openReplace: () => void;
  executeCommand: (commandId: EditorCommandId, payload?: EditorCommandPayload) => Promise<void>;
}

export const EditorContainer = forwardRef<EditorContainerHandle>(
  function EditorContainer(_props, ref) {
    const platform = useEditorStore((s) => s.platform);
    const filePath = useEditorStore((s) => s.filePath);
    const documentVersion = useEditorStore((s) => s.documentVersion);
    const content = useEditorStore((s) => s.content);
    const lineCount = useEditorStore((s) => s.lineCount);
    const assetToken = useEditorStore((s) => s.assetToken);
    const mode = useEditorStore((s) => s.mode);
    const autoSwitchedLargeDoc = useEditorStore((s) => s.autoSwitchedLargeDoc);
    const focusMode = useEditorStore((s) => s.focusMode);
    const typewriterMode = useEditorStore((s) => s.typewriterMode);
    const notice = useEditorStore((s) => s.notice);
    const updateContent = useEditorStore((s) => s.updateContent);
    const setAssetToken = useEditorStore((s) => s.setAssetToken);
    const setMode = useEditorStore((s) => s.setMode);
    const showNotice = useEditorStore((s) => s.showNotice);

    const imageSaveStrategy = useSettingsStore((s) => s.imageSaveStrategy);

    const headings = useWorkspaceStore((s) => s.headings);
    const setHeadings = useWorkspaceStore((s) => s.setHeadings);
    const setActiveHeadingIndex = useWorkspaceStore((s) => s.setActiveHeadingIndex);
    const externalConflict = useWorkspaceStore((s) => s.externalConflict);
    const setExternalConflict = useWorkspaceStore((s) => s.setExternalConflict);

    const { t } = useI18n();

    const wysiwygScrollRef = useRef<HTMLDivElement | null>(null);
    const wysiwygRef = useRef<WysiwygEditorHandle | null>(null);
    const sourceRef = useRef<SourceEditorHandle | null>(null);
    const lastScrollRatioRef = useRef(0);
    const prevModeRef = useRef(mode);

    const [dismissedLargeDocVersion, setDismissedLargeDocVersion] = useState<number | null>(null);
    const [imageNotice, setImageNotice] = useState<string | null>(null);
    const [findOpen, setFindOpen] = useState(false);
    const [showReplace, setShowReplace] = useState(false);
    const [wysiwygSearchSummary, setWysiwygSearchSummary] = useState<SearchMatchSummary | null>(
      null,
    );
    const activeSearchRef = useRef<ActiveSearchPayload | null>(null);
    const [contextMenu, setContextMenu] = useState<EditorContextMenuState | null>(null);
    const [insertDialog, setInsertDialog] = useState<{
      kind: InsertDialogKind;
      initialText: string;
    } | null>(null);

    const modKey = platform === "macos" ? "⌘" : "Ctrl";

    const getActiveSelectionText = useCallback(() => {
      if (useEditorStore.getState().mode === "source") {
        return sourceRef.current?.getSelectedText() ?? "";
      }
      return wysiwygRef.current?.getSelectedText() ?? "";
    }, []);

    const dispatchEditorCommand = useCallback(
      async (commandId: EditorCommandId, payload?: EditorCommandPayload) => {
        if (commandId === "edit.copyAsRichText") {
          const outcome = await copyCurrentDocumentAsRichText(t);
          if (outcome.message) {
            showNotice({ kind: outcome.ok ? "info" : "error", text: outcome.message });
          }
          return;
        }

        if (!payload) {
          if (commandId === "paragraph.table") {
            setInsertDialog({ kind: "table", initialText: "" });
            return;
          }
          if (commandId === "format.link") {
            setInsertDialog({ kind: "link", initialText: getActiveSelectionText() });
            return;
          }
          if (commandId === "format.image") {
            setInsertDialog({ kind: "image", initialText: getActiveSelectionText() });
            return;
          }
        }

        const activeMode = useEditorStore.getState().mode;
        const result =
          activeMode === "source"
            ? await sourceRef.current?.executeCommand(commandId, payload)
            : await wysiwygRef.current?.executeCommand(commandId, payload);

        if (result?.copiedMarkdown) {
          showNotice({ kind: "info", text: t("editor.copiedAsMarkdown") });
        }
      },
      [getActiveSelectionText, showNotice, t],
    );

    const handleConfirmInsert = useCallback(
      (kind: InsertDialogKind, payload: EditorCommandPayload) => {
        setInsertDialog(null);
        const commandId: EditorCommandId =
          kind === "table" ? "paragraph.table" : kind === "link" ? "format.link" : "format.image";
        void dispatchEditorCommand(commandId, payload);
      },
      [dispatchEditorCommand],
    );

    const handleEditorContextMenu = useCallback((event: React.MouseEvent<HTMLElement>) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target && target.closest("input, select")) {
        return;
      }

      const codeBlockEl = target?.closest<HTMLElement>(".taut-code-block") ?? null;
      const mathBlockEl = target?.closest<HTMLElement>(".taut-math-block") ?? null;
      const tocEl = target?.closest<HTMLElement>("nav.taut-toc") ?? null;
      const tableEl = target?.closest<HTMLElement>("table") ?? null;

      // Preserve native menu for textareas outside our math block NodeView.
      if (target && target.closest("textarea") && !mathBlockEl) {
        return;
      }

      let blockTarget: ContextMenuBlockTarget | null = null;
      if (useEditorStore.getState().mode === "wysiwyg") {
        if (codeBlockEl) {
          blockTarget = {
            kind: codeBlockEl.dataset.language === "mermaid" ? "mermaid" : "codeBlock",
            element: codeBlockEl,
          };
        } else if (mathBlockEl) {
          blockTarget = {
            kind: "mathBlock",
            element: mathBlockEl,
          };
        } else if (tocEl) {
          blockTarget = {
            kind: "toc",
            element: tocEl,
          };
        } else if (tableEl) {
          blockTarget = {
            kind: "table",
            element: tableEl,
          };
        }
      }

      event.preventDefault();
      setContextMenu({ x: event.clientX, y: event.clientY, blockTarget });
    }, []);

    const handleSavePastedImage = useCallback(
      async (bytes: number[], ext: string): Promise<string | null> => {
        const activePath = useEditorStore.getState().filePath;
        if (!activePath) {
          setImageNotice(t("editor.imageNeedsSave"));
          window.setTimeout(() => setImageNotice(null), 4000);
          return null;
        }
        try {
          const res = await savePastedImage(activePath, bytes, ext, imageSaveStrategy);
          setAssetToken(res.assetToken);
          return res.relativePath;
        } catch (err) {
          setImageNotice(err instanceof Error ? err.message : String(err));
          window.setTimeout(() => setImageNotice(null), 4000);
          return null;
        }
      },
      [imageSaveStrategy, setAssetToken, t],
    );

    const scrollWysiwygToLineRatio = useCallback((line: number, totalLines: number) => {
      const scroller = wysiwygScrollRef.current;
      if (!scroller) return;
      const ratio = totalLines > 1 ? Math.max(0, Math.min(1, (line - 1) / (totalLines - 1))) : 0;
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      if (maxScroll > 0) {
        scroller.scrollTo({ top: ratio * maxScroll, behavior: "smooth" });
      }
    }, []);

    useImperativeHandle(ref, () => ({
      scrollToHeading(heading: OutlineHeading) {
        setActiveHeadingIndex(heading.index);
        if (mode === "wysiwyg") {
          wysiwygRef.current?.scrollToHeadingIndex(heading.index);
        } else {
          sourceRef.current?.scrollToLine(heading.line);
        }
      },
      jumpToLine(line: number) {
        if (useEditorStore.getState().mode === "source") {
          sourceRef.current?.scrollToLine(line);
        } else {
          const total = Math.max(1, useEditorStore.getState().lineCount);
          requestAnimationFrame(() => scrollWysiwygToLineRatio(line, total));
        }
      },
      openFind() {
        setFindOpen(true);
        setShowReplace(false);
      },
      openReplace() {
        setFindOpen(true);
        setShowReplace(true);
      },
      executeCommand(commandId: EditorCommandId, payload?: EditorCommandPayload) {
        return dispatchEditorCommand(commandId, payload);
      },
    }));

    // Adaptive throttled Outline extraction (150ms normally, 450ms for >100KB documents)
    useEffect(() => {
      const delayMs = content.length > 100_000 ? 450 : 150;
      const timer = window.setTimeout(() => {
        setHeadings(extractHeadingsFromMarkdown(content));
      }, delayMs);
      return () => window.clearTimeout(timer);
    }, [content, setHeadings]);

    // Auto-clear transient info/success notices after 4.5s
    useEffect(() => {
      if (!notice || notice.kind === "error") return;
      const timer = window.setTimeout(() => showNotice(null), 4500);
      return () => window.clearTimeout(timer);
    }, [notice, showNotice]);

    // Capture & restore approximate scroll ratio when toggling WYSIWYG <-> Source mode
    useEffect(() => {
      if (prevModeRef.current === mode) {
        return;
      }
      prevModeRef.current = mode;

      if (mode === "wysiwyg") {
        requestAnimationFrame(() => {
          const scroller = wysiwygScrollRef.current;
          if (!scroller) return;
          const maxScroll = scroller.scrollHeight - scroller.clientHeight;
          if (maxScroll > 0) {
            scroller.scrollTop = lastScrollRatioRef.current * maxScroll;
          }
        });
      }
    }, [mode]);

    // Restore saved scroll ratio whenever switching tabs (documentVersion changes) in WYSIWYG.
    useEffect(() => {
      const savedRatio = useEditorStore.getState().activeScrollRatio;
      lastScrollRatioRef.current = savedRatio;
      if (mode !== "wysiwyg") return;
      requestAnimationFrame(() => {
        const scroller = wysiwygScrollRef.current;
        if (!scroller) return;
        const maxScroll = scroller.scrollHeight - scroller.clientHeight;
        scroller.scrollTop = maxScroll > 0 ? savedRatio * maxScroll : 0;
      });
    }, [documentVersion, mode]);

    const handleWysiwygScroll = () => {
      const scroller = wysiwygScrollRef.current;
      if (!scroller) return;

      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      const ratio = maxScroll > 0 ? scroller.scrollTop / maxScroll : 0;
      lastScrollRatioRef.current = ratio;
      useEditorStore.getState().setActiveScrollRatio(ratio);

      const headingEls = wysiwygRef.current?.getHeadingElements() ?? [];
      if (headingEls.length === 0) return;

      const scrollerTop = scroller.getBoundingClientRect().top + 80;
      let currentIndex = 0;
      for (let i = 0; i < headingEls.length; i++) {
        if (headingEls[i].getBoundingClientRect().top <= scrollerTop) {
          currentIndex = i;
        } else {
          break;
        }
      }
      setActiveHeadingIndex(currentIndex);
    };

    const handleSourceTopLineChange = (topLine: number) => {
      const ratio = sourceRef.current?.getScrollRatio() ?? 0;
      lastScrollRatioRef.current = ratio;
      useEditorStore.getState().setActiveScrollRatio(ratio);
      if (headings.length === 0) return;
      let currentIndex = 0;
      for (let i = 0; i < headings.length; i++) {
        if (headings[i].line <= topLine) {
          currentIndex = i;
        } else {
          break;
        }
      }
      setActiveHeadingIndex(currentIndex);
    };

    const syncSearchHighlights = useCallback(
      (payload: ActiveSearchPayload | null, forceScroll = false) => {
        activeSearchRef.current = payload;
        const activeMode = useEditorStore.getState().mode;

        if (!payload || !payload.query) {
          wysiwygRef.current?.setSearchHighlight(null);
          sourceRef.current?.setSearchHighlights(null);
          setWysiwygSearchSummary(null);
          return;
        }

        const shouldScroll = forceScroll || payload.scrollToActive;
        if (activeMode === "source") {
          const matches =
            payload.matches.length > 0
              ? payload.matches
              : findTextMatches(useEditorStore.getState().content, payload.query, {
                  caseSensitive: payload.caseSensitive,
                  wholeWord: payload.wholeWord,
                  useRegex: payload.useRegex,
                }).matches;
          sourceRef.current?.setSearchHighlights(
            { matches, activeIndex: payload.activeIndex },
            { scrollToActive: shouldScroll },
          );
        } else {
          const summary = wysiwygRef.current?.setSearchHighlight(
            {
              query: payload.query,
              caseSensitive: payload.caseSensitive,
              wholeWord: payload.wholeWord,
              useRegex: payload.useRegex,
              activeIndex: payload.activeIndex,
            },
            { scrollToActive: shouldScroll },
          );
          if (summary) {
            setWysiwygSearchSummary(summary);
          }
        }
      },
      [],
    );

    const handleEditorReady = useCallback(() => {
      if (activeSearchRef.current) {
        syncSearchHighlights(activeSearchRef.current, true);
      }
    }, [syncSearchHighlights]);

    const handleReplaceCurrent = useCallback(
      (replacement: string, options: FindOptions & { query: string; match?: TextMatch }) => {
        if (useEditorStore.getState().mode === "wysiwyg") {
          const summary = wysiwygRef.current?.replaceActiveMatch(replacement);
          if (summary) {
            setWysiwygSearchSummary(summary);
          }
          return;
        }

        const match = options.match;
        if (!match) return;
        const insert = replaceMatchedFragment(match.text, replacement, options.query, {
          caseSensitive: options.caseSensitive,
          wholeWord: options.wholeWord,
          useRegex: options.useRegex,
        });
        sourceRef.current?.applyTextChanges([{ from: match.start, to: match.end, insert }]);
      },
      [],
    );

    const handleReplaceAll = useCallback(
      (replacement: string, options: FindOptions & { query: string }) => {
        if (useEditorStore.getState().mode === "wysiwyg") {
          const summary = wysiwygRef.current?.replaceAllMatches(replacement);
          if (summary) {
            setWysiwygSearchSummary(summary);
          }
          return;
        }

        const { matches } = findTextMatches(useEditorStore.getState().content, options.query, {
          caseSensitive: options.caseSensitive,
          wholeWord: options.wholeWord,
          useRegex: options.useRegex,
        });
        if (matches.length === 0) return;
        const changes = matches.map((m) => ({
          from: m.start,
          to: m.end,
          insert: replaceMatchedFragment(m.text, replacement, options.query, {
            caseSensitive: options.caseSensitive,
            wholeWord: options.wholeWord,
            useRegex: options.useRegex,
          }),
        }));
        sourceRef.current?.applyTextChanges(changes);
      },
      [],
    );

    const handleCloseFind = useCallback(() => {
      setFindOpen(false);
      requestAnimationFrame(() => {
        if (useEditorStore.getState().mode === "source") {
          sourceRef.current?.focus();
        } else {
          wysiwygRef.current?.focus();
        }
      });
    }, []);

    const isLarge = isLargeDocument(content, lineCount);
    const showLargeDocPrompt =
      mode === "wysiwyg" && isLarge && dismissedLargeDocVersion !== documentVersion;
    const showAutoSourceBanner =
      mode === "source" && autoSwitchedLargeDoc && dismissedLargeDocVersion !== documentVersion;

    return (
      <div className="taut-print-container flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Lightweight multi-document tab bar (auto-hidden when only 1 document is open) */}
        <TabBar />

        {/* In-file Find & Replace bar (Ctrl+F / Ctrl+H) */}
        <FindReplaceBar
          open={findOpen}
          showReplace={showReplace}
          mode={mode}
          content={content}
          wysiwygSummary={wysiwygSearchSummary}
          onClose={handleCloseFind}
          onToggleReplace={() => setShowReplace((v) => !v)}
          onSearchChange={syncSearchHighlights}
          onReplaceCurrent={handleReplaceCurrent}
          onReplaceAll={handleReplaceAll}
        />

        {/* Export / action status notice banner */}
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
              onClick={() => showNotice(null)}
              className="shrink-0 rounded px-1.5 py-0.5 taut-hover"
            >
              {t("settings.close")}
            </button>
          </div>
        )}

        {/* External modification conflict banner */}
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
                  setExternalConflict(null);
                  void openDocumentFromPath(filePath, { forceReload: true });
                }}
                className="flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 font-medium text-white transition-colors hover:bg-amber-700"
              >
                <RefreshCw className="h-3 w-3" />
                <span>{t("conflict.reload")}</span>
              </button>
              <button
                type="button"
                onClick={() => setExternalConflict(null)}
                style={{ borderColor: "var(--taut-border)" }}
                className="taut-hover rounded border px-2.5 py-1 font-medium transition-colors"
              >
                {t("conflict.keepCurrent")}
              </button>
            </div>
          </div>
        )}

        {/* Friendly image paste feedback notice */}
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
              onClick={() => setImageNotice(null)}
              className="taut-hover rounded px-1.5 py-0.5"
            >
              {t("settings.close")}
            </button>
          </div>
        )}

        {/* Friendly auto-source notice when a huge document opened safely in Source Mode */}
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
                onClick={() => setMode("wysiwyg")}
                style={{ borderColor: "var(--taut-border)" }}
                className="taut-hover rounded border px-2.5 py-1 font-medium"
              >
                {t("editor.switchToWysiwyg")}
              </button>
              <button
                type="button"
                onClick={() => setDismissedLargeDocVersion(documentVersion)}
                style={{ borderColor: "var(--taut-border)" }}
                className="taut-hover rounded border px-2 py-1"
              >
                {t("settings.close")}
              </button>
            </div>
          </div>
        )}

        {/* Friendly large-document recommendation banner (> 10,000 lines or > 512KB) */}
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
                onClick={() => setMode("source")}
                className="rounded bg-blue-600 px-2.5 py-1 font-medium text-white transition-colors hover:bg-blue-700"
              >
                {t("editor.switchToSource")}
              </button>
              <button
                type="button"
                onClick={() => setDismissedLargeDocVersion(documentVersion)}
                style={{ borderColor: "var(--taut-border)" }}
                className="taut-hover rounded border px-2 py-1"
              >
                {t("settings.close")}
              </button>
            </div>
          </div>
        )}

        {/* Main editor surface */}
        {mode === "wysiwyg" ? (
          <main
            ref={wysiwygScrollRef}
            onScroll={handleWysiwygScroll}
            onContextMenu={handleEditorContextMenu}
            className="min-h-0 flex-1 overflow-y-auto"
            style={{ backgroundColor: "var(--taut-bg)" }}
          >
            <WysiwygEditor
              ref={wysiwygRef}
              key={documentVersion}
              initialContent={content}
              assetToken={assetToken}
              platform={platform}
              focusMode={focusMode}
              typewriterMode={typewriterMode}
              scrollContainerRef={wysiwygScrollRef}
              onSaveImage={handleSavePastedImage}
              onChange={updateContent}
              onReady={handleEditorReady}
            />
          </main>
        ) : (
          <main
            onContextMenu={handleEditorContextMenu}
            className="min-h-0 flex-1 overflow-hidden"
            style={{ backgroundColor: "var(--taut-bg)" }}
          >
            <Suspense
              fallback={
                <div
                  className="flex h-full items-center justify-center text-xs opacity-60"
                  style={{ color: "var(--taut-text-muted)" }}
                >
                  {t("editor.loadingSource")}
                </div>
              }
            >
              <LazySourceEditor
                ref={sourceRef}
                key={documentVersion}
                value={content}
                initialScrollRatio={lastScrollRatioRef.current}
                typewriterMode={typewriterMode}
                onChange={updateContent}
                onTopVisibleLineChange={handleSourceTopLineChange}
                onReady={handleEditorReady}
              />
            </Suspense>
          </main>
        )}

        <EditorContextMenu
          position={contextMenu}
          modKey={modKey}
          onClose={() => setContextMenu(null)}
          onExecute={(cmd) => void dispatchEditorCommand(cmd)}
        />

        <InsertDialog
          kind={insertDialog?.kind ?? null}
          initialText={insertDialog?.initialText}
          onCancel={() => setInsertDialog(null)}
          onConfirm={handleConfirmInsert}
        />
      </div>
    );
  },
);
