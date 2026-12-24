import { describe, expect, it } from "vitest";
import {
  createMilkdownEditor,
  roundtripMarkdown,
} from "@/components/editor/milkdown/createMilkdownEditor";

describe("Milkdown @milkdown/kit Phase 0 Spike & Round-trip Golden Tests", () => {
  it("preserves YAML Frontmatter as a dedicated node instead of horizontal rules", async () => {
    const input = [
      "---",
      "title: Taut Architecture",
      "tags:",
      "  - markdown",
      "  - tauri",
      "---",
      "",
      "# Heading One",
      "",
      "Paragraph with **bold** and *italic* text.",
      "",
    ].join("\n");

    const { markdown } = await roundtripMarkdown(input);
    expect(markdown).toContain("---\ntitle: Taut Architecture");
    expect(markdown).toContain("  - markdown");
    expect(markdown).toContain("# Heading One");
  });

  it("renders relative images via platform taut-img URL without polluting Markdown source", async () => {
    const input = "# Images\n\n![Spike Diagram](./assets/taut-spike.svg)\n";
    const root = document.createElement("div");
    document.body.appendChild(root);

    const editor = await createMilkdownEditor({
      root,
      defaultValue: input,
      getAssetToken: () => "tok-99",
      getPlatform: () => "windows",
    });

    try {
      const img = root.querySelector<HTMLImageElement>("img.taut-image");
      expect(img).not.toBeNull();
      expect(img?.getAttribute("src")).toBe(
        "http://taut-img.localhost/tok-99/assets/taut-spike.svg",
      );
      expect(img?.dataset.rawSrc).toBe("./assets/taut-spike.svg");
    } finally {
      await editor.destroy();
      root.remove();
    }

    const { markdown } = await roundtripMarkdown(input, {
      assetToken: "tok-99",
      platform: "windows",
    });
    expect(markdown).toContain("![Spike Diagram](./assets/taut-spike.svg)");
    expect(markdown).not.toContain("taut-img.localhost");
    expect(markdown).not.toContain("taut-img://");
  });

  it("preserves GFM tables, task lists, strikethrough, and Chinese content on round-trip", async () => {
    const input = [
      "# 中文文档测试",
      "",
      "- [x] 完成 Phase 0 Spike",
      "- [ ] 启动 Phase 1 MVP",
      "",
      "删除线 ~~旧方案~~ 与 `inline code`。",
      "",
      "| 列 A | 列 B |",
      "| :--- | :--- |",
      "| 轻量化 | Tauri 2.0 |",
      "",
    ].join("\n");

    const { markdown } = await roundtripMarkdown(input);
    expect(markdown).toContain("# 中文文档测试");
    expect(markdown).toContain("[x] 完成 Phase 0 Spike");
    expect(markdown).toContain("[ ] 启动 Phase 1 MVP");
    expect(markdown).toContain("~~旧方案~~");
    expect(markdown).toContain("Tauri 2.0");
  });
});
