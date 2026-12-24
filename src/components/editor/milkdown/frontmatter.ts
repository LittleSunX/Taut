import { $node, $remark } from "@milkdown/kit/utils";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import remarkFrontmatter from "remark-frontmatter";

export const remarkFrontmatterPlugin = $remark(
  "remarkFrontmatter",
  () =>
    remarkFrontmatter as unknown as Parameters<typeof $remark>[1] extends (
      ...args: never[]
    ) => infer R
      ? R
      : never,
  ["yaml"],
);

export const frontmatterSchema = $node("frontmatter", () => ({
  content: "text*",
  marks: "",
  group: "block",
  code: true,
  defining: true,
  isolating: true,
  parseDOM: [
    {
      tag: 'pre[data-type="frontmatter"]',
      preserveWhitespace: "full" as const,
    },
  ],
  toDOM: () => ["pre", { "data-type": "frontmatter", spellcheck: "false" }, 0],
  parseMarkdown: {
    match: (node) => node.type === "yaml",
    runner: (state, node, type) => {
      state.openNode(type);
      const value = typeof node.value === "string" ? node.value : "";
      if (value.length > 0) {
        state.addText(value);
      }
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "frontmatter",
    runner: (state, node) => {
      state.addNode("yaml", undefined, node.textContent);
    },
  },
}));

export const frontmatterPlugins: MilkdownPlugin[] = [
  remarkFrontmatterPlugin.options,
  remarkFrontmatterPlugin.plugin,
  frontmatterSchema,
];
