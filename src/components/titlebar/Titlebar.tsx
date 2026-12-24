import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlignCenterVertical,
  Code2,
  Copy,
  Download,
  FilePlus2,
  Focus,
  FolderOpen,
  FolderTree,
  Menu,
  Minus,
  PanelLeft,
  Printer,
  Save,
  Search,
  Settings,
  Square,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import {
  createNewDocumentWithGuard,
  openDocumentWithGuard,
  openWorkspaceWithDialog,
  saveCurrentDocument,
  saveDocumentAs,
} from "@/services/document-actions";
import {
  exportCurrentDocumentHtml,
  exportCurrentDocumentPandoc,
  exportPrintToPdf,
} from "@/services/export-actions";
import { isTauriRuntime, openNewWindow } from "@/services/tauri-api";
import { useEditorStore } from "@/stores/editorStore";
import { useSettingsStore } from "@/stores/settingsStore";

export interface TitlebarProps {
  onOpenFind: () => void;
  onOpenReplace: () => void;
  onOpenWorkspaceSearch: () => void;
}

export function Titlebar({ onOpenFind, onOpenReplace, onOpenWorkspaceSearch }: TitlebarProps) {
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

  const { t } = useI18n();

  const [isMaximized, setIsMaximized] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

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
    if (!menuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", handleOutsideClick);
    return () => window.removeEventListener("mousedown", handleOutsideClick);
  }, [menuOpen]);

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
    setMenuOpen(false);
    void openNewWindow();
  };

  const handleExportHtml = async () => {
    setMenuOpen(false);
    const res = await exportCurrentDocumentHtml(t);
    if (res.message) {
      showNotice({ kind: res.ok ? "success" : "error", text: res.message });
    }
  };

  const handleExportPandoc = async (format: "docx" | "epub") => {
    setMenuOpen(false);
    const res = await exportCurrentDocumentPandoc(format, t);
    if (res.message) {
      showNotice({ kind: res.ok ? "success" : "error", text: res.message });
    }
  };

  return (
    <header
      className="taut-no-print relative flex h-9 shrink-0 select-none items-center justify-between border-b text-xs"
      style={{
        backgroundColor: "var(--taut-bg-subtle)",
        borderColor: "var(--taut-border)",
        color: "var(--taut-text-muted)",
      }}
    >
      {/* Left controls */}
      <div className={`flex items-center gap-0.5 ${isMac ? "pl-20" : "pl-1.5"}`}>
        {!isMac && (
          <div ref={menuRef} className="relative">
            <button
              type="button"
              aria-label={t("menu.ariaLabel")}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-black/5"
            >
              <Menu className="h-3.5 w-3.5" />
            </button>

            {menuOpen && (
              <div
                className="absolute left-0 top-8 z-50 max-h-[82vh] w-60 overflow-y-auto rounded-md border py-1 shadow-lg"
                style={{
                  backgroundColor: "var(--taut-bg)",
                  borderColor: "var(--taut-border)",
                  color: "var(--taut-text)",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void createNewDocumentWithGuard(t);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="flex items-center gap-2">
                    <FilePlus2 className="h-3.5 w-3.5 opacity-70" />
                    {t("menu.newDocument")}
                  </span>
                  <span className="opacity-50">{modKey}+N</span>
                </button>
                <button
                  type="button"
                  onClick={handleNewWindow}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">{t("menu.newWindow")}</span>
                  <span className="opacity-50">{modKey}+Shift+N</span>
                </button>
                <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void openDocumentWithGuard(t);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="flex items-center gap-2">
                    <FolderOpen className="h-3.5 w-3.5 opacity-70" />
                    {t("menu.open")}
                  </span>
                  <span className="opacity-50">{modKey}+O</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void openWorkspaceWithDialog(t);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="flex items-center gap-2">
                    <FolderTree className="h-3.5 w-3.5 opacity-70" />
                    {t("menu.openFolder")}
                  </span>
                  <span className="opacity-50">{modKey}+Shift+O</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void saveCurrentDocument(t);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="flex items-center gap-2">
                    <Save className="h-3.5 w-3.5 opacity-70" />
                    {t("menu.save")}
                  </span>
                  <span className="opacity-50">{modKey}+S</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void saveDocumentAs(t);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">{t("menu.saveAs")}</span>
                  <span className="opacity-50">{modKey}+Shift+S</span>
                </button>

                <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenFind();
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="flex items-center gap-2">
                    <Search className="h-3.5 w-3.5 opacity-70" />
                    {t("menu.find")}
                  </span>
                  <span className="opacity-50">{modKey}+F</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenReplace();
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">{t("menu.replace")}</span>
                  <span className="opacity-50">{modKey}+H</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenWorkspaceSearch();
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">{t("menu.searchWorkspace")}</span>
                  <span className="opacity-50">{modKey}+Shift+F</span>
                </button>

                <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void exportPrintToPdf();
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="flex items-center gap-2">
                    <Printer className="h-3.5 w-3.5 opacity-70" />
                    {t("menu.exportPdf")}
                  </span>
                  <span className="opacity-50">{modKey}+P</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportHtml()}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="flex items-center gap-2">
                    <Download className="h-3.5 w-3.5 opacity-70" />
                    {t("menu.exportHtml")}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPandoc("docx")}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">{t("menu.exportDocx")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPandoc("epub")}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">{t("menu.exportEpub")}</span>
                </button>

                <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
                <button
                  type="button"
                  onClick={() => {
                    void toggleSidebarOpen();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">
                    {sidebarOpen ? t("menu.hideSidebar") : t("menu.showSidebar")}
                  </span>
                  <span className="opacity-50">{modKey}+Shift+L</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleMode();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">
                    {mode === "source" ? t("menu.wysiwygMode") : t("menu.sourceMode")}
                  </span>
                  <span className="opacity-50">{modKey}+/</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleFocusMode();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">
                    {focusMode ? t("menu.exitFocusMode") : t("menu.focusMode")}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleTypewriterMode();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="pl-5">
                    {typewriterMode ? t("menu.exitTypewriterMode") : t("menu.typewriterMode")}
                  </span>
                </button>
                <div className="my-1 border-t" style={{ borderColor: "var(--taut-border)" }} />
                <button
                  type="button"
                  onClick={() => {
                    openSettings();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs hover:bg-black/5"
                >
                  <span className="flex items-center gap-2">
                    <Settings className="h-3.5 w-3.5 opacity-70" />
                    {t("menu.preferences")}
                  </span>
                  <span className="opacity-50">{modKey}+,</span>
                </button>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          title={t("titlebar.toggleSidebar", { shortcut: `${modKey}+Shift+L` })}
          aria-label={t("titlebar.toggleSidebar", { shortcut: `${modKey}+Shift+L` })}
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
          className="flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-black/5"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Draggable center document title */}
      <div
        data-tauri-drag-region
        onDoubleClick={handleToggleMaximize}
        className="flex h-full flex-1 items-center justify-center gap-1.5 px-4 font-medium"
        style={{ color: "var(--taut-text)" }}
      >
        <span data-tauri-drag-region className="truncate">
          {displayTitle}
        </span>
        {isDirty && (
          <span
            title={t("titlebar.unsavedChanges")}
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: "var(--taut-accent)" }}
          />
        )}
      </div>

      {/* Right quick view controls + Win/Linux window controls */}
      <div className="flex h-full items-center">
        <button
          type="button"
          title={t("titlebar.focusMode")}
          aria-label={t("titlebar.focusMode")}
          onClick={toggleFocusMode}
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-black/5 ${
            focusMode ? "text-blue-600" : ""
          }`}
        >
          <Focus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          title={t("titlebar.typewriterMode")}
          aria-label={t("titlebar.typewriterMode")}
          onClick={toggleTypewriterMode}
          className={`flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-black/5 ${
            typewriterMode ? "text-blue-600" : ""
          }`}
        >
          <AlignCenterVertical className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          title={t("titlebar.toggleSourceMode", { shortcut: `${modKey}+/` })}
          aria-label={t("titlebar.toggleSourceMode", { shortcut: `${modKey}+/` })}
          onClick={toggleMode}
          className={`mr-1 flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-black/5 ${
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
              className="flex h-full w-10 items-center justify-center transition-colors hover:bg-black/5"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={isMaximized ? t("titlebar.restore") : t("titlebar.maximize")}
              onClick={handleToggleMaximize}
              className="flex h-full w-10 items-center justify-center transition-colors hover:bg-black/5"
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
