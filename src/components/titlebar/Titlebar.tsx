import { getCurrentWindow } from "@tauri-apps/api/window";
import { FilePlus2, PanelLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { EditorCommandId } from "@/components/editor/editor-commands";
import { formatShortcut } from "@/constants/shortcuts";
import { useI18n } from "@/i18n/useI18n";
import {
  exportCurrentDocumentHtml,
  exportCurrentDocumentPandoc,
  importDocumentWithPandoc,
} from "@/services/export-actions";
import { isTauriRuntime, openNewWindow } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useRecentStore } from "@/stores/recentStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { buildMenuGroups, type MenuGroupKey } from "./menu-config";
import { RecentSubmenu } from "./RecentSubmenu";
import { WindowControls } from "./WindowControls";

export interface TitlebarProps {
  onOpenFind: () => void;
  onOpenReplace: () => void;
  onOpenWorkspaceSearch: () => void;
  onExecuteCommand: (commandId: EditorCommandId) => void;
}

export function Titlebar({
  onOpenFind,
  onOpenReplace,
  onOpenWorkspaceSearch,
  onExecuteCommand,
}: TitlebarProps) {
  const platform = useEditorStore((s) => s.platform);
  const title = useEditorStore((s) => s.title);
  const isDirty = useEditorStore((s) => s.isDirty);
  const focusMode = useEditorStore((s) => s.focusMode);
  const typewriterMode = useEditorStore((s) => s.typewriterMode);
  const mode = useEditorStore((s) => s.mode);
  const toggleMode = useEditorStore((s) => s.toggleMode);
  const toggleFocusMode = useEditorStore((s) => s.toggleFocusMode);
  const toggleTypewriterMode = useEditorStore((s) => s.toggleTypewriterMode);
  const showNotice = useEditorStore((s) => s.showNotice);

  const sidebarOpen = useSettingsStore((s) => s.sidebarOpen);
  const toggleSidebarOpen = useSettingsStore((s) => s.toggleSidebarOpen);
  const openSettings = useSettingsStore((s) => s.openSettings);
  const openAbout = useSettingsStore((s) => s.openAbout);
  const openQuickOpen = useSettingsStore((s) => s.openQuickOpen);
  const openPdfExport = useSettingsStore((s) => s.openPdfExport);
  const refreshRecent = useRecentStore((s) => s.refreshRecent);

  const { t, locale } = useI18n();

  const [isMaximized, setIsMaximized] = useState(false);
  const [openMenu, setOpenMenu] = useState<MenuGroupKey | null>(null);
  const [recentSubmenuOpen, setRecentSubmenuOpen] = useState(false);
  const menubarRef = useRef<HTMLDivElement | null>(null);

  const isMac = platform === "macos";
  const inTauri = isTauriRuntime();
  const displayTitle = title ?? t("app.untitled");

  useEffect(() => {
    if (!inTauri) return;
    const prefix = isDirty ? "• " : "";
    void getCurrentWindow().setTitle(`${prefix}${displayTitle} — ${t("app.name")}`);
  }, [displayTitle, inTauri, isDirty, t]);

  useEffect(() => {
    if (!inTauri || isMac) return;
    const win = getCurrentWindow();
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void win.isMaximized().then((maximized) => {
      if (!disposed) {
        setIsMaximized(maximized);
      }
    });
    void win
      .onResized(() => {
        void win.isMaximized().then((maximized) => {
          if (!disposed) {
            setIsMaximized(maximized);
          }
        });
      })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [inTauri, isMac]);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (menubarRef.current && !menubarRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    };
    window.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    if (openMenu === "file") {
      void refreshRecent();
    } else {
      setRecentSubmenuOpen(false);
    }
  }, [openMenu, refreshRecent]);

  const closeAllMenus = () => {
    setRecentSubmenuOpen(false);
    setOpenMenu(null);
  };

  const handleNewWindow = () => {
    setOpenMenu(null);
    void openNewWindow();
  };

  const handleExportHtml = () => {
    setOpenMenu(null);
    void exportCurrentDocumentHtml(t).then((res) => {
      if (res.message) {
        showNotice({ kind: res.ok ? "success" : "error", text: res.message });
      }
    });
  };

  const handleExportPandoc = (format: "docx" | "epub") => {
    setOpenMenu(null);
    void exportCurrentDocumentPandoc(format, t).then((res) => {
      if (res.message) {
        showNotice({ kind: res.ok ? "success" : "error", text: res.message });
      }
    });
  };

  const handleImportPandoc = () => {
    setOpenMenu(null);
    void importDocumentWithPandoc(t).then((res) => {
      if (res.message) {
        showNotice({ kind: res.ok ? "success" : "error", text: res.message });
      }
    });
  };

  const runAction = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  const runCmd = (commandId: EditorCommandId) => {
    setOpenMenu(null);
    onExecuteCommand(commandId);
  };

  const menuGroups = buildMenuGroups({
    t,
    locale,
    isMac,
    sidebarOpen,
    mode,
    focusMode,
    typewriterMode,
    runAction,
    runCmd,
    onNewWindow: handleNewWindow,
    onImportPandoc: handleImportPandoc,
    onExportPdf: openPdfExport,
    onExportHtml: handleExportHtml,
    onExportPandoc: handleExportPandoc,
    onOpenFind,
    onOpenReplace,
    onOpenWorkspaceSearch,
    onOpenQuickOpen: openQuickOpen,
    onOpenSettings: openSettings,
    onOpenAbout: openAbout,
    onToggleSidebar: () => void toggleSidebarOpen(),
    onToggleMode: toggleMode,
    onToggleFocusMode: toggleFocusMode,
    onToggleTypewriterMode: toggleTypewriterMode,
  });

  const sidebarShortcut = formatShortcut("showSidebar", isMac);
  const newWindowShortcut = formatShortcut("newWindow", isMac);

  return (
    <header
      className="taut-no-print relative flex h-9 shrink-0 select-none items-center justify-between border-b text-xs"
      style={{
        backgroundColor: "var(--taut-bg-subtle)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text-muted)",
      }}
    >
      {/* Left: Desktop Menu Bar (Win/Linux) + Sidebar & New Window */}
      <div className={`flex items-center gap-0.5 ${isMac ? "pl-20" : "pl-1.5"}`}>
        {!isMac && (
          <div
            ref={menubarRef}
            role="menubar"
            aria-label={t("menu.ariaLabel")}
            className="flex items-center"
          >
            {menuGroups.map((group) => {
              const isOpen = openMenu === group.key;
              return (
                <div key={group.key} className="relative">
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setOpenMenu((prev) => (prev === group.key ? null : group.key))}
                    onMouseEnter={() => {
                      if (openMenu !== null && openMenu !== group.key) {
                        setOpenMenu(group.key);
                      }
                    }}
                    style={{
                      backgroundColor: isOpen ? "var(--taut-bg-hover)" : "transparent",
                      color: isOpen ? "var(--taut-text)" : "var(--taut-text-muted)",
                    }}
                    className="flex h-7 items-center rounded px-2 text-xs transition-colors taut-hover"
                  >
                    {group.label}
                  </button>

                  {isOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-8 z-50 max-h-[82vh] w-60 overflow-y-auto rounded-md border py-1 shadow-xl"
                      style={{
                        backgroundColor: "var(--taut-bg)",
                        borderColor: "var(--taut-border)",
                        color: "var(--taut-text)",
                      }}
                    >
                      {group.items.map((item, idx) =>
                        item.type === "separator" ? (
                          <div
                            key={`${group.key}-sep-${idx}`}
                            className="my-1 border-t"
                            style={{ borderColor: "var(--taut-border)" }}
                          />
                        ) : item.type === "recent-submenu" ? (
                          <RecentSubmenu
                            key={`${group.key}-recent-submenu`}
                            label={item.label}
                            open={recentSubmenuOpen}
                            onOpenChange={setRecentSubmenuOpen}
                            onCloseAllMenus={closeAllMenus}
                          />
                        ) : (
                          <button
                            key={`${group.key}-${item.label}`}
                            type="button"
                            role="menuitem"
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => {
                              if (recentSubmenuOpen) setRecentSubmenuOpen(false);
                            }}
                            onClick={item.action}
                            className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-xs transition-colors taut-hover"
                          >
                            <span className="flex items-center gap-2 truncate">
                              <span className="inline-block w-3 text-center text-[11px] opacity-80">
                                {item.checked ? "✓" : ""}
                              </span>
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.shortcut && (
                              <span className="shrink-0 font-mono text-[11px] opacity-50">
                                {item.shortcut}
                              </span>
                            )}
                          </button>
                        ),
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div
          className={`${isMac ? "" : "ml-1 border-l pl-1"} flex items-center gap-0.5`}
          style={{ borderColor: "var(--taut-border)" }}
        >
          <button
            type="button"
            title={t("titlebar.toggleSidebar", { shortcut: sidebarShortcut })}
            aria-label={t("titlebar.toggleSidebar", { shortcut: sidebarShortcut })}
            aria-pressed={sidebarOpen}
            onClick={() => void toggleSidebarOpen()}
            style={{
              backgroundColor: sidebarOpen ? "var(--taut-bg-hover)" : "transparent",
              color: sidebarOpen ? "var(--taut-text)" : "var(--taut-text-muted)",
            }}
            className="flex h-7 w-7 items-center justify-center rounded transition-colors"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title={t("titlebar.newWindow", { shortcut: newWindowShortcut })}
            aria-label={t("titlebar.newWindow", { shortcut: newWindowShortcut })}
            onClick={handleNewWindow}
            className="flex h-7 w-7 items-center justify-center rounded transition-colors taut-hover"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Draggable center document title */}
      <div
        data-tauri-drag-region
        onDoubleClick={() => {
          if (inTauri) void getCurrentWindow().toggleMaximize();
        }}
        className="flex h-full min-w-0 flex-1 items-center justify-center gap-1.5 px-3 font-medium"
        style={{ color: "var(--taut-text)" }}
      >
        <span data-tauri-drag-region className="truncate">
          {displayTitle}
        </span>
        {isDirty && (
          <span
            title={t("titlebar.unsavedChanges")}
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: "var(--taut-accent)" }}
          />
        )}
      </div>

      <WindowControls
        isMac={isMac}
        isMaximized={isMaximized}
        focusMode={focusMode}
        typewriterMode={typewriterMode}
        mode={mode}
        onToggleFocusMode={toggleFocusMode}
        onToggleTypewriterMode={toggleTypewriterMode}
        onToggleMode={toggleMode}
        onMinimize={() => {
          if (inTauri) void getCurrentWindow().minimize();
        }}
        onToggleMaximize={() => {
          if (inTauri) void getCurrentWindow().toggleMaximize();
        }}
        onClose={() => {
          if (inTauri) void getCurrentWindow().close();
        }}
      />
    </header>
  );
}
