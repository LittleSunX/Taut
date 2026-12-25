import { ChevronRight, Clock, FolderOpen, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { openRecentFileWithGuard, openRecentWorkspace } from "@/services/document-actions";
import { useRecentStore } from "@/stores/recentStore";

export interface RecentSubmenuProps {
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAllMenus: () => void;
}

export function RecentSubmenu({ label, open, onOpenChange, onCloseAllMenus }: RecentSubmenuProps) {
  const recentFiles = useRecentStore((s) => s.files);
  const recentWorkspaces = useRecentStore((s) => s.workspaces);
  const clearRecent = useRecentStore((s) => s.clearRecent);
  const { t } = useI18n();

  const triggerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 36, left: 248 });

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const openSubmenu = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const panelWidth = 288;
      const left =
        rect.right + panelWidth + 8 <= window.innerWidth
          ? rect.right - 2
          : Math.max(8, rect.left - panelWidth + 2);
      const top = Math.min(rect.top - 4, Math.max(8, window.innerHeight - 360));
      setPos({ top, left });
    }
    onOpenChange(true);
  };

  const scheduleClose = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      onOpenChange(false);
    }, 140);
  };

  return (
    <div ref={triggerRef} onMouseEnter={openSubmenu} onMouseLeave={scheduleClose}>
      <button
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={openSubmenu}
        style={{
          backgroundColor: open ? "var(--taut-bg-hover)" : "transparent",
        }}
        className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-xs transition-colors taut-hover"
      >
        <span className="flex items-center gap-2 truncate">
          <span className="inline-block w-3 text-center text-[11px] opacity-80" />
          <span className="truncate">{label}</span>
        </span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
      </button>

      {open && (
        <div
          role="menu"
          onMouseEnter={openSubmenu}
          onMouseLeave={scheduleClose}
          style={{
            top: pos.top,
            left: pos.left,
            backgroundColor: "var(--taut-bg)",
            borderColor: "var(--taut-border)",
            color: "var(--taut-text)",
          }}
          className="fixed z-50 max-h-[70vh] w-72 overflow-y-auto rounded-md border py-1 shadow-xl"
        >
          {recentFiles.length === 0 && recentWorkspaces.length === 0 ? (
            <div className="px-3 py-2 text-xs" style={{ color: "var(--taut-text-muted)" }}>
              {t("menu.noRecentItems")}
            </div>
          ) : (
            <>
              {recentFiles.length > 0 && (
                <>
                  <div
                    className="px-3 pb-1 pt-1 text-[10px] font-medium uppercase tracking-wider"
                    style={{ color: "var(--taut-text-muted)" }}
                  >
                    {t("menu.recentFiles")}
                  </div>
                  {recentFiles.map((entry) => (
                    <button
                      key={`recent-file-${entry.path}`}
                      type="button"
                      role="menuitem"
                      title={entry.path}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onCloseAllMenus();
                        void openRecentFileWithGuard(entry.path, t);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors taut-hover"
                    >
                      <Clock className="h-3.5 w-3.5 shrink-0 opacity-60" />
                      <span className="truncate">{entry.name}</span>
                    </button>
                  ))}
                </>
              )}

              {recentFiles.length > 0 && recentWorkspaces.length > 0 && (
                <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
              )}

              {recentWorkspaces.length > 0 && (
                <>
                  <div
                    className="px-3 pb-1 pt-1 text-[10px] font-medium uppercase tracking-wider"
                    style={{ color: "var(--taut-text-muted)" }}
                  >
                    {t("menu.recentWorkspaces")}
                  </div>
                  {recentWorkspaces.map((entry) => (
                    <button
                      key={`recent-ws-${entry.path}`}
                      type="button"
                      role="menuitem"
                      title={entry.path}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        onCloseAllMenus();
                        void openRecentWorkspace(entry.path);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors taut-hover"
                    >
                      <FolderOpen className="h-3.5 w-3.5 shrink-0 opacity-60" />
                      <span className="truncate">{entry.name}</span>
                    </button>
                  ))}
                </>
              )}

              <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
              <button
                type="button"
                role="menuitem"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onCloseAllMenus();
                  void clearRecent();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors taut-hover"
                style={{ color: "var(--taut-text-muted)" }}
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                <span className="truncate">{t("menu.clearRecent")}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
