import { cleanup, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { WysiwygEditor } from "@/components/editor/WysiwygEditor";

afterEach(() => {
  cleanup();
});

describe("React 19 StrictMode Milkdown lifecycle Spike", () => {
  it("mounts cleanly with exactly one ProseMirror instance under StrictMode", async () => {
    const { container, unmount } = render(
      <StrictMode>
        <WysiwygEditor
          initialContent={"---\ntitle: Strict\n---\n\n# StrictMode OK\n"}
          assetToken="tok-1"
          platform="windows"
        />
      </StrictMode>,
    );

    await waitFor(() => {
      const editors = container.querySelectorAll(".ProseMirror");
      expect(editors.length).toBe(1);
    });

    const frontmatter = container.querySelector('pre[data-type="frontmatter"]');
    expect(frontmatter?.textContent).toContain("title: Strict");

    unmount();
    expect(container.querySelectorAll(".ProseMirror").length).toBe(0);
  });
});
