import { Plus, X } from "lucide-react";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { closeTabWithGuard } from "@/services/document-actions";
import { useEditorStore } from "@/stores/editorStore";

export function TabBar() {
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const switchTab = useEditorStore((s) => s.switchTab);
  const openNewTab = useEditorStore((s) => s.openNewTab);
  const reorderTabs = useEditorStore((s) => s.reorderTabs);
  const { t } = useI18n();

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  // Stay completely hidden when only a single document is open to preserve minimalist chrome.
  if (tabs.length <= 1) {
    return null;
  }

  return (
    <div
      role="tablist"
      aria-label={t("tabs.ariaLabel")}
      style={{
        backgroundColor: "var(--taut-bg-subtle)",
        borderColor: "var(--taut-border)",
      }}
      className="taut-no-print flex h-8 shrink-0 select-none items-end gap-0.5 overflow-x-auto border-b px-1.5"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        const isDropTarget = dropTargetId === tab.id && draggingId !== tab.id;
        const label = tab.title ?? t("app.untitled");

        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            draggable
            title={tab.filePath ?? label}
            onDragStart={(e) => {
              setDraggingId(tab.id);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", tab.id);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (draggingId && draggingId !== tab.id) {
                setDropTargetId(tab.id);
              }
            }}
            onDragLeave={() => {
              if (dropTargetId === tab.id) setDropTargetId(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const fromId = draggingId ?? e.dataTransfer.getData("text/plain");
              if (fromId && fromId !== tab.id) {
                reorderTabs(fromId, tab.id);
              }
              setDraggingId(null);
              setDropTargetId(null);
            }}
            onDragEnd={() => {
              setDraggingId(null);
              setDropTargetId(null);
            }}
            onClick={() => switchTab(tab.id)}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                void closeTabWithGuard(tab.id, t);
              }
            }}
            style={{
              backgroundColor: isActive ? "var(--taut-bg)" : "transparent",
              borderColor: isDropTarget
                ? "var(--taut-accent)"
                : isActive
                  ? "var(--taut-border)"
                  : "transparent",
              color: isActive ? "var(--taut-text)" : "var(--taut-text-muted)",
            }}
            className={`group relative flex h-7 max-w-48 min-w-24 shrink-0 cursor-pointer items-center gap-1.5 rounded-t-md border border-b-0 px-2.5 text-xs transition-colors ${
              isActive ? "font-medium" : "taut-hover"
            }`}
          >
            {isActive && (
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px] rounded-t-md"
                style={{ backgroundColor: "var(--taut-accent)" }}
              />
            )}

            <span className="min-w-0 flex-1 truncate">{label}</span>

            {tab.isDirty && (
              <span
                title={t("titlebar.unsavedChanges")}
                className="h-1.5 w-1.5 shrink-0 rounded-full group-hover:hidden"
                style={{ backgroundColor: "var(--taut-accent)" }}
              />
            )}

            <button
              type="button"
              title={t("tabs.closeTab")}
              aria-label={t("tabs.closeTab")}
              onClick={(e) => {
                e.stopPropagation();
                void closeTabWithGuard(tab.id, t);
              }}
              className={`taut-hover flex h-4 w-4 shrink-0 items-center justify-center rounded transition-opacity ${
                tab.isDirty
                  ? "hidden group-hover:flex"
                  : isActive
                    ? "opacity-60 hover:opacity-100"
                    : "opacity-0 group-hover:opacity-70 hover:!opacity-100"
              }`}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}

      <button
        type="button"
        title={t("tabs.newTab")}
        aria-label={t("tabs.newTab")}
        onClick={openNewTab}
        style={{ color: "var(--taut-text-muted)" }}
        className="taut-hover mb-0.5 ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded transition-colors"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
