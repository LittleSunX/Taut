// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppErrorBoundary, EditorErrorBoundary } from "@/components/common/ErrorBoundary";
import { useEditorStore } from "@/stores/editorStore";

let shouldThrow = true;

function FlakyChild() {
  if (shouldThrow) {
    throw new Error("Simulated ProseMirror crash");
  }
  return <div data-testid="healthy-editor">Recovered cleanly</div>;
}

describe("ErrorBoundary resilience", () => {
  beforeEach(() => {
    shouldThrow = true;
    useEditorStore.getState().newDocument();
    useEditorStore.getState().updateContent("# Important Draft\n\nKeep me safe.");
    useEditorStore.getState().setMode("wysiwyg");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders EditorErrorBoundary fallback, copies raw markdown, and recovers on switch to Source Mode", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <EditorErrorBoundary>
        <FlakyChild />
      </EditorErrorBoundary>,
    );

    expect(screen.getByRole("alert")).not.toBeNull();
    expect(screen.getByText(/Simulated ProseMirror crash/)).not.toBeNull();

    const copyBtn = screen.getByRole("button", { name: /Copy Raw Markdown|复制 Markdown 原文/ });
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("# Important Draft\n\nKeep me safe.");
    });

    shouldThrow = false;
    const switchBtn = screen.getByRole("button", { name: /Switch to Source Mode|切换到源码模式/ });
    fireEvent.click(switchBtn);

    expect(useEditorStore.getState().mode).toBe("source");
    expect(screen.getByTestId("healthy-editor").textContent).toBe("Recovered cleanly");
  });

  it("recovers EditorErrorBoundary when clicking Reload Editor", () => {
    render(
      <EditorErrorBoundary>
        <FlakyChild />
      </EditorErrorBoundary>,
    );

    expect(screen.getByRole("alert")).not.toBeNull();

    shouldThrow = false;
    const reloadBtn = screen.getByRole("button", { name: /Reload Editor|重新加载编辑器/ });
    fireEvent.click(reloadBtn);

    expect(screen.getByTestId("healthy-editor").textContent).toBe("Recovered cleanly");
  });

  it("renders AppErrorBoundary fallback with error details", () => {
    render(
      <AppErrorBoundary>
        <FlakyChild />
      </AppErrorBoundary>,
    );

    expect(screen.getByRole("alert")).not.toBeNull();
    expect(screen.getByText(/Simulated ProseMirror crash/)).not.toBeNull();
    expect(screen.getByRole("button", { name: /Reload Window|重新加载窗口/ })).not.toBeNull();
  });
});
