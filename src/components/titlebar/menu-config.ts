import type { EditorCommandId } from "@/components/editor/editor-commands";
import { formatShortcut } from "@/constants/shortcuts";
import type { Locale, TranslationKey } from "@/i18n";
import {
  createNewDocumentWithGuard,
  openDocumentWithGuard,
  openWorkspaceWithDialog,
  saveCurrentDocument,
  saveDocumentAs,
} from "@/services/document-actions";
import { exportPrintToPdf } from "@/services/export-actions";
import {
  getDocumentationUrl,
  ISSUES_URL,
  openExternalLink,
  openUpdateDialogAndCheck,
} from "@/services/updater-actions";
import type { EditorMode } from "@/stores/editorStore";
import type { SettingsTab } from "@/stores/settingsStore";

export type MenuGroupKey = "file" | "edit" | "paragraph" | "format" | "view" | "help";

export interface MenuEntry {
  type: "item";
  label: string;
  shortcut?: string;
  checked?: boolean;
  action: () => void;
}

export interface MenuSeparator {
  type: "separator";
}

export interface MenuRecentSubmenu {
  type: "recent-submenu";
  label: string;
}

export type MenuItem = MenuEntry | MenuSeparator | MenuRecentSubmenu;

export interface MenuGroup {
  key: MenuGroupKey;
  label: string;
  items: MenuItem[];
}

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export interface BuildMenuGroupsParams {
  t: TranslateFn;
  locale: Locale;
  isMac: boolean;
  sidebarOpen: boolean;
  mode: EditorMode;
  focusMode: boolean;
  typewriterMode: boolean;
  runAction: (fn: () => void) => void;
  runCmd: (commandId: EditorCommandId) => void;
  onNewWindow: () => void;
  onImportPandoc: () => void;
  onExportPdf: () => void;
  onExportHtml: () => void;
  onExportPandoc: (format: "docx" | "epub") => void;
  onOpenFind: () => void;
  onOpenReplace: () => void;
  onOpenWorkspaceSearch: () => void;
  onOpenQuickOpen: () => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  onOpenAbout: () => void;
  onToggleSidebar: () => void;
  onToggleMode: () => void;
  onToggleFocusMode: () => void;
  onToggleTypewriterMode: () => void;
}

export function buildMenuGroups(params: BuildMenuGroupsParams): MenuGroup[] {
  const {
    t,
    locale,
    isMac,
    sidebarOpen,
    mode,
    focusMode,
    typewriterMode,
    runAction,
    runCmd,
    onNewWindow,
    onImportPandoc,
    onExportPdf,
    onExportHtml,
    onExportPandoc,
    onOpenFind,
    onOpenReplace,
    onOpenWorkspaceSearch,
    onOpenQuickOpen,
    onOpenSettings,
    onOpenAbout,
    onToggleSidebar,
    onToggleMode,
    onToggleFocusMode,
    onToggleTypewriterMode,
  } = params;

  const sc = (id: Parameters<typeof formatShortcut>[0]) => formatShortcut(id, isMac);

  return [
    {
      key: "file",
      label: t("menu.barFile"),
      items: [
        {
          type: "item",
          label: t("menu.newDocument"),
          shortcut: sc("newDocument"),
          action: () => runAction(() => void createNewDocumentWithGuard(t)),
        },
        {
          type: "item",
          label: t("menu.newWindow"),
          shortcut: sc("newWindow"),
          action: onNewWindow,
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.open"),
          shortcut: sc("open"),
          action: () => runAction(() => void openDocumentWithGuard(t)),
        },
        {
          type: "item",
          label: t("menu.openFolder"),
          shortcut: sc("openFolder"),
          action: () => runAction(() => void openWorkspaceWithDialog(t)),
        },
        {
          type: "item",
          label: t("menu.quickOpen"),
          shortcut: sc("quickOpen"),
          action: () => runAction(onOpenQuickOpen),
        },
        {
          type: "recent-submenu",
          label: t("menu.openRecent"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.save"),
          shortcut: sc("save"),
          action: () => runAction(() => void saveCurrentDocument(t)),
        },
        {
          type: "item",
          label: t("menu.saveAs"),
          shortcut: sc("saveAs"),
          action: () => runAction(() => void saveDocumentAs(t)),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.importFile"),
          action: onImportPandoc,
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.exportPdf"),
          action: () => runAction(onExportPdf),
        },
        {
          type: "item",
          label: t("menu.exportHtml"),
          action: onExportHtml,
        },
        {
          type: "item",
          label: t("menu.exportDocx"),
          action: () => onExportPandoc("docx"),
        },
        {
          type: "item",
          label: t("menu.exportEpub"),
          action: () => onExportPandoc("epub"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.print"),
          shortcut: sc("exportPdf"),
          action: () => runAction(() => void exportPrintToPdf()),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.preferences"),
          shortcut: sc("preferences"),
          action: () => runAction(() => onOpenSettings()),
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
          shortcut: sc("undo"),
          action: () => runCmd("edit.undo"),
        },
        {
          type: "item",
          label: t("menu.redo"),
          shortcut: sc("redo"),
          action: () => runCmd("edit.redo"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.cut"),
          shortcut: sc("cut"),
          action: () => runCmd("edit.cut"),
        },
        {
          type: "item",
          label: t("menu.copy"),
          shortcut: sc("copy"),
          action: () => runCmd("edit.copy"),
        },
        {
          type: "item",
          label: t("menu.copyAsMarkdown"),
          shortcut: sc("copyAsMarkdown"),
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
          shortcut: sc("paste"),
          action: () => runCmd("edit.paste"),
        },
        {
          type: "item",
          label: t("menu.selectAll"),
          shortcut: sc("selectAll"),
          action: () => runCmd("edit.selectAll"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.moveBlockUp"),
          shortcut: sc("moveBlockUp"),
          action: () => runCmd("edit.moveBlockUp"),
        },
        {
          type: "item",
          label: t("menu.moveBlockDown"),
          shortcut: sc("moveBlockDown"),
          action: () => runCmd("edit.moveBlockDown"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.find"),
          shortcut: sc("find"),
          action: () => runAction(onOpenFind),
        },
        {
          type: "item",
          label: t("menu.replace"),
          shortcut: sc("replace"),
          action: () => runAction(onOpenReplace),
        },
        {
          type: "item",
          label: t("menu.searchWorkspace"),
          shortcut: sc("searchWorkspace"),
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
          shortcut: sc("heading1"),
          action: () => runCmd("paragraph.heading1"),
        },
        {
          type: "item",
          label: t("menu.heading2"),
          shortcut: sc("heading2"),
          action: () => runCmd("paragraph.heading2"),
        },
        {
          type: "item",
          label: t("menu.heading3"),
          shortcut: sc("heading3"),
          action: () => runCmd("paragraph.heading3"),
        },
        {
          type: "item",
          label: t("menu.heading4"),
          shortcut: sc("heading4"),
          action: () => runCmd("paragraph.heading4"),
        },
        {
          type: "item",
          label: t("menu.heading5"),
          shortcut: sc("heading5"),
          action: () => runCmd("paragraph.heading5"),
        },
        {
          type: "item",
          label: t("menu.heading6"),
          shortcut: sc("heading6"),
          action: () => runCmd("paragraph.heading6"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.paragraph"),
          shortcut: sc("paragraph"),
          action: () => runCmd("paragraph.paragraph"),
        },
        {
          type: "item",
          label: t("menu.upgradeHeading"),
          shortcut: sc("upgradeHeading"),
          action: () => runCmd("paragraph.upgradeHeading"),
        },
        {
          type: "item",
          label: t("menu.downgradeHeading"),
          shortcut: sc("downgradeHeading"),
          action: () => runCmd("paragraph.downgradeHeading"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.insertTable"),
          shortcut: sc("insertTable"),
          action: () => runCmd("paragraph.table"),
        },
        {
          type: "item",
          label: t("menu.codeBlock"),
          shortcut: sc("codeBlock"),
          action: () => runCmd("paragraph.codeBlock"),
        },
        {
          type: "item",
          label: t("menu.mathBlock"),
          shortcut: sc("mathBlock"),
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
          shortcut: sc("blockquote"),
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
          shortcut: sc("orderedList"),
          action: () => runCmd("paragraph.orderedList"),
        },
        {
          type: "item",
          label: t("menu.bulletList"),
          shortcut: sc("bulletList"),
          action: () => runCmd("paragraph.bulletList"),
        },
        {
          type: "item",
          label: t("menu.taskList"),
          shortcut: sc("taskList"),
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
          shortcut: sc("bold"),
          action: () => runCmd("format.bold"),
        },
        {
          type: "item",
          label: t("menu.italic"),
          shortcut: sc("italic"),
          action: () => runCmd("format.italic"),
        },
        {
          type: "item",
          label: t("menu.strikethrough"),
          shortcut: sc("strikethrough"),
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
          shortcut: sc("inlineCode"),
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
          shortcut: sc("link"),
          action: () => runCmd("format.link"),
        },
        {
          type: "item",
          label: t("menu.image"),
          shortcut: sc("image"),
          action: () => runCmd("format.image"),
        },
        { type: "separator" },
        {
          type: "item",
          label: t("menu.clearFormat"),
          shortcut: sc("clearFormat"),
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
          shortcut: sc("showSidebar"),
          checked: sidebarOpen,
          action: () => runAction(onToggleSidebar),
        },
        {
          type: "item",
          label: mode === "source" ? t("menu.wysiwygMode") : t("menu.sourceMode"),
          shortcut: sc("sourceMode"),
          checked: mode === "source",
          action: () => runAction(onToggleMode),
        },
        { type: "separator" },
        {
          type: "item",
          label: focusMode ? t("menu.exitFocusMode") : t("menu.focusMode"),
          checked: focusMode,
          action: () => runAction(onToggleFocusMode),
        },
        {
          type: "item",
          label: typewriterMode ? t("menu.exitTypewriterMode") : t("menu.typewriterMode"),
          checked: typewriterMode,
          action: () => runAction(onToggleTypewriterMode),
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
          action: () => runAction(() => onOpenSettings("shortcuts")),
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
          action: () => runAction(() => openUpdateDialogAndCheck(t)),
        },
        {
          type: "item",
          label: t("menu.about"),
          action: () => runAction(onOpenAbout),
        },
      ],
    },
  ];
}
