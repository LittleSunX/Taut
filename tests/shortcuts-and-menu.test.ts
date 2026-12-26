// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { buildMenuGroups } from "@/components/titlebar/menu-config";
import { formatShortcut, SHORTCUT_GROUPS, SHORTCUTS } from "@/constants/shortcuts";
import { isInputControlFocused, matchEditorCommandShortcut } from "@/hooks/useGlobalShortcuts";
import { translate } from "@/i18n";

describe("Shared shortcuts SSOT & Titlebar menu configuration", () => {
  it("formats Windows/Linux vs macOS shortcuts consistently from a single source", () => {
    expect(formatShortcut("save", false)).toBe("Ctrl+S");
    expect(formatShortcut("save", true)).toBe("⌘+S");
    expect(formatShortcut("redo", false)).toBe("Ctrl+Y");
    expect(formatShortcut("redo", true)).toBe("⌘+Shift+Z");
    expect(formatShortcut("moveBlockUp", false)).toBe("Alt+↑");
    expect(formatShortcut("moveBlockUp", true)).toBe("⌥+↑");
    expect(formatShortcut("sourceMode", false)).toBe("Ctrl+/");

    // Ensure every shortcut referenced in SHORTCUT_GROUPS exists in SHORTCUTS with unique labels.
    const seen = new Set<string>();
    for (const group of SHORTCUT_GROUPS) {
      expect(translate("en", group.titleKey).length).toBeGreaterThan(0);
      expect(translate("zh-CN", group.titleKey).length).toBeGreaterThan(0);
      for (const item of group.items) {
        expect(SHORTCUTS[item.shortcutId]).toBeDefined();
        expect(seen.has(item.shortcutId)).toBe(false);
        seen.add(item.shortcutId);
      }
    }
  });

  it("builds all 6 desktop menu groups with consistent shortcuts and executable commands", () => {
    const runCmd = vi.fn();
    const runAction = vi.fn((fn: () => void) => fn());
    const onOpenFind = vi.fn();
    const onExportPdf = vi.fn();

    const groups = buildMenuGroups({
      t: (key, params) => translate("zh-CN", key, params),
      locale: "zh-CN",
      isMac: false,
      sidebarOpen: true,
      mode: "wysiwyg",
      focusMode: false,
      typewriterMode: false,
      runAction,
      runCmd,
      onNewWindow: vi.fn(),
      onImportPandoc: vi.fn(),
      onExportPdf,
      onExportHtml: vi.fn(),
      onExportPandoc: vi.fn(),
      onOpenFind,
      onOpenReplace: vi.fn(),
      onOpenWorkspaceSearch: vi.fn(),
      onOpenQuickOpen: vi.fn(),
      onOpenSettings: vi.fn(),
      onOpenAbout: vi.fn(),
      onToggleSidebar: vi.fn(),
      onToggleMode: vi.fn(),
      onToggleFocusMode: vi.fn(),
      onToggleTypewriterMode: vi.fn(),
    });

    expect(groups.map((g) => g.key)).toEqual([
      "file",
      "edit",
      "paragraph",
      "format",
      "view",
      "help",
    ]);

    const fileGroup = groups.find((g) => g.key === "file")!;
    const exportPdfItem = fileGroup.items.find(
      (i) => i.type === "item" && i.label === translate("zh-CN", "menu.exportPdf"),
    );
    expect(exportPdfItem).toBeDefined();
    if (exportPdfItem && exportPdfItem.type === "item") {
      exportPdfItem.action();
    }
    expect(onExportPdf).toHaveBeenCalledTimes(1);

    const editGroup = groups.find((g) => g.key === "edit")!;
    const findItem = editGroup.items.find(
      (i) => i.type === "item" && i.shortcut === formatShortcut("find", false),
    );
    expect(findItem).toBeDefined();
    if (findItem && findItem.type === "item") {
      findItem.action();
    }
    expect(onOpenFind).toHaveBeenCalledTimes(1);

    const formatGroup = groups.find((g) => g.key === "format")!;
    const boldItem = formatGroup.items.find(
      (i) => i.type === "item" && i.shortcut === formatShortcut("bold", false),
    );
    expect(boldItem).toBeDefined();
    if (boldItem && boldItem.type === "item") {
      boldItem.action();
    }
    expect(runCmd).toHaveBeenCalledWith("format.bold");
  });

  it("matches global editor shortcuts and detects input/dialog focus safely (including SVG targets)", () => {
    expect(
      matchEditorCommandShortcut(new KeyboardEvent("keydown", { ctrlKey: true, key: "b" })),
    ).toBe("format.bold");
    expect(
      matchEditorCommandShortcut(
        new KeyboardEvent("keydown", { ctrlKey: true, shiftKey: true, key: "K" }),
      ),
    ).toBe("paragraph.codeBlock");
    expect(
      matchEditorCommandShortcut(
        new KeyboardEvent("keydown", { ctrlKey: true, code: "Digit2", key: "2" }),
      ),
    ).toBe("paragraph.heading2");
    expect(
      matchEditorCommandShortcut(
        new KeyboardEvent("keydown", { altKey: true, shiftKey: true, code: "Digit5", key: "%" }),
      ),
    ).toBe("format.strikethrough");
    expect(
      matchEditorCommandShortcut(
        new KeyboardEvent("keydown", { altKey: true, code: "ArrowUp", key: "ArrowUp" }),
      ),
    ).toBe("edit.moveBlockUp");

    const input = document.createElement("input");
    expect(isInputControlFocused(input)).toBe(true);

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    dialog.appendChild(svg);
    document.body.appendChild(dialog);
    expect(isInputControlFocused(svg)).toBe(true);
    dialog.remove();

    const prose = document.createElement("div");
    expect(isInputControlFocused(prose)).toBe(false);
  });
});
