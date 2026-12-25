// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { WysiwygEditor } from "@/components/editor/WysiwygEditor";

beforeAll(() => {
  const boxRect = () => ({
    x: 40,
    y: 120,
    top: 120,
    left: 40,
    right: 220,
    bottom: 160,
    width: 180,
    height: 40,
    toJSON: () => ({}),
  });
  const rectList = () => Object.assign([boxRect()], { item: () => boxRect() });
  if (!Range.prototype.getClientRects) {
    Range.prototype.getClientRects = rectList as unknown as Range["getClientRects"];
  }
  if (!Range.prototype.getBoundingClientRect) {
    Range.prototype.getBoundingClientRect = boxRect as unknown as Range["getBoundingClientRect"];
  }
  if (!Element.prototype.getClientRects) {
    Element.prototype.getClientRects = rectList as unknown as Element["getClientRects"];
  }
  const textProto = Text.prototype as unknown as Record<string, unknown>;
  if (!textProto.getClientRects) {
    textProto.getClientRects = rectList;
  }
});

afterEach(() => {
  cleanup();
});

describe("Popover SVG icon click handling", () => {
  it("keeps ImagePopover open and executes Edit and Delete when clicking Lucide SVG elements", async () => {
    const { container } = render(
      <WysiwygEditor
        initialContent={"Intro\n\n![Demo Badge](https://example.com/badge.png)\n"}
        assetToken={null}
        platform="web"
      />,
    );

    const img = await waitFor(() => {
      const el = container.querySelector<HTMLImageElement>("img.taut-image");
      expect(el).not.toBeNull();
      return el!;
    });

    img.getBoundingClientRect = () =>
      ({
        x: 40,
        y: 120,
        top: 120,
        left: 40,
        right: 220,
        bottom: 160,
        width: 180,
        height: 40,
        toJSON: () => ({}),
      }) as DOMRect;

    fireEvent.click(img);

    const popover = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-taut-image-popover="true"]');
      expect(el).not.toBeNull();
      return el!;
    });

    const editBtn = popover.querySelector<HTMLButtonElement>(
      'button[aria-label*="Edit"], button[aria-label*="编辑"]',
    );
    expect(editBtn).not.toBeNull();
    const editSvg = editBtn!.querySelector("svg");
    expect(editSvg).not.toBeNull();
    // Ensure our test really targets an SVGElement (which is NOT an HTMLElement!)
    expect(editSvg instanceof HTMLElement).toBe(false);
    expect(editSvg instanceof Element).toBe(true);

    // Real browser sequence: mousedown bubbles to document outside-click listener BEFORE click fires.
    fireEvent.mouseDown(editSvg!);
    fireEvent.click(editSvg!);

    const altInput = await waitFor(() => {
      const input = document.querySelector<HTMLInputElement>(
        '[data-taut-image-popover="true"] input[type="text"]',
      );
      expect(input).not.toBeNull();
      return input!;
    });
    expect(altInput.value).toBe("Demo Badge");

    fireEvent.change(altInput, { target: { value: "Updated Badge" } });
    fireEvent.submit(altInput.closest("form")!);

    await waitFor(() => {
      expect(img.alt).toBe("Updated Badge");
    });

    // Click Delete icon's SVG element -> removes the image node cleanly.
    const deleteBtn = await waitFor(() => {
      const btn = document.querySelector<HTMLButtonElement>(
        '[data-taut-image-popover="true"] button[aria-label*="Delete"], [data-taut-image-popover="true"] button[aria-label*="删除"]',
      );
      expect(btn).not.toBeNull();
      return btn!;
    });
    const deleteSvg = deleteBtn.querySelector("svg");
    expect(deleteSvg).not.toBeNull();
    fireEvent.mouseDown(deleteSvg!);
    fireEvent.click(deleteSvg!);

    await waitFor(() => {
      expect(container.querySelector("img.taut-image")).toBeNull();
    });
  });

  it("keeps LinkPopover open when clicking Lucide SVG elements on Edit and Unlink", async () => {
    const { container } = render(
      <WysiwygEditor
        initialContent={"[Taut Docs](https://example.com/docs) today.\n"}
        assetToken={null}
        platform="web"
      />,
    );

    const anchor = await waitFor(() => {
      const el = container.querySelector<HTMLAnchorElement>('a[href="https://example.com/docs"]');
      expect(el).not.toBeNull();
      return el!;
    });

    anchor.getBoundingClientRect = () =>
      ({
        x: 40,
        y: 120,
        top: 120,
        left: 40,
        right: 180,
        bottom: 140,
        width: 140,
        height: 20,
        toJSON: () => ({}),
      }) as DOMRect;

    fireEvent.click(anchor);

    const popover = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-taut-link-popover="true"]');
      expect(el).not.toBeNull();
      return el!;
    });

    const editBtn = popover.querySelector<HTMLButtonElement>(
      'button[aria-label*="Edit"], button[aria-label*="编辑"]',
    );
    expect(editBtn).not.toBeNull();
    const editSvg = editBtn!.querySelector("svg");
    expect(editSvg).not.toBeNull();
    expect(editSvg instanceof HTMLElement).toBe(false);

    fireEvent.mouseDown(editSvg!);
    fireEvent.click(editSvg!);

    const inputs = await waitFor(() => {
      const list = document.querySelectorAll<HTMLInputElement>(
        '[data-taut-link-popover="true"] input[type="text"]',
      );
      expect(list.length).toBe(2);
      return list;
    });
    expect(inputs[0].value).toBe("Taut Docs");
    expect(inputs[1].value).toBe("https://example.com/docs");

    // Cancel back to action toolbar, then click Unlink icon's SVG to verify unlinking works too.
    const cancelBtn = document.querySelector<HTMLButtonElement>(
      '[data-taut-link-popover="true"] button[type="button"]',
    );
    expect(cancelBtn).not.toBeNull();
    fireEvent.mouseDown(cancelBtn!);
    fireEvent.click(cancelBtn!);

    const unlinkBtn = await waitFor(() => {
      const btn = document.querySelector<HTMLButtonElement>(
        '[data-taut-link-popover="true"] button[aria-label*="Remove"], [data-taut-link-popover="true"] button[aria-label*="取消"]',
      );
      expect(btn).not.toBeNull();
      return btn!;
    });
    const unlinkSvg = unlinkBtn.querySelector("svg");
    expect(unlinkSvg).not.toBeNull();
    fireEvent.mouseDown(unlinkSvg!);
    fireEvent.click(unlinkSvg!);

    await waitFor(() => {
      expect(container.querySelector('a[href="https://example.com/docs"]')).toBeNull();
      expect(container.textContent).toContain("Taut Docs");
    });
  });

  it("keeps LinkPopover dismissed after Escape keydown and keyup inside ProseMirror", async () => {
    const { container } = render(
      <WysiwygEditor
        initialContent={"[Taut Docs](https://example.com/docs) today.\n"}
        assetToken={null}
        platform="web"
      />,
    );

    const anchor = await waitFor(() => {
      const el = container.querySelector<HTMLAnchorElement>('a[href="https://example.com/docs"]');
      expect(el).not.toBeNull();
      return el!;
    });

    anchor.getBoundingClientRect = () =>
      ({
        x: 40,
        y: 120,
        top: 120,
        left: 40,
        right: 180,
        bottom: 140,
        width: 140,
        height: 20,
        toJSON: () => ({}),
      }) as DOMRect;

    fireEvent.click(anchor);

    await waitFor(() => {
      expect(document.querySelector('[data-taut-link-popover="true"]')).not.toBeNull();
    });

    const proseMirror = container.querySelector<HTMLElement>(".ProseMirror")!;
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyUp(proseMirror, { key: "Escape" });

    await waitFor(() => {
      expect(document.querySelector('[data-taut-link-popover="true"]')).toBeNull();
    });
  });
});
