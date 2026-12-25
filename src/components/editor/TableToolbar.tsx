import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Columns2,
  Rows2,
  Trash2,
} from "lucide-react";
import { useI18n } from "@/i18n/useI18n";
import type { EditorCommandId } from "./editor-commands";

export type TableAlignment = "left" | "center" | "right";

export interface TableToolbarPosition {
  left: number;
  top: number;
  activeAlign: TableAlignment;
}

export interface TableToolbarProps {
  position: TableToolbarPosition | null;
  onExecute: (commandId: EditorCommandId) => void;
}

export function TableToolbar({ position, onExecute }: TableToolbarProps) {
  const { t } = useI18n();

  if (!position) {
    return null;
  }

  const preventFocusSteal = (e: React.MouseEvent) => e.preventDefault();

  return (
    <div
      role="toolbar"
      aria-label={t("table.toolbarAria")}
      style={{
        left: position.left,
        top: position.top,
        backgroundColor: "var(--taut-bg)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text-muted)",
      }}
      className="taut-no-print fixed z-40 flex items-center gap-0.5 rounded-lg border px-1.5 py-1 text-xs shadow-lg"
    >
      {/* Row controls */}
      <button
        type="button"
        title={t("table.addRowBefore")}
        aria-label={t("table.addRowBefore")}
        onMouseDown={preventFocusSteal}
        onClick={() => onExecute("table.addRowBefore")}
        className="taut-hover flex h-6 w-6 items-center justify-center rounded"
      >
        <ArrowUpToLine className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title={t("table.addRowAfter")}
        aria-label={t("table.addRowAfter")}
        onMouseDown={preventFocusSteal}
        onClick={() => onExecute("table.addRowAfter")}
        className="taut-hover flex h-6 w-6 items-center justify-center rounded"
      >
        <ArrowDownToLine className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title={t("table.deleteRow")}
        aria-label={t("table.deleteRow")}
        onMouseDown={preventFocusSteal}
        onClick={() => onExecute("table.deleteRow")}
        className="taut-hover flex h-6 items-center gap-0.5 rounded px-1 text-[10px] hover:text-red-500"
      >
        <Rows2 className="h-3 w-3" />
        <span>×</span>
      </button>

      <div className="mx-1 h-4 w-px" style={{ backgroundColor: "var(--taut-border)" }} />

      {/* Column controls */}
      <button
        type="button"
        title={t("table.addColBefore")}
        aria-label={t("table.addColBefore")}
        onMouseDown={preventFocusSteal}
        onClick={() => onExecute("table.addColBefore")}
        className="taut-hover flex h-6 w-6 items-center justify-center rounded"
      >
        <ArrowLeftToLine className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title={t("table.addColAfter")}
        aria-label={t("table.addColAfter")}
        onMouseDown={preventFocusSteal}
        onClick={() => onExecute("table.addColAfter")}
        className="taut-hover flex h-6 w-6 items-center justify-center rounded"
      >
        <ArrowRightToLine className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title={t("table.deleteCol")}
        aria-label={t("table.deleteCol")}
        onMouseDown={preventFocusSteal}
        onClick={() => onExecute("table.deleteCol")}
        className="taut-hover flex h-6 items-center gap-0.5 rounded px-1 text-[10px] hover:text-red-500"
      >
        <Columns2 className="h-3 w-3" />
        <span>×</span>
      </button>

      <div className="mx-1 h-4 w-px" style={{ backgroundColor: "var(--taut-border)" }} />

      {/* Alignment controls */}
      {(
        [
          {
            align: "left" as const,
            cmd: "table.alignLeft" as const,
            icon: AlignLeft,
            label: t("table.alignLeft"),
          },
          {
            align: "center" as const,
            cmd: "table.alignCenter" as const,
            icon: AlignCenter,
            label: t("table.alignCenter"),
          },
          {
            align: "right" as const,
            cmd: "table.alignRight" as const,
            icon: AlignRight,
            label: t("table.alignRight"),
          },
        ] as const
      ).map((item) => {
        const Icon = item.icon;
        const isActive = position.activeAlign === item.align;
        return (
          <button
            key={item.align}
            type="button"
            aria-pressed={isActive}
            title={item.label}
            aria-label={item.label}
            onMouseDown={preventFocusSteal}
            onClick={() => onExecute(item.cmd)}
            style={{
              backgroundColor: isActive ? "var(--taut-bg-hover)" : "transparent",
              color: isActive ? "var(--taut-accent)" : undefined,
            }}
            className="taut-hover flex h-6 w-6 items-center justify-center rounded"
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}

      <div className="mx-1 h-4 w-px" style={{ backgroundColor: "var(--taut-border)" }} />

      {/* Delete whole table */}
      <button
        type="button"
        title={t("table.deleteTable")}
        aria-label={t("table.deleteTable")}
        onMouseDown={preventFocusSteal}
        onClick={() => onExecute("table.deleteTable")}
        className="flex h-6 w-6 items-center justify-center rounded text-red-500/80 hover:bg-red-500/10 hover:text-red-500"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
