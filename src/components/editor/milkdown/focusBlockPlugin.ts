import { prosePluginsCtx } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";

const focusBlockKey = new PluginKey("taut-focus-block");

/**
 * Adds `.taut-active-block` to the top-level document block holding the caret
 * so Typora-style Focus Mode dims all non-active blocks accurately while typing.
 */
export const focusBlockPlugin: MilkdownPlugin = (ctx) => () => {
  const plugin = new Plugin({
    key: focusBlockKey,
    props: {
      decorations(state) {
        const { $from } = state.selection;
        if ($from.depth < 1) {
          return DecorationSet.empty;
        }
        const topPos = $from.before(1);
        const topNode = state.doc.nodeAt(topPos);
        if (!topNode) {
          return DecorationSet.empty;
        }
        return DecorationSet.create(state.doc, [
          Decoration.node(topPos, topPos + topNode.nodeSize, {
            class: "taut-active-block",
          }),
        ]);
      },
    },
  });

  ctx.update(prosePluginsCtx, (prev) => [...prev, plugin]);
};
