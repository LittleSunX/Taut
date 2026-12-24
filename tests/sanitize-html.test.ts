import { describe, expect, it } from "vitest";
import { sanitizeRawHtml } from "@/components/editor/milkdown/rawHtmlView";

describe("raw HTML DOMPurify sanitization", () => {
  it("strips dangerous script tags, iframes, and inline event handlers", () => {
    expect(sanitizeRawHtml("<script>alert('xss')</script>")).toBe("");
    expect(sanitizeRawHtml('<iframe src="https://evil.example"></iframe>')).toBe("");

    const imgSanitized = sanitizeRawHtml('<img src="x" onerror="alert(1)" alt="pic" />');
    expect(imgSanitized).not.toContain("onerror");
    expect(imgSanitized).not.toContain("alert");

    const linkSanitized = sanitizeRawHtml('<a href="javascript:alert(1)">Click</a>');
    expect(linkSanitized).not.toContain("javascript:");
  });

  it("preserves safe inline formatting HTML tags", () => {
    expect(sanitizeRawHtml("<kbd>Ctrl</kbd>")).toBe("<kbd>Ctrl</kbd>");
    expect(sanitizeRawHtml("<u>underlined</u>")).toBe("<u>underlined</u>");
    expect(sanitizeRawHtml("<mark>highlight</mark>")).toBe("<mark>highlight</mark>");
    expect(sanitizeRawHtml("H<sub>2</sub>O and x<sup>2</sup>")).toBe(
      "H<sub>2</sub>O and x<sup>2</sup>",
    );
  });
});
