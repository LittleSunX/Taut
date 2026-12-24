import { FolderTree, ListTree, Search } from "lucide-react";
import { useRef } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";
import type { OutlineHeading } from "@/utils/outline";
import { FileTree } from "./FileTree";
import { Outline } from "./Outline";
import { SearchPanel } from "./SearchPanel";

const MIN_SIDEBAR_WIDTH = 180;
const MAX_SIDEBAR_WIDTH = 480;

export interface SidebarProps {
  onSelectHeading: (heading: OutlineHeading) => void;
  onSelectSearchMatch: (path: string, line: number) => void;
}

export function Sidebar({ onSelectHeading, onSelectSearchMatch }: SidebarProps) {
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
      className="taut-no-print relative flex shrink-0 flex-col border-r text-xs"
    >
      {/* Typora-style segmented Files / Outline / Search tabs */}
      <div
        className="flex h-9 shrink-0 items-center gap-0.5 border-b px-1.5"
        style={{ borderColor: "var(--taut-border)" }}
      >
        {(
          [
            { id: "files", icon: FolderTree, label: t("sidebar.tabFiles") },
            { id: "outline", icon: ListTree, label: t("sidebar.tabOutline") },
            { id: "search", icon: Search, label: t("sidebar.tabSearch") },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                backgroundColor: isActive ? "var(--taut-bg-hover)" : "transparent",
                color: isActive ? "var(--taut-text)" : "var(--taut-text-muted)",
              }}
              className="flex flex-1 items-center justify-center gap-1 rounded py-1 text-[11px] font-medium transition-colors"
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "files" && <FileTree />}
      {activeTab === "outline" && <Outline onSelectHeading={onSelectHeading} />}
      {activeTab === "search" && <SearchPanel onSelectMatch={onSelectSearchMatch} />}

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
