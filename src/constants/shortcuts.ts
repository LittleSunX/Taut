import type { TranslationKey } from "@/i18n";

export type ShortcutSpec = string | { default: string; mac: string };

/**
 * Single source of truth for user-visible shortcut labels shared across
 * the desktop Titlebar menus and the Preferences -> Shortcuts reference tab.
 */
export const SHORTCUTS = {
  // File & tabs
  newDocument: "{mod}+N",
  newWindow: "{mod}+Shift+N",
  open: "{mod}+O",
  openFolder: "{mod}+Shift+O",
  quickOpen: "{mod}+E",
  closeTab: "{mod}+W",
  reopenClosedTab: "{mod}+Shift+T",
  nextTab: "{mod}+Tab",
  save: "{mod}+S",
  saveAs: "{mod}+Shift+S",
  exportPdf: "{mod}+P",
  preferences: "{mod}+,",

  // Edit & search
  undo: "{mod}+Z",
  redo: { default: "{mod}+Y", mac: "{mod}+Shift+Z" },
  cut: "{mod}+X",
  copy: "{mod}+C",
  copyAsMarkdown: "{mod}+Shift+C",
  paste: "{mod}+V",
  selectAll: "{mod}+A",
  moveBlockUp: { default: "Alt+↑", mac: "⌥+↑" },
  moveBlockDown: { default: "Alt+↓", mac: "⌥+↓" },
  find: "{mod}+F",
  replace: "{mod}+H",
  searchWorkspace: "{mod}+Shift+F",

  // Paragraph
  heading1: "{mod}+1",
  heading2: "{mod}+2",
  heading3: "{mod}+3",
  heading4: "{mod}+4",
  heading5: "{mod}+5",
  heading6: "{mod}+6",
  paragraph: "{mod}+0",
  upgradeHeading: "{mod}+=",
  downgradeHeading: "{mod}+-",
  insertTable: "{mod}+T",
  codeBlock: "{mod}+Shift+K",
  mathBlock: "{mod}+Shift+M",
  blockquote: "{mod}+Shift+Q",
  orderedList: "{mod}+Shift+[",
  bulletList: "{mod}+Shift+]",
  taskList: "{mod}+Shift+X",

  // Format
  bold: "{mod}+B",
  italic: "{mod}+I",
  strikethrough: "Alt+Shift+5",
  inlineCode: "{mod}+Shift+`",
  link: "{mod}+K",
  image: "{mod}+Shift+I",
  clearFormat: "{mod}+\\",

  // View
  sourceMode: "{mod}+/",
  showSidebar: "{mod}+Shift+L",
} as const satisfies Record<string, ShortcutSpec>;

export type ShortcutId = keyof typeof SHORTCUTS;

export function formatShortcut(id: ShortcutId, isMac: boolean): string {
  const spec: ShortcutSpec = SHORTCUTS[id];
  const template = typeof spec === "string" ? spec : isMac ? spec.mac : spec.default;
  return template.replace("{mod}", isMac ? "⌘" : "Ctrl");
}

export interface ShortcutGroup {
  titleKey: TranslationKey;
  items: readonly { labelKey: TranslationKey; shortcutId: ShortcutId }[];
}

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    titleKey: "shortcuts.groupFile",
    items: [
      { labelKey: "menu.newDocument", shortcutId: "newDocument" },
      { labelKey: "menu.newWindow", shortcutId: "newWindow" },
      { labelKey: "menu.open", shortcutId: "open" },
      { labelKey: "menu.openFolder", shortcutId: "openFolder" },
      { labelKey: "menu.quickOpen", shortcutId: "quickOpen" },
      { labelKey: "tabs.closeTab", shortcutId: "closeTab" },
      { labelKey: "tabs.reopenClosedTab", shortcutId: "reopenClosedTab" },
      { labelKey: "tabs.nextTab", shortcutId: "nextTab" },
      { labelKey: "menu.save", shortcutId: "save" },
      { labelKey: "menu.saveAs", shortcutId: "saveAs" },
      { labelKey: "menu.exportPdf", shortcutId: "exportPdf" },
      { labelKey: "menu.preferences", shortcutId: "preferences" },
    ],
  },
  {
    titleKey: "shortcuts.groupEdit",
    items: [
      { labelKey: "menu.undo", shortcutId: "undo" },
      { labelKey: "menu.redo", shortcutId: "redo" },
      { labelKey: "menu.copyAsMarkdown", shortcutId: "copyAsMarkdown" },
      { labelKey: "menu.moveBlockUp", shortcutId: "moveBlockUp" },
      { labelKey: "menu.moveBlockDown", shortcutId: "moveBlockDown" },
      { labelKey: "menu.find", shortcutId: "find" },
      { labelKey: "menu.replace", shortcutId: "replace" },
      { labelKey: "menu.searchWorkspace", shortcutId: "searchWorkspace" },
    ],
  },
  {
    titleKey: "shortcuts.groupParagraph",
    items: [
      { labelKey: "menu.heading1", shortcutId: "heading1" },
      { labelKey: "menu.heading2", shortcutId: "heading2" },
      { labelKey: "menu.heading3", shortcutId: "heading3" },
      { labelKey: "menu.paragraph", shortcutId: "paragraph" },
      { labelKey: "menu.upgradeHeading", shortcutId: "upgradeHeading" },
      { labelKey: "menu.downgradeHeading", shortcutId: "downgradeHeading" },
      { labelKey: "menu.insertTable", shortcutId: "insertTable" },
      { labelKey: "menu.codeBlock", shortcutId: "codeBlock" },
      { labelKey: "menu.mathBlock", shortcutId: "mathBlock" },
      { labelKey: "menu.blockquote", shortcutId: "blockquote" },
      { labelKey: "menu.orderedList", shortcutId: "orderedList" },
      { labelKey: "menu.bulletList", shortcutId: "bulletList" },
      { labelKey: "menu.taskList", shortcutId: "taskList" },
    ],
  },
  {
    titleKey: "shortcuts.groupFormat",
    items: [
      { labelKey: "menu.bold", shortcutId: "bold" },
      { labelKey: "menu.italic", shortcutId: "italic" },
      { labelKey: "menu.strikethrough", shortcutId: "strikethrough" },
      { labelKey: "menu.inlineCode", shortcutId: "inlineCode" },
      { labelKey: "menu.link", shortcutId: "link" },
      { labelKey: "menu.image", shortcutId: "image" },
      { labelKey: "menu.clearFormat", shortcutId: "clearFormat" },
    ],
  },
  {
    titleKey: "shortcuts.groupView",
    items: [
      { labelKey: "menu.sourceMode", shortcutId: "sourceMode" },
      { labelKey: "menu.showSidebar", shortcutId: "showSidebar" },
    ],
  },
];
