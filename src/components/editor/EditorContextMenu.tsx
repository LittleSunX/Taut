import {
  Bold,
  Code,
  Code2,
  Copy,
  Eraser,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image,
  Info,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  ListTree,
  Minus,
  Quote,
  Scissors,
  Sigma,
  Strikethrough,
  Table,
  Trash2,
  Workflow,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { EditorCommandId } from "./editor-commands";
import { BLOCK_COPY_EVENT, BLOCK_DELETE_EVENT } from "./milkdown/blockNodeUtils";

export interface ContextMenuBlockTarget {
  kind: "codeBlock" | "mermaid" | "mathBlock" | "toc" | "table";
  element: HTMLElement;
}

export interface EditorContextMenuState {
  x: number;
  y: number;
  blockTarget?: ContextMenuBlockTarget | null;
}

export interface EditorContextMenuProps {
  position: EditorContextMenuState | null;
  modKey: string;
  onClose: () => void;
  onExecute: (commandId: EditorCommandId) => void;
}

const VIEWPORT_MARGIN = 8;
const MENU_WIDTH = 236;

export function EditorContextMenu({
  position,
  modKey,
  onClose,
  onExecute,
}: EditorContextMenuProps) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; maxHeight: number }>({
    left: VIEWPORT_MARGIN,
    top: VIEWPORT_MARGIN,
    maxHeight: 520,
  });

  useLayoutEffect(() => {
    if (!position) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxHeight = Math.max(160, vh - VIEWPORT_MARGIN * 2);
    const el = menuRef.current;
    const measuredWidth = el ? el.offsetWidth : MENU_WIDTH;
    const measuredHeight = el ? Math.min(el.scrollHeight, maxHeight) : Math.min(540, maxHeight);

    let left = position.x;
    if (left + measuredWidth + VIEWPORT_MARGIN > vw) {
      left = position.x - measuredWidth;
    }
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - measuredWidth - VIEWPORT_MARGIN));

    let top = position.y;
    if (top + measuredHeight + VIEWPORT_MARGIN > vh) {
      const flippedTop = position.y - measuredHeight;
      top = flippedTop >= VIEWPORT_MARGIN ? flippedTop : vh - measuredHeight - VIEWPORT_MARGIN;
    }
    top = Math.max(VIEWPORT_MARGIN, Math.min(top, vh - measuredHeight - VIEWPORT_MARGIN));

    setCoords({ left, top, maxHeight });
  }, [position]);

  useEffect(() => {
    if (!position) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, position]);

  if (!position) {
    return null;
  }

  const run = (commandId: EditorCommandId) => {
    onClose();
    onExecute(commandId);
  };

  const blockTarget = position.blockTarget ?? null;

  const handleCopyBlock = () => {
    if (!blockTarget) return;
    onClose();
    blockTarget.element.dispatchEvent(new CustomEvent(BLOCK_COPY_EVENT));
  };

  const handleDeleteBlock = () => {
    if (!blockTarget) return;
    onClose();
    if (blockTarget.kind === "table") {
      onExecute("table.deleteTable");
      return;
    }
    blockTarget.element.dispatchEvent(new CustomEvent(BLOCK_DELETE_EVENT));
  };

  const deleteBlockLabel =
    blockTarget?.kind === "codeBlock"
      ? t("block.deleteCodeBlock")
      : blockTarget?.kind === "mermaid"
        ? t("block.deleteMermaid")
        : blockTarget?.kind === "mathBlock"
          ? t("block.deleteMathBlock")
          : blockTarget?.kind === "toc"
            ? t("block.deleteToc")
            : blockTarget?.kind === "table"
              ? t("table.deleteTable")
              : null;

  const copyBlockLabel =
    blockTarget?.kind === "codeBlock"
      ? t("block.copyCodeBlock")
      : blockTarget?.kind === "mermaid"
        ? t("block.copyMermaid")
        : blockTarget?.kind === "mathBlock"
          ? t("block.copyMathBlock")
          : null;

  const preventFocusSteal = (e: React.MouseEvent) => e.preventDefault();

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{
        left: coords.left,
        top: coords.top,
        width: MENU_WIDTH,
        maxHeight: coords.maxHeight,
        backgroundColor: "var(--taut-bg)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text)",
      }}
      className="fixed z-50 overflow-y-auto rounded-lg border py-1 text-xs shadow-xl"
    >
      {/* Contextual block actions when right-clicking a code block, diagram, math block, or table */}
      {blockTarget && deleteBlockLabel && (
        <>
          {copyBlockLabel && (
            <button
              type="button"
              role="menuitem"
              onMouseDown={preventFocusSteal}
              onClick={handleCopyBlock}
              className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
            >
              <span className="flex items-center gap-2">
                <Copy className="h-3.5 w-3.5 opacity-70" />
                {copyBlockLabel}
              </span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onMouseDown={preventFocusSteal}
            onClick={handleDeleteBlock}
            className="flex w-full items-center justify-between px-3 py-1.5 text-red-500 transition-colors hover:bg-red-500/10"
          >
            <span className="flex items-center gap-2 font-medium">
              <Trash2 className="h-3.5 w-3.5" />
              {deleteBlockLabel}
            </span>
          </button>
          <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
        </>
      )}

      {/* Clipboard quick section */}
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("edit.cut")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Scissors className="h-3.5 w-3.5 opacity-70" />
          {t("menu.cut")}
        </span>
        <span className="opacity-50">{modKey}+X</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("edit.copy")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Copy className="h-3.5 w-3.5 opacity-70" />
          {t("menu.copy")}
        </span>
        <span className="opacity-50">{modKey}+C</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("edit.copyAsMarkdown")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="pl-5">{t("menu.copyAsMarkdown")}</span>
        <span className="opacity-50">{modKey}+Shift+C</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("edit.copyAsRichText")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="pl-5">{t("menu.copyAsRichText")}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("edit.paste")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="pl-5">{t("menu.paste")}</span>
        <span className="opacity-50">{modKey}+V</span>
      </button>

      <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />

      {/* Format quick row */}
      <div
        className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide opacity-60"
        style={{ color: "var(--taut-text-muted)" }}
      >
        {t("context.format")}
      </div>
      <div className="flex items-center justify-between gap-1 px-2.5 pb-1">
        {(
          [
            { id: "format.bold", icon: Bold, label: t("menu.bold") },
            { id: "format.italic", icon: Italic, label: t("menu.italic") },
            { id: "format.strikethrough", icon: Strikethrough, label: t("menu.strikethrough") },
            { id: "format.highlight", icon: Highlighter, label: t("menu.highlight") },
            { id: "format.inlineCode", icon: Code, label: t("menu.inlineCode") },
            { id: "format.link", icon: Link2, label: t("menu.link") },
            { id: "format.clearFormat", icon: Eraser, label: t("menu.clearFormat") },
          ] as const
        ).map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.id}
              type="button"
              role="menuitem"
              title={btn.label}
              aria-label={btn.label}
              onMouseDown={preventFocusSteal}
              onClick={() => run(btn.id)}
              className="taut-hover flex h-7 w-7 items-center justify-center rounded"
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          );
        })}
      </div>

      <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />

      {/* Paragraph & Insert */}
      <div
        className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide opacity-60"
        style={{ color: "var(--taut-text-muted)" }}
      >
        {t("context.paragraph")}
      </div>
      <div className="flex items-center gap-1 px-2.5 pb-1">
        {(
          [
            { id: "paragraph.heading1", icon: Heading1, label: t("menu.heading1") },
            { id: "paragraph.heading2", icon: Heading2, label: t("menu.heading2") },
            { id: "paragraph.heading3", icon: Heading3, label: t("menu.heading3") },
          ] as const
        ).map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.id}
              type="button"
              role="menuitem"
              title={btn.label}
              aria-label={btn.label}
              onMouseDown={preventFocusSteal}
              onClick={() => run(btn.id)}
              className="taut-hover flex h-7 flex-1 items-center justify-center rounded border text-[11px]"
              style={{ borderColor: "var(--taut-border)" }}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          );
        })}
        <button
          type="button"
          role="menuitem"
          title={t("menu.paragraph")}
          onMouseDown={preventFocusSteal}
          onClick={() => run("paragraph.paragraph")}
          className="taut-hover flex h-7 flex-1 items-center justify-center rounded border text-[11px]"
          style={{ borderColor: "var(--taut-border)" }}
        >
          P
        </button>
      </div>

      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.blockquote")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Quote className="h-3.5 w-3.5 opacity-70" />
          {t("menu.blockquote")}
        </span>
        <span className="opacity-50">{modKey}+Shift+Q</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.callout")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Info className="h-3.5 w-3.5 opacity-70" />
          {t("menu.callout")}
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.toc")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <ListTree className="h-3.5 w-3.5 opacity-70" />
          {t("menu.toc")}
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.bulletList")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <List className="h-3.5 w-3.5 opacity-70" />
          {t("menu.bulletList")}
        </span>
        <span className="opacity-50">{modKey}+Shift+]</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.orderedList")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <ListOrdered className="h-3.5 w-3.5 opacity-70" />
          {t("menu.orderedList")}
        </span>
        <span className="opacity-50">{modKey}+Shift+[</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.taskList")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <ListChecks className="h-3.5 w-3.5 opacity-70" />
          {t("menu.taskList")}
        </span>
        <span className="opacity-50">{modKey}+Shift+X</span>
      </button>

      <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />

      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.table")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Table className="h-3.5 w-3.5 opacity-70" />
          {t("menu.insertTable")}
        </span>
        <span className="opacity-50">{modKey}+T</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.codeBlock")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Code2 className="h-3.5 w-3.5 opacity-70" />
          {t("menu.codeBlock")}
        </span>
        <span className="opacity-50">{modKey}+Shift+K</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.mathBlock")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Sigma className="h-3.5 w-3.5 opacity-70" />
          {t("menu.mathBlock")}
        </span>
        <span className="opacity-50">{modKey}+Shift+M</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.mermaid")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Workflow className="h-3.5 w-3.5 opacity-70" />
          {t("menu.mermaid")}
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("format.image")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Image className="h-3.5 w-3.5 opacity-70" />
          {t("menu.image")}
        </span>
        <span className="opacity-50">{modKey}+Shift+I</span>
      </button>
      <button
        type="button"
        role="menuitem"
        onMouseDown={preventFocusSteal}
        onClick={() => run("paragraph.hr")}
        className="taut-hover flex w-full items-center justify-between px-3 py-1.5"
      >
        <span className="flex items-center gap-2">
          <Minus className="h-3.5 w-3.5 opacity-70" />
          {t("menu.horizontalRule")}
        </span>
      </button>
    </div>
  );
}
