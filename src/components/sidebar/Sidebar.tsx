import { FolderTree, ListTree } from "lucide-react";
import { useRef } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import type { OutlineHeading } from "@/utils/outline";
import { FileTree } from "./FileTree";
import { Outline } from "./Outline";

const MIN_SIDEBAR_WIDTH = 180;
const MAX_SIDEBAR_WIDTH = 480;

export interface SidebarProps {
  onSelectHeading: (heading: OutlineHeading) => void;
}

export function Sidebar({ onSelectHeading }: SidebarProps) {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const sidebarWidth = useSettingsStore((s) => s.sidebarWidth);
  const setSidebarWidth = useSettingsStore((s) => s.setSidebarWidth);
  const commitSidebarWidth = useSettingsStore((s) => s.commitSidebarWidth);
  const { t } = useI18n();

  const draggingRef = useRef(false);

  const handleResizeStart = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    draggingRef.current = true;
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    let latestWidth = startWidth;

    const handleMove = (moveEvent: MouseEvent) => {
      if (!draggingRef.current) return;
      const delta = moveEvent.clientX - startX;
      latestWidth = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, startWidth + delta));
      setSidebarWidth(latestWidth);
    };

    const handleUp = () => {
      draggingRef.current = false;
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
      void commitSidebarWidth(latestWidth);
    };

    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
  };

  return (
    <aside
      style={{
        width: sidebarWidth,
        backgroundColor: "var(--taut-bg-subtle)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text-muted)",
      }}
      className="relative flex shrink-0 flex-col border-r text-xs"
    >
      {/* Typora-style segmented Files / Outline tabs */}
      <div
        className="flex h-9 shrink-0 items-center border-b px-1.5"
        style={{ borderColor: "var(--taut-border)" }}
      >
        <button
          type="button"
          onClick={() => setActiveTab("files")}
          style={{
            backgroundColor: activeTab === "files" ? "var(--taut-bg-hover)" : "transparent",
            color: activeTab === "files" ? "var(--taut-text)" : "var(--taut-text-muted)",
          }}
          className="flex flex-1 items-center justify-center gap-1.5 rounded py-1 text-xs font-medium transition-colors"
        >
          <FolderTree className="h-3.5 w-3.5" />
          <span>{t("sidebar.tabFiles")}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("outline")}
          style={{
            backgroundColor: activeTab === "outline" ? "var(--taut-bg-hover)" : "transparent",
            color: activeTab === "outline" ? "var(--taut-text)" : "var(--taut-text-muted)",
          }}
          className="flex flex-1 items-center justify-center gap-1.5 rounded py-1 text-xs font-medium transition-colors"
        >
          <ListTree className="h-3.5 w-3.5" />
          <span>{t("sidebar.tabOutline")}</span>
        </button>
      </div>

      {activeTab === "files" ? <FileTree /> : <Outline onSelectHeading={onSelectHeading} />}

      {/* Draggable width resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("sidebar.resizeAria")}
        onMouseDown={handleResizeStart}
        className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize transition-colors hover:bg-blue-500/40"
      />
    </aside>
  );
}
