// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorContextMenu } from "@/components/editor/EditorContextMenu";
import { FindReplaceBar } from "@/components/editor/FindReplaceBar";
import { BLOCK_COPY_EVENT, BLOCK_DELETE_EVENT } from "@/components/editor/milkdown/blockNodeUtils";
import { QuickOpenModal } from "@/components/quick-open/QuickOpenModal";
import { useRecentStore } from "@/stores/recentStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useWorkspaceStore } from "@/stores/workspaceStore";

describe("Core interactive UI components", () => {
  beforeAll(() => {
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = () => {};
    }
  });

  beforeEach(() => {
    useSettingsStore.getState().closeQuickOpen();
    useWorkspaceStore.setState({ rootPath: null, tree: null });
    useRecentStore.getState().setRecentData({
      files: [],
      workspaces: [],
      lastFile: null,
      lastWorkspace: null,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("FindReplaceBar toggles flags, fires replace callbacks, and closes on window Escape when no dialog is open", () => {
    const onClose = vi.fn();
    const onToggleReplace = vi.fn();
    const onSearchChange = vi.fn();
    const onReplaceCurrent = vi.fn();
    const onReplaceAll = vi.fn();

    render(
      <FindReplaceBar
        open
        showReplace
        mode="source"
        content={"Alpha beta alpha\n"}
        wysiwygSummary={null}
        onClose={onClose}
        onToggleReplace={onToggleReplace}
        onSearchChange={onSearchChange}
        onReplaceCurrent={onReplaceCurrent}
        onReplaceAll={onReplaceAll}
      />,
    );

    const inputs = screen.getAllByRole("textbox");
    expect(inputs.length).toBe(2);

    fireEvent.change(inputs[0], { target: { value: "alpha" } });
    expect(screen.getByText("1 / 2")).not.toBeNull();

    // Toggle case sensitivity -> drops match count to 1
    const caseBtn = screen.getByRole("button", { name: /Case|区分大小写/i });
    fireEvent.click(caseBtn);
    expect(caseBtn.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("1 / 1")).not.toBeNull();

    // Enter replacement and trigger Replace
    fireEvent.change(inputs[1], { target: { value: "gamma" } });
    fireEvent.keyDown(inputs[1], { key: "Enter" });
    expect(onReplaceCurrent).toHaveBeenCalledTimes(1);

    // Window-level Escape closes bar even if focus is on document.body (e.g. after last-match button disables)
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("EditorContextMenu renders contextual block copy/delete items and dispatches custom block events", () => {
    const blockEl = document.createElement("div");
    const onDeleteEvent = vi.fn();
    const onCopyEvent = vi.fn();
    blockEl.addEventListener(BLOCK_DELETE_EVENT, onDeleteEvent);
    blockEl.addEventListener(BLOCK_COPY_EVENT, onCopyEvent);

    const onClose = vi.fn();
    const onExecute = vi.fn();

    render(
      <EditorContextMenu
        position={{ x: 100, y: 100, blockTarget: { kind: "codeBlock", element: blockEl } }}
        modKey="Ctrl"
        onClose={onClose}
        onExecute={onExecute}
      />,
    );

    const copyBtn = screen.getByRole("menuitem", { name: /Copy Code|复制代码/i });
    fireEvent.click(copyBtn);
    expect(onCopyEvent).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    const deleteBtn = screen.getByRole("menuitem", { name: /Delete Code Block|删除代码块/i });
    fireEvent.click(deleteBtn);
    expect(onDeleteEvent).toHaveBeenCalledTimes(1);
  });

  it("QuickOpenModal filters workspace & recent candidates with fuzzy matching and closes on Escape", async () => {
    useWorkspaceStore.setState({
      rootPath: "D:/notes",
      tree: {
        name: "notes",
        path: "D:/notes",
        isDir: true,
        children: [
          {
            name: "architecture.md",
            path: "D:/notes/architecture.md",
            isDir: false,
          },
          {
            name: "roadmap.md",
            path: "D:/notes/roadmap.md",
            isDir: false,
          },
        ],
      },
    });
    useSettingsStore.getState().openQuickOpen();

    await act(async () => {
      render(<QuickOpenModal />);
      await Promise.resolve();
    });

    const input = screen.getByRole("textbox");
    expect(screen.getAllByText("architecture.md").length).toBeGreaterThan(0);
    expect(screen.getAllByText("roadmap.md").length).toBeGreaterThan(0);

    fireEvent.change(input, { target: { value: "arch" } });
    expect(screen.queryAllByText("roadmap.md").length).toBe(0);
    expect(screen.getAllByText(/architecture\.md|a/).length).toBeGreaterThan(0);

    fireEvent.keyDown(input, { key: "Escape" });
    expect(useSettingsStore.getState().quickOpenOpen).toBe(false);
  });
});
