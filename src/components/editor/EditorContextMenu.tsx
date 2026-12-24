import {
  Bold,
  Code,
  Code2,
  Copy,
  Eraser,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Scissors,
  Sigma,
  Strikethrough,
  Table,
  Workflow,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { EditorCommandId } from "./editor-commands";

export interface EditorContextMenuState {
  x: number;
  y: number;
}

export interface EditorContextMenuProps {
  position: EditorContextMenuState | null;
  modKey: string;
  onClose: () => void;
  onExecute: (commandId: EditorCommandId) => void;
}

export function EditorContextMenu({
  position,
  modKey,
  onClose,
  onExecute,
}: EditorContextMenuProps) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement | null>(null);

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

  const menuWidth = 236;
  const menuHeight = 420;
  const left = Math.max(8, Math.min(position.x, window.innerWidth - menuWidth - 8));
  const top = Math.max(8, Math.min(position.y, window.innerHeight - menuHeight - 8));

  const run = (commandId: EditorCommandId) => {
    onClose();
    onExecute(commandId);
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{
        left,
        top,
        width: menuWidth,
        backgroundColor: "var(--taut-bg)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text)",
      }}
      className="fixed z-50 max-h-[82vh] overflow-y-auto rounded-lg border py-1 text-xs shadow-xl"
    >
      {/* Clipboard quick section */}
      <button
        type="button"
        onClick={() => run("edit.cut")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Scissors className="h-3.5 w-3.5 opacity-70" />
          {t("menu.cut")}
        </span>
        <span className="opacity-50">{modKey}+X</span>
      </button>
      <button
        type="button"
        onClick={() => run("edit.copy")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Copy className="h-3.5 w-3.5 opacity-70" />
          {t("menu.copy")}
        </span>
        <span className="opacity-50">{modKey}+C</span>
      </button>
      <button
        type="button"
        onClick={() => run("edit.copyAsMarkdown")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="pl-5">{t("menu.copyAsMarkdown")}</span>
        <span className="opacity-50">{modKey}+Shift+C</span>
      </button>
      <button
        type="button"
        onClick={() => run("edit.paste")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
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
              title={btn.label}
              aria-label={btn.label}
              onClick={() => run(btn.id)}
              className="flex h-7 w-7 items-center justify-center rounded hover:bg-black/10"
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
              title={btn.label}
              aria-label={btn.label}
              onClick={() => run(btn.id)}
              className="flex h-7 flex-1 items-center justify-center rounded border text-[11px] hover:bg-black/5"
              style={{ borderColor: "var(--taut-border)" }}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          );
        })}
        <button
          type="button"
          title={t("menu.paragraph")}
          onClick={() => run("paragraph.paragraph")}
          className="flex h-7 flex-1 items-center justify-center rounded border text-[11px] hover:bg-black/5"
          style={{ borderColor: "var(--taut-border)" }}
        >
          P
        </button>
      </div>

      <button
        type="button"
        onClick={() => run("paragraph.blockquote")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Quote className="h-3.5 w-3.5 opacity-70" />
          {t("menu.blockquote")}
        </span>
        <span className="opacity-50">{modKey}+Shift+Q</span>
      </button>
      <button
        type="button"
        onClick={() => run("paragraph.bulletList")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <List className="h-3.5 w-3.5 opacity-70" />
          {t("menu.bulletList")}
        </span>
        <span className="opacity-50">{modKey}+Shift+]</span>
      </button>
      <button
        type="button"
        onClick={() => run("paragraph.orderedList")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <ListOrdered className="h-3.5 w-3.5 opacity-70" />
          {t("menu.orderedList")}
        </span>
        <span className="opacity-50">{modKey}+Shift+[</span>
      </button>
      <button
        type="button"
        onClick={() => run("paragraph.taskList")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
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
        onClick={() => run("paragraph.table")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Table className="h-3.5 w-3.5 opacity-70" />
          {t("menu.insertTable")}
        </span>
        <span className="opacity-50">{modKey}+T</span>
      </button>
      <button
        type="button"
        onClick={() => run("paragraph.codeBlock")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Code2 className="h-3.5 w-3.5 opacity-70" />
          {t("menu.codeBlock")}
        </span>
        <span className="opacity-50">{modKey}+Shift+K</span>
      </button>
      <button
        type="button"
        onClick={() => run("paragraph.mathBlock")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Sigma className="h-3.5 w-3.5 opacity-70" />
          {t("menu.mathBlock")}
        </span>
        <span className="opacity-50">{modKey}+Shift+M</span>
      </button>
      <button
        type="button"
        onClick={() => run("paragraph.mermaid")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Workflow className="h-3.5 w-3.5 opacity-70" />
          {t("menu.mermaid")}
        </span>
      </button>
      <button
        type="button"
        onClick={() => run("format.image")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Image className="h-3.5 w-3.5 opacity-70" />
          {t("menu.image")}
        </span>
        <span className="opacity-50">{modKey}+Shift+I</span>
      </button>
      <button
        type="button"
        onClick={() => run("paragraph.hr")}
        className="flex w-full items-center justify-between px-3 py-1.5 hover:bg-black/5"
      >
        <span className="flex items-center gap-2">
          <Minus className="h-3.5 w-3.5 opacity-70" />
          {t("menu.horizontalRule")}
        </span>
      </button>
    </div>
  );
}
