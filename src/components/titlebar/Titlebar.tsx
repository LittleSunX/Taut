import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlignCenterVertical,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  FilePlus2,
  Focus,
  FolderOpen,
  Minus,
  PanelLeft,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { EditorCommandId } from "@/components/editor/editor-commands";
import { useI18n } from "@/i18n/useI18n";
import {
  createNewDocumentWithGuard,
  openDocumentWithGuard,
  openRecentFileWithGuard,
  openRecentWorkspace,
  openWorkspaceWithDialog,
  saveCurrentDocument,
  saveDocumentAs,
} from "@/services/document-actions";
import {
  exportCurrentDocumentHtml,
  exportCurrentDocumentPandoc,
  exportPrintToPdf,
  importDocumentWithPandoc,
} from "@/services/export-actions";
import { isTauriRuntime, openNewWindow } from "@/services/tauri-api";
import {
  checkForAppUpdates,
  getDocumentationUrl,
  ISSUES_URL,
  openExternalLink,
} from "@/services/updater-actions";
import { useEditorStore } from "@/stores/editorStore";
import { useRecentStore } from "@/stores/recentStore";
import { useSettingsStore } from "@/stores/settingsStore";

type MenuGroupKey = "file" | "edit" | "paragraph" | "format" | "view" | "help";

interface MenuEntry {
  type: "item";
  label: string;
  shortcut?: string;
  checked?: boolean;
  action: () => void;
}

interface MenuSeparator {
  type: "separator";
}

interface MenuRecentSubmenu {
  type: "recent-submenu";
  label: string;
}

type MenuItem = MenuEntry | MenuSeparator | MenuRecentSubmenu;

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

  const recentFiles = useRecentStore((s) => s.files);
  const recentWorkspaces = useRecentStore((s) => s.workspaces);
  const refreshRecent = useRecentStore((s) => s.refreshRecent);
  const clearRecent = useRecentStore((s) => s.clearRecent);

  const { t, locale } = useI18n();

  const [isMaximized, setIsMaximized] = useState(false);
  const [openMenu, setOpenMenu] = useState<MenuGroupKey | null>(null);
  const [recentSubmenuOpen, setRecentSubmenuOpen] = useState(false);
  const [recentSubmenuPos, setRecentSubmenuPos] = useState<{ top: number; left: number }>({
    top: 36,
    left: 248,
  });
  const menubarRef = useRef<HTMLDivElement | null>(null);
  const recentTriggerRef = useRef<HTMLDivElement | null>(null);
  const recentCloseTimerRef = useRef<number | null>(null);

  const isMac = platform === "macos";
  const inTauri = isTauriRuntime();
  const displayTitle = title ?? t("app.untitled");
  const modKey = isMac ? "⌘" : "Ctrl";

  useEffect(() => {
    if (!inTauri) return;
    const prefix = isDirty ? "• " : "";
    void getCurrentWindow().setTitle(`${prefix}${displayTitle} — ${t("app.name")}`);
  }, [displayTitle, inTauri, isDirty, t]);

  useEffect(() => {
    if (!inTauri || isMac) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    void win.isMaximized().then(setIsMaximized);
    void win
      .onResized(() => {
        void win.isMaximized().then(setIsMaximized);
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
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

  useEffect(() => {
    return () => {
      if (recentCloseTimerRef.current !== null) {
        window.clearTimeout(recentCloseTimerRef.current);
      }
    };
  }, []);

  const openRecentSubmenu = () => {
    if (recentCloseTimerRef.current !== null) {
      window.clearTimeout(recentCloseTimerRef.current);
      recentCloseTimerRef.current = null;
    }
    const rect = recentTriggerRef.current?.getBoundingClientRect();
    if (rect) {
      const panelWidth = 288;
      const left =
        rect.right + panelWidth + 8 <= window.innerWidth
          ? rect.right - 2
          : Math.max(8, rect.left - panelWidth + 2);
      const top = Math.min(rect.top - 4, Math.max(8, window.innerHeight - 360));
      setRecentSubmenuPos({ top, left });
    }
    setRecentSubmenuOpen(true);
  };

  const scheduleCloseRecentSubmenu = () => {
    if (recentCloseTimerRef.current !== null) {
      window.clearTimeout(recentCloseTimerRef.current);
    }
    recentCloseTimerRef.current = window.setTimeout(() => {
      recentCloseTimerRef.current = null;
      setRecentSubmenuOpen(false);
    }, 140);
  };

  const closeAllMenus = () => {
    setRecentSubmenuOpen(false);
    setOpenMenu(null);
  };

  const handleMinimize = () => {
    if (inTauri) void getCurrentWindow().minimize();
  };

  const handleToggleMaximize = () => {
    if (inTauri) void getCurrentWindow().toggleMaximize();
  };

  const handleClose = () => {
    if (inTauri) void getCurrentWindow().close();
  };

  const handleNewWindow = () => {
    setOpenMenu(null);
    void openNewWindow();
  };

  const handleExportHtml = async () => {
    setOpenMenu(null);
    const res = await exportCurrentDocumentHtml(t);
    if (res.message) {
      showNotice({ kind: res.ok ? "success" : "error", text: res.message });
    }
  };

  const handleExportPandoc = async (format: "docx" | "epub") => {
    setOpenMenu(null);
    const res = await exportCurrentDocumentPandoc(format, t);
    if (res.message) {
      showNotice({ kind: res.ok ? "success" : "error", text: res.message });
    }
  };

  const handleImportPandoc = async () => {
    setOpenMenu(null);
    const res = await importDocumentWithPandoc(t);
    if (res.message) {
      showNotice({ kind: res.ok ? "success" : "error", text: res.message });
    }
  };

  const runAction = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  const runCmd = (commandId: EditorCommandId) => {
    setOpenMenu(null);
    onExecuteCommand(commandId);
  };

  const menuGroups: { key: MenuGroupKey; label: string; items: MenuItem[] }[] = [
    {
      key: "file",
      label: t("menu.barFile"),
      items: [
        {
          type: "item",
          label: t("menu.newDocument"),
          shortcut: `${modKey}+N`,
          action: () => runAction(() => void createNewDocumentWithGuard(t)),
        },
        {
          type: "item",
          label: t("menu.newWindow"),
          shortcut: `${modKey}+Shift+N`,
          action: handleNewWindow,
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.open"),
          shortcut: `${modKey}+O`,
          action: () => runAction(() => void openDocumentWithGuard(t)),
        },
        {
          type: "item",
          label: t("menu.openFolder"),
          shortcut: `${modKey}+Shift+O`,
          action: () => runAction(() => void openWorkspaceWithDialog(t)),
        },
        {
          type: "item",
          label: t("menu.quickOpen"),
          shortcut: `${modKey}+E`,
          action: () => runAction(() => openQuickOpen()),
        },
        {
          type: "recent-submenu",
          label: t("menu.openRecent"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.save"),
          shortcut: `${modKey}+S`,
          action: () => runAction(() => void saveCurrentDocument(t)),
        },
        {
          type: "item",
          label: t("menu.saveAs"),
          shortcut: `${modKey}+Shift+S`,
          action: () => runAction(() => void saveDocumentAs(t)),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.importFile"),
          action: () => void handleImportPandoc(),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.exportPdf"),
          shortcut: `${modKey}+P`,
          action: () => runAction(() => void exportPrintToPdf()),
        },
        {
          type: "item",
          label: t("menu.exportHtml"),
          action: () => void handleExportHtml(),
        },
        {
          type: "item",
          label: t("menu.exportDocx"),
          action: () => void handleExportPandoc("docx"),
        },
        {
          type: "item",
          label: t("menu.exportEpub"),
          action: () => void handleExportPandoc("epub"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.preferences"),
          shortcut: `${modKey}+,`,
          action: () => runAction(() => openSettings()),
        },
      ],
    },
    {
      key: "edit",
      label: t("menu.barEdit"),
      items: [
        {
          type: "item",
          label: t("menu.undo"),
          shortcut: `${modKey}+Z`,
          action: () => runCmd("edit.undo"),
        },
        {
          type: "item",
          label: t("menu.redo"),
          shortcut: isMac ? `${modKey}+Shift+Z` : `${modKey}+Y`,
          action: () => runCmd("edit.redo"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.cut"),
          shortcut: `${modKey}+X`,
          action: () => runCmd("edit.cut"),
        },
        {
          type: "item",
          label: t("menu.copy"),
          shortcut: `${modKey}+C`,
          action: () => runCmd("edit.copy"),
        },
        {
          type: "item",
          label: t("menu.copyAsMarkdown"),
          shortcut: `${modKey}+Shift+C`,
          action: () => runCmd("edit.copyAsMarkdown"),
        },
        {
          type: "item",
          label: t("menu.copyAsRichText"),
          action: () => runCmd("edit.copyAsRichText"),
        },
        {
          type: "item",
          label: t("menu.paste"),
          shortcut: `${modKey}+V`,
          action: () => runCmd("edit.paste"),
        },
        {
          type: "item",
          label: t("menu.selectAll"),
          shortcut: `${modKey}+A`,
          action: () => runCmd("edit.selectAll"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.moveBlockUp"),
          shortcut: isMac ? "⌥+↑" : "Alt+↑",
          action: () => runCmd("edit.moveBlockUp"),
        },
        {
          type: "item",
          label: t("menu.moveBlockDown"),
          shortcut: isMac ? "⌥+↓" : "Alt+↓",
          action: () => runCmd("edit.moveBlockDown"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.find"),
          shortcut: `${modKey}+F`,
          action: () => runAction(onOpenFind),
        },
        {
          type: "item",
          label: t("menu.replace"),
          shortcut: `${modKey}+H`,
          action: () => runAction(onOpenReplace),
        },
        {
          type: "item",
          label: t("menu.searchWorkspace"),
          shortcut: `${modKey}+Shift+F`,
          action: () => runAction(onOpenWorkspaceSearch),
        },
      ],
    },
    {
      key: "paragraph",
      label: t("menu.barParagraph"),
      items: [
        {
          type: "item",
          label: t("menu.heading1"),
          shortcut: `${modKey}+1`,
          action: () => runCmd("paragraph.heading1"),
        },
        {
          type: "item",
          label: t("menu.heading2"),
          shortcut: `${modKey}+2`,
          action: () => runCmd("paragraph.heading2"),
        },
        {
          type: "item",
          label: t("menu.heading3"),
          shortcut: `${modKey}+3`,
          action: () => runCmd("paragraph.heading3"),
        },
        {
          type: "item",
          label: t("menu.heading4"),
          shortcut: `${modKey}+4`,
          action: () => runCmd("paragraph.heading4"),
        },
        {
          type: "item",
          label: t("menu.heading5"),
          shortcut: `${modKey}+5`,
          action: () => runCmd("paragraph.heading5"),
        },
        {
          type: "item",
          label: t("menu.heading6"),
          shortcut: `${modKey}+6`,
          action: () => runCmd("paragraph.heading6"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.paragraph"),
          shortcut: `${modKey}+0`,
          action: () => runCmd("paragraph.paragraph"),
        },
        {
          type: "item",
          label: t("menu.upgradeHeading"),
          shortcut: `${modKey}+=`,
          action: () => runCmd("paragraph.upgradeHeading"),
        },
        {
          type: "item",
          label: t("menu.downgradeHeading"),
          shortcut: `${modKey}+-`,
          action: () => runCmd("paragraph.downgradeHeading"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.insertTable"),
          shortcut: `${modKey}+T`,
          action: () => runCmd("paragraph.table"),
        },
        {
          type: "item",
          label: t("menu.codeBlock"),
          shortcut: `${modKey}+Shift+K`,
          action: () => runCmd("paragraph.codeBlock"),
        },
        {
          type: "item",
          label: t("menu.mathBlock"),
          shortcut: `${modKey}+Shift+M`,
          action: () => runCmd("paragraph.mathBlock"),
        },
        {
          type: "item",
          label: t("menu.mermaid"),
          action: () => runCmd("paragraph.mermaid"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.blockquote"),
          shortcut: `${modKey}+Shift+Q`,
          action: () => runCmd("paragraph.blockquote"),
        },
        {
          type: "item",
          label: t("menu.callout"),
          action: () => runCmd("paragraph.callout"),
        },
        {
          type: "item",
          label: t("menu.toc"),
          action: () => runCmd("paragraph.toc"),
        },
        {
          type: "item",
          label: t("menu.orderedList"),
          shortcut: `${modKey}+Shift+[`,
          action: () => runCmd("paragraph.orderedList"),
        },
        {
          type: "item",
          label: t("menu.bulletList"),
          shortcut: `${modKey}+Shift+]`,
          action: () => runCmd("paragraph.bulletList"),
        },
        {
          type: "item",
          label: t("menu.taskList"),
          shortcut: `${modKey}+Shift+X`,
          action: () => runCmd("paragraph.taskList"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.horizontalRule"),
          action: () => runCmd("paragraph.hr"),
        },
      ],
    },
    {
      key: "format",
      label: t("menu.barFormat"),
      items: [
        {
          type: "item",
          label: t("menu.bold"),
          shortcut: `${modKey}+B`,
          action: () => runCmd("format.bold"),
        },
        {
          type: "item",
          label: t("menu.italic"),
          shortcut: `${modKey}+I`,
          action: () => runCmd("format.italic"),
        },
        {
          type: "item",
          label: t("menu.strikethrough"),
          shortcut: "Alt+Shift+5",
          action: () => runCmd("format.strikethrough"),
        },
        {
          type: "item",
          label: t("menu.highlight"),
          action: () => runCmd("format.highlight"),
        },
        {
          type: "item",
          label: t("menu.inlineCode"),
          shortcut: `${modKey}+Shift+\``,
          action: () => runCmd("format.inlineCode"),
        },
        {
          type: "item",
          label: t("menu.inlineMath"),
          action: () => runCmd("format.inlineMath"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.link"),
          shortcut: `${modKey}+K`,
          action: () => runCmd("format.link"),
        },
        {
          type: "item",
          label: t("menu.image"),
          shortcut: `${modKey}+Shift+I`,
          action: () => runCmd("format.image"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.clearFormat"),
          shortcut: `${modKey}+\\`,
          action: () => runCmd("format.clearFormat"),
        },
      ],
    },
    {
      key: "view",
      label: t("menu.barView"),
      items: [
        {
          type: "item",
          label: sidebarOpen ? t("menu.hideSidebar") : t("menu.showSidebar"),
          shortcut: `${modKey}+Shift+L`,
          checked: sidebarOpen,
          action: () => runAction(() => void toggleSidebarOpen()),
        },
        {
          type: "item",
          label: mode === "source" ? t("menu.wysiwygMode") : t("menu.sourceMode"),
          shortcut: `${modKey}+/`,
          checked: mode === "source",
          action: () => runAction(toggleMode),
        },
        { type: "separator" },
        {
          type: "item",
          label: focusMode ? t("menu.exitFocusMode") : t("menu.focusMode"),
          checked: focusMode,
          action: () => runAction(toggleFocusMode),
        },
        {
          type: "item",
          label: typewriterMode ? t("menu.exitTypewriterMode") : t("menu.typewriterMode"),
          checked: typewriterMode,
          action: () => runAction(toggleTypewriterMode),
        },
      ],
    },
    {
      key: "help",
      label: t("menu.barHelp"),
      items: [
        {
          type: "item",
          label: t("menu.shortcuts"),
          action: () => runAction(() => openSettings("shortcuts")),
        },
        {
          type: "item",
          label: t("menu.documentation"),
          action: () => runAction(() => void openExternalLink(getDocumentationUrl(locale))),
        },
        {
          type: "item",
          label: t("menu.reportIssue"),
          action: () => runAction(() => void openExternalLink(ISSUES_URL)),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.checkUpdates"),
          action: () =>
            runAction(() => {
              openSettings("general");
              void checkForAppUpdates({ silent: false, t });
            }),
        },
        {
          type: "item",
          label: t("menu.about"),
          action: () => runAction(openAbout),
        },
      ],
    },
  ];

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
                    onMouseDown={(e) => {
                      // Prevent stealing selection from the editor before clicking menu commands
                      e.preventDefault();
                    }}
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
                          <div
                            key={`${group.key}-recent-submenu`}
                            ref={recentTriggerRef}
                            onMouseEnter={openRecentSubmenu}
                            onMouseLeave={scheduleCloseRecentSubmenu}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              aria-haspopup="menu"
                              aria-expanded={recentSubmenuOpen}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={openRecentSubmenu}
                              style={{
                                backgroundColor: recentSubmenuOpen
                                  ? "var(--taut-bg-hover)"
                                  : "transparent",
                              }}
                              className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-xs transition-colors taut-hover"
                            >
                              <span className="flex items-center gap-2 truncate">
                                <span className="inline-block w-3 text-center text-[11px] opacity-80" />
                                <span className="truncate">{item.label}</span>
                              </span>
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                            </button>

                            {recentSubmenuOpen && (
                              <div
                                role="menu"
                                onMouseEnter={openRecentSubmenu}
                                onMouseLeave={scheduleCloseRecentSubmenu}
                                style={{
                                  top: recentSubmenuPos.top,
                                  left: recentSubmenuPos.left,
                                  backgroundColor: "var(--taut-bg)",
                                  borderColor: "var(--taut-border)",
                                  color: "var(--taut-text)",
                                }}
                                className="fixed z-50 max-h-[70vh] w-72 overflow-y-auto rounded-md border py-1 shadow-xl"
                              >
                                {recentFiles.length === 0 && recentWorkspaces.length === 0 ? (
                                  <div
                                    className="px-3 py-2 text-xs"
                                    style={{ color: "var(--taut-text-muted)" }}
                                  >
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
                                              closeAllMenus();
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
                                      <div
                                        className="my-1 border-t"
                                        style={{ borderColor: "var(--taut-border)" }}
                                      />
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
                                              closeAllMenus();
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

                                    <div
                                      className="my-1 border-t"
                                      style={{ borderColor: "var(--taut-border)" }}
                                    />
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => {
                                        closeAllMenus();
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
            title={t("titlebar.toggleSidebar", { shortcut: `${modKey}+Shift+L` })}
            aria-label={t("titlebar.toggleSidebar", { shortcut: `${modKey}+Shift+L` })}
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
            title={t("titlebar.newWindow", { shortcut: `${modKey}+Shift+N` })}
            aria-label={t("titlebar.newWindow", { shortcut: `${modKey}+Shift+N` })}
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
        onDoubleClick={handleToggleMaximize}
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

      {/* Right quick view controls + Win/Linux window controls */}
      <div className="flex h-full shrink-0 items-center">
        <button
          type="button"
          title={t("titlebar.focusMode")}
          aria-label={t("titlebar.focusMode")}
          aria-pressed={focusMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleFocusMode}
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors taut-hover ${
            focusMode ? "text-blue-600" : ""
          }`}
        >
          <Focus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          title={t("titlebar.typewriterMode")}
          aria-label={t("titlebar.typewriterMode")}
          aria-pressed={typewriterMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleTypewriterMode}
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors taut-hover ${
            typewriterMode ? "text-blue-600" : ""
          }`}
        >
          <AlignCenterVertical className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          title={t("titlebar.toggleSourceMode", { shortcut: `${modKey}+/` })}
          aria-label={t("titlebar.toggleSourceMode", { shortcut: `${modKey}+/` })}
          aria-pressed={mode === "source"}
          onClick={toggleMode}
          className={`mr-1 flex h-7 w-7 items-center justify-center rounded transition-colors taut-hover ${
            mode === "source" ? "text-blue-600" : ""
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
        </button>

        {!isMac && (
          <div
            className="flex h-full items-center border-l pl-0.5"
            style={{ borderColor: "var(--taut-border)" }}
          >
            <button
              type="button"
              aria-label={t("titlebar.minimize")}
              onClick={handleMinimize}
              className="flex h-full w-10 items-center justify-center transition-colors taut-hover"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={isMaximized ? t("titlebar.restore") : t("titlebar.maximize")}
              onClick={handleToggleMaximize}
              className="flex h-full w-10 items-center justify-center transition-colors taut-hover"
            >
              {isMaximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
            </button>
            <button
              type="button"
              aria-label={t("titlebar.close")}
              onClick={handleClose}
              className="flex h-full w-10 items-center justify-center transition-colors hover:bg-red-500 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
