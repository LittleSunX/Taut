import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import {
  confirmDiscardIfDirty,
  openDocumentFromPath,
  syncActiveTabWatchAndCheckConflict,
  syncOpenTabWatchers,
} from "@/services/document-actions";
import {
  createWorkspaceDir,
  createWorkspaceFile,
  deleteWorkspaceEntry,
  isTauriRuntime,
  moveWorkspaceEntry,
  openNewWindow,
  openWorkspace,
  pickOpenWorkspaceDialog,
  refreshWorkspaceTree,
  renameWorkspaceEntry,
  revealInExplorer,
  type FileNode,
} from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import { flattenFileTree, normalizePathForCompare } from "@/utils/file-tree";

const ROW_HEIGHT = 28;
const OVERSCAN = 8;

interface ContextMenuState {
  x: number;
  y: number;
  node: FileNode | null;
}

interface InlineActionState {
  kind: "create-file" | "create-dir" | "rename";
  targetDir: string;
  targetNode?: FileNode;
  value: string;
}

export function FileTree() {
  const tree = useWorkspaceStore((s) => s.tree);
  const rootPath = useWorkspaceStore((s) => s.rootPath);
  const expandedPaths = useWorkspaceStore((s) => s.expandedPaths);
  const setWorkspace = useWorkspaceStore((s) => s.setWorkspace);
  const updateTree = useWorkspaceStore((s) => s.updateTree);
  const toggleExpand = useWorkspaceStore((s) => s.toggleExpand);
  const expandPath = useWorkspaceStore((s) => s.expandPath);

  const activeFilePath = useEditorStore((s) => s.filePath);
  const { t } = useI18n();

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(400);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [inlineAction, setInlineAction] = useState<InlineActionState | null>(null);
  const [draggedPath, setDraggedPath] = useState<string | null>(null);
  const [dropTargetPath, setDropTargetPath] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const rows = useMemo(() => flattenFileTree(tree, expandedPaths), [tree, expandedPaths]);
  const normalizedActive = activeFilePath ? normalizePathForCompare(activeFilePath) : null;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    setViewportHeight(el.clientHeight || 400);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const nextHeight = entries[0]?.contentRect.height;
      if (nextHeight && nextHeight > 0) {
        setViewportHeight(nextHeight);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [tree]);

  useEffect(() => {
    if (inlineAction) {
      requestAnimationFrame(() => {
        inlineInputRef.current?.focus();
        inlineInputRef.current?.select();
      });
    }
  }, [inlineAction]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("mousedown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("blur", close);
    };
  }, [contextMenu]);

  const handleOpenFolder = async () => {
    if (!isTauriRuntime()) return;
    setErrorMessage(null);
    try {
      const folder = await pickOpenWorkspaceDialog(t("dialog.openFolderTitle"));
      if (!folder) return;
      const scanned = await openWorkspace(folder);
      setWorkspace(scanned);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRefresh = async () => {
    if (!rootPath) return;
    try {
      const updated = await refreshWorkspaceTree(rootPath);
      updateTree(updated);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSelectFile = async (node: FileNode) => {
    if (node.isDir) {
      toggleExpand(node.path);
      return;
    }
    if (normalizedActive === normalizePathForCompare(node.path)) {
      return;
    }
    const existingTab = useEditorStore.getState().findTabByPath(node.path);
    if (existingTab) {
      useEditorStore.getState().switchTab(existingTab.id);
      return;
    }
    if (!useSettingsStore.getState().openFilesInNewTab) {
      const ok = await confirmDiscardIfDirty(t);
      if (!ok) return;
    }
    await openDocumentFromPath(node.path);
  };

  const startCreate = (kind: "create-file" | "create-dir", targetDir: string) => {
    setContextMenu(null);
    expandPath(targetDir);
    setInlineAction({
      kind,
      targetDir,
      value: kind === "create-file" ? "untitled.md" : "new-folder",
    });
  };

  const startRename = (node: FileNode) => {
    setContextMenu(null);
    setInlineAction({
      kind: "rename",
      targetDir: node.path,
      targetNode: node,
      value: node.name,
    });
  };

  const submitInlineAction = async () => {
    if (!inlineAction || !rootPath) {
      setInlineAction(null);
      return;
    }
    const trimmed = inlineAction.value.trim();
    if (!trimmed) {
      setInlineAction(null);
      return;
    }

    setErrorMessage(null);
    try {
      if (inlineAction.kind === "create-file") {
        const created = await createWorkspaceFile(inlineAction.targetDir, trimmed);
        await handleRefresh();
        if (!useSettingsStore.getState().openFilesInNewTab) {
          const ok = await confirmDiscardIfDirty(t);
          if (!ok) return;
        }
        await openDocumentFromPath(created.path);
      } else if (inlineAction.kind === "create-dir") {
        const created = await createWorkspaceDir(inlineAction.targetDir, trimmed);
        expandPath(created.path);
        await handleRefresh();
      } else if (inlineAction.kind === "rename" && inlineAction.targetNode) {
        const oldPath = inlineAction.targetNode.path;
        const renamed = await renameWorkspaceEntry(oldPath, trimmed);
        await handleRefresh();
        if (renamed.isDir) {
          const reboundPaths = useEditorStore.getState().rebindTabsUnderDir(oldPath, renamed.path);
          reboundPaths.forEach((p) => void syncActiveTabWatchAndCheckConflict(p));
        } else if (useEditorStore.getState().findTabByPath(oldPath)) {
          useEditorStore.getState().rebindTabPath(oldPath, renamed.path, renamed.name);
          void syncActiveTabWatchAndCheckConflict(renamed.path);
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setInlineAction(null);
    }
  };

  const handleDelete = async (node: FileNode) => {
    setContextMenu(null);
    setErrorMessage(null);
    try {
      await deleteWorkspaceEntry(node.path);
      useEditorStore.getState().detachDeletedPath(node.path);
      syncOpenTabWatchers();
      await handleRefresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDropOnFolder = async (targetDir: string) => {
    const source = draggedPath;
    setDraggedPath(null);
    setDropTargetPath(null);
    if (!source || normalizePathForCompare(source) === normalizePathForCompare(targetDir)) {
      return;
    }
    setErrorMessage(null);
    try {
      const moved = await moveWorkspaceEntry(source, targetDir);
      expandPath(targetDir);
      await handleRefresh();
      if (moved.isDir) {
        const reboundPaths = useEditorStore.getState().rebindTabsUnderDir(source, moved.path);
        reboundPaths.forEach((p) => void syncActiveTabWatchAndCheckConflict(p));
      } else if (useEditorStore.getState().findTabByPath(source)) {
        useEditorStore.getState().rebindTabPath(source, moved.path, moved.name);
        void syncActiveTabWatchAndCheckConflict(moved.path);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  if (!tree || !rootPath) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
        <FolderOpen className="h-8 w-8 opacity-35" />
        <p className="text-xs leading-relaxed opacity-75">{t("sidebar.noWorkspaceHint")}</p>
        <button
          type="button"
          onClick={() => void handleOpenFolder()}
          className="rounded-md border px-3 py-1.5 text-xs font-medium transition-colors taut-hover"
          style={{
            borderColor: "var(--taut-border)",
            color: "var(--taut-text)",
          }}
        >
          {t("sidebar.openFolder")}
        </button>
      </div>
    );
  }

  const totalHeight = rows.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(rows.length, startIndex + visibleCount);
  const visibleRows = rows.slice(startIndex, endIndex);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Workspace header toolbar */}
      <div
        className="flex h-8 shrink-0 items-center justify-between border-b px-2.5"
        style={{ borderColor: "var(--taut-border)" }}
      >
        <span
          className="truncate text-[11px] font-semibold uppercase tracking-wide"
          title={rootPath}
          style={{ color: "var(--taut-text)" }}
        >
          {tree.name}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title={t("tree.newFile")}
            aria-label={t("tree.newFile")}
            onClick={() => startCreate("create-file", rootPath)}
            className="flex h-6 w-6 items-center justify-center rounded taut-hover"
          >
            <FilePlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t("tree.newFolder")}
            aria-label={t("tree.newFolder")}
            onClick={() => startCreate("create-dir", rootPath)}
            className="flex h-6 w-6 items-center justify-center rounded taut-hover"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={t("tree.refresh")}
            aria-label={t("tree.refresh")}
            onClick={() => void handleRefresh()}
            className="flex h-6 w-6 items-center justify-center rounded taut-hover"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
          <button
            type="button"
            title={t("sidebar.openFolder")}
            aria-label={t("sidebar.openFolder")}
            onClick={() => void handleOpenFolder()}
            className="flex h-6 w-6 items-center justify-center rounded taut-hover"
          >
            <FolderOpen className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="border-b bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
          {errorMessage}
        </div>
      )}

      {/* Inline create / rename input bar */}
      {inlineAction && (
        <div
          className="border-b px-2 py-1.5"
          style={{
            backgroundColor: "var(--taut-bg)",
            borderColor: "var(--taut-border)",
          }}
        >
          <div className="mb-1 text-[10px] font-medium opacity-70">
            {inlineAction.kind === "create-file"
              ? t("tree.newFile")
              : inlineAction.kind === "create-dir"
                ? t("tree.newFolder")
                : t("tree.rename")}
          </div>
          <input
            ref={inlineInputRef}
            type="text"
            value={inlineAction.value}
            onChange={(e) => setInlineAction({ ...inlineAction, value: e.target.value })}
            onBlur={() => setInlineAction(null)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submitInlineAction();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setInlineAction(null);
              }
            }}
            className="h-7 w-full rounded border px-2 text-xs outline-none focus:ring-2 focus:ring-blue-500/30"
            style={{
              backgroundColor: "var(--taut-bg)",
              borderColor: "var(--taut-accent)",
              color: "var(--taut-text)",
            }}
          />
        </div>
      )}

      {/* Virtualized scroll viewport */}
      <div
        ref={viewportRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenu({ x: e.clientX, y: e.clientY, node: null });
        }}
        onDragOver={(e) => {
          if (!draggedPath) return;
          e.preventDefault();
          setDropTargetPath(rootPath);
        }}
        onDrop={(e) => {
          e.preventDefault();
          void handleDropOnFolder(rootPath);
        }}
        className={`relative min-h-0 flex-1 overflow-y-auto py-1 ${
          dropTargetPath === rootPath ? "bg-blue-500/5" : ""
        }`}
      >
        {rows.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs opacity-60">{t("tree.emptyFolder")}</div>
        ) : (
          <div style={{ height: totalHeight, position: "relative" }}>
            {visibleRows.map((row, idx) => {
              const absoluteIndex = startIndex + idx;
              const isSelected =
                !row.node.isDir && normalizedActive === normalizePathForCompare(row.node.path);
              const isDropHighlight =
                row.node.isDir && dropTargetPath === row.node.path && draggedPath !== row.node.path;

              return (
                <div
                  key={row.node.path}
                  role="treeitem"
                  aria-selected={isSelected}
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    setDraggedPath(row.node.path);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => {
                    setDraggedPath(null);
                    setDropTargetPath(null);
                  }}
                  onDragOver={(e) => {
                    if (!draggedPath || !row.node.isDir) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setDropTargetPath(row.node.path);
                  }}
                  onDrop={(e) => {
                    if (!row.node.isDir) return;
                    e.preventDefault();
                    e.stopPropagation();
                    void handleDropOnFolder(row.node.path);
                  }}
                  onClick={() => void handleSelectFile(row.node)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({ x: e.clientX, y: e.clientY, node: row.node });
                  }}
                  style={{
                    position: "absolute",
                    top: absoluteIndex * ROW_HEIGHT,
                    left: 0,
                    right: 0,
                    height: ROW_HEIGHT,
                    paddingLeft: 8 + row.depth * 14,
                    paddingRight: 8,
                    color: isSelected ? "var(--taut-accent)" : "var(--taut-text)",
                  }}
                  className={`flex cursor-pointer select-none items-center gap-1.5 text-xs transition-colors ${
                    isSelected
                      ? "bg-blue-500/10 font-medium"
                      : isDropHighlight
                        ? "bg-blue-500/15 ring-1 ring-inset ring-blue-500/40"
                        : "taut-hover"
                  }`}
                >
                  {row.node.isDir ? (
                    <>
                      {row.isExpanded ? (
                        <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
                      ) : (
                        <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />
                      )}
                      <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    </>
                  ) : (
                    <>
                      <span className="w-3 shrink-0" />
                      <FileText className="h-3.5 w-3.5 shrink-0 opacity-65" />
                    </>
                  )}
                  <span className="truncate" title={row.node.name}>
                    {row.node.name}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            left: Math.max(8, Math.min(contextMenu.x, window.innerWidth - 204)),
            top: Math.max(8, Math.min(contextMenu.y, window.innerHeight - 220)),
            backgroundColor: "var(--taut-bg)",
            borderColor: "var(--taut-border)",
            color: "var(--taut-text)",
          }}
          className="z-50 w-48 rounded-md border py-1 text-xs shadow-lg"
        >
          {(contextMenu.node === null || contextMenu.node.isDir) && (
            <>
              <button
                type="button"
                onClick={() => startCreate("create-file", contextMenu.node?.path ?? rootPath)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left taut-hover"
              >
                <FilePlus className="h-3.5 w-3.5 opacity-70" />
                <span>{t("tree.newFile")}</span>
              </button>
              <button
                type="button"
                onClick={() => startCreate("create-dir", contextMenu.node?.path ?? rootPath)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left taut-hover"
              >
                <FolderPlus className="h-3.5 w-3.5 opacity-70" />
                <span>{t("tree.newFolder")}</span>
              </button>
              {contextMenu.node && (
                <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
              )}
            </>
          )}

          {contextMenu.node && !contextMenu.node.isDir && (
            <button
              type="button"
              onClick={() => {
                const path = contextMenu.node?.path;
                setContextMenu(null);
                if (path) void openNewWindow(path);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left taut-hover"
            >
              <ExternalLink className="h-3.5 w-3.5 opacity-70" />
              <span>{t("tree.openInNewWindow")}</span>
            </button>
          )}

          {contextMenu.node && (
            <>
              <button
                type="button"
                onClick={() => startRename(contextMenu.node!)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left taut-hover"
              >
                <Pencil className="h-3.5 w-3.5 opacity-70" />
                <span>{t("tree.rename")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.node?.path;
                  setContextMenu(null);
                  if (target) void revealInExplorer(target);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left taut-hover"
              >
                <FolderOpen className="h-3.5 w-3.5 opacity-70" />
                <span>{t("tree.revealInExplorer")}</span>
              </button>
              <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
              <button
                type="button"
                onClick={() => void handleDelete(contextMenu.node!)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-red-600 hover:bg-red-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t("tree.moveToTrash")}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
