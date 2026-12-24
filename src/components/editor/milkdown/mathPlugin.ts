import { nodeViewCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { InputRule } from "@milkdown/kit/prose/inputrules";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { $inputRule, $node, $remark } from "@milkdown/kit/utils";
import remarkMath from "remark-math";
import { renderMathToHtml } from "./katexLoader";

export const remarkMathPlugin = $remark(
  "remarkMath",
  () =>
    remarkMath as unknown as Parameters<typeof $remark>[1] extends (...args: never[]) => infer R
      ? R
      : never,
);

export const mathInlineSchema = $node("math_inline", () => ({
  group: "inline",
  inline: true,
  atom: true,
  attrs: {
    value: { default: "" },
  },
  parseDOM: [
    {
      tag: 'span[data-type="math_inline"]',
      getAttrs: (dom) => ({
        value: dom instanceof HTMLElement ? (dom.dataset.value ?? dom.textContent ?? "") : "",
      }),
    },
  ],
  toDOM: (node) => [
    "span",
    {
      "data-type": "math_inline",
      "data-value": String(node.attrs.value ?? ""),
    },
    `$${String(node.attrs.value ?? "")}$`,
  ],
  parseMarkdown: {
    match: (node) => node.type === "inlineMath",
    runner: (state, node, type) => {
      const value = typeof node.value === "string" ? node.value : "";
      state.addNode(type, { value });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "math_inline",
    runner: (state, node) => {
      state.addNode("inlineMath", undefined, String(node.attrs.value ?? ""));
    },
  },
}));

export const mathBlockSchema = $node("math_block", () => ({
  content: "text*",
  marks: "",
  group: "block",
  code: true,
  defining: true,
  isolating: true,
  parseDOM: [
    {
      tag: 'div[data-type="math_block"]',
      preserveWhitespace: "full" as const,
    },
  ],
  toDOM: () => ["div", { "data-type": "math_block" }, 0],
  parseMarkdown: {
    match: (node) => node.type === "math",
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
    match: (node) => node.type.name === "math_block",
    runner: (state, node) => {
      state.addNode("math", undefined, node.textContent);
    },
  },
}));

export const mathInlineInputRule = $inputRule((ctx) => {
  const type = mathInlineSchema.type(ctx);
  return new InputRule(/(?<!\\)\$([^$\n]+)\$$/, (state, match, start, end) => {
    const expr = match[1]?.trim();
    if (!expr) return null;
    return state.tr.replaceWith(start, end, type.create({ value: expr }));
  });
});

export const mathBlockInputRule = $inputRule((ctx) => {
  const type = mathBlockSchema.type(ctx);
  return new InputRule(/^\$\$\s$/, (state, _match, start, end) => {
    const $start = state.doc.resolve(start);
    if (!$start.node(-1).canReplaceWith($start.index(-1), $start.indexAfter(-1), type)) {
      return null;
    }
    return state.tr.delete(start, end).setBlockType(start, start, type);
  });
});

const mathViewsPlugin: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(SchemaReady);

  const inlineView: NodeViewConstructor = (
    initialNode: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
  ): NodeView => {
    let currentNode = initialNode;
    let editing = false;

    const wrapper = document.createElement("span");
    wrapper.className = "taut-math-inline";
    wrapper.dataset.type = "math_inline";
    wrapper.contentEditable = "false";

    const preview = document.createElement("span");
    preview.className = "taut-math-inline-preview";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "taut-math-inline-input";
    input.style.display = "none";

    wrapper.appendChild(preview);
    wrapper.appendChild(input);

    let renderToken = 0;

    const renderPreview = (expr: string) => {
      wrapper.dataset.value = expr;
      const myToken = ++renderToken;
      if (!expr.trim()) {
        preview.textContent = "$...$";
        return;
      }
      preview.textContent = expr;
      void renderMathToHtml(expr, false).then((html) => {
        if (myToken === renderToken) {
          preview.innerHTML = html;
        }
      });
    };

    const commitEdit = () => {
      if (!editing) return;
      editing = false;
      const nextVal = input.value;
      input.style.display = "none";
      preview.style.display = "";

      const pos = getPos();
      if (typeof pos === "number" && nextVal !== String(currentNode.attrs.value ?? "")) {
        view.dispatch(
          view.state.tr.setNodeMarkup(pos, undefined, {
            ...currentNode.attrs,
            value: nextVal,
          }),
        );
      }
    };

    preview.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      editing = true;
      input.value = String(currentNode.attrs.value ?? "");
      preview.style.display = "none";
      input.style.display = "inline-block";
      input.focus();
      input.select();
    });

    input.addEventListener("blur", commitEdit);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        commitEdit();
        view.focus();
      }
    });

    renderPreview(String(initialNode.attrs.value ?? ""));

    return {
      dom: wrapper,
      update(updatedNode) {
        if (updatedNode.type.name !== "math_inline") return false;
        currentNode = updatedNode;
        if (!editing) {
          renderPreview(String(updatedNode.attrs.value ?? ""));
        }
        return true;
      },
      stopEvent: () => editing,
      ignoreMutation: () => true,
    };
  };

  const blockView: NodeViewConstructor = (
    initialNode: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
  ): NodeView => {
    let currentNode = initialNode;
    let editing = initialNode.textContent.trim().length === 0;
    let renderToken = 0;

    const wrapper = document.createElement("div");
    wrapper.className = "taut-math-block";
    wrapper.dataset.type = "math_block";
    wrapper.contentEditable = "false";

    const editorPanel = document.createElement("div");
    editorPanel.className = "taut-math-block-editor";

    const textarea = document.createElement("textarea");
    textarea.className = "taut-math-block-textarea";
    textarea.spellcheck = false;
    textarea.rows = 3;
    textarea.placeholder = "E = mc^2";
    textarea.value = initialNode.textContent;
    editorPanel.appendChild(textarea);

    const preview = document.createElement("div");
    preview.className = "taut-math-block-preview";

    wrapper.appendChild(editorPanel);
    wrapper.appendChild(preview);

    const syncVisibility = () => {
      editorPanel.style.display = editing ? "block" : "none";
    };

    const renderPreview = (expr: string) => {
      const myToken = ++renderToken;
      if (!expr.trim()) {
        preview.textContent = "$$ ... $$";
        return;
      }
      preview.textContent = expr;
      void renderMathToHtml(expr, true).then((html) => {
        if (myToken === renderToken) {
          preview.innerHTML = html;
        }
      });
    };

    const commitTextToDoc = (nextText: string) => {
      const pos = getPos();
      if (typeof pos !== "number") return;
      if (nextText === currentNode.textContent) return;

      const from = pos + 1;
      const to = pos + currentNode.nodeSize - 1;
      const tr = view.state.tr;
      if (nextText.length > 0) {
        tr.replaceWith(from, to, view.state.schema.text(nextText));
      } else {
        tr.delete(from, to);
      }
      view.dispatch(tr);
    };

    textarea.addEventListener("input", () => {
      const val = textarea.value;
      textarea.rows = Math.max(2, Math.min(12, val.split("\n").length));
      renderPreview(val);
      commitTextToDoc(val);
    });

    textarea.addEventListener("blur", () => {
      if (textarea.value.trim().length > 0) {
        editing = false;
        syncVisibility();
      }
    });

    textarea.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        editing = false;
        syncVisibility();
        view.focus();
      }
    });

    preview.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      editing = true;
      syncVisibility();
      textarea.value = currentNode.textContent;
      textarea.rows = Math.max(2, Math.min(12, textarea.value.split("\n").length));
      textarea.focus();
    });

    syncVisibility();
    renderPreview(initialNode.textContent);

    return {
      dom: wrapper,
      update(updatedNode) {
        if (updatedNode.type.name !== "math_block") return false;
        currentNode = updatedNode;
        if (document.activeElement !== textarea) {
          textarea.value = updatedNode.textContent;
        }
        renderPreview(updatedNode.textContent);
        return true;
      },
      stopEvent: () => true,
      ignoreMutation: () => true,
    };
  };

  const inlineEntry: [string, NodeViewConstructor] = ["math_inline", inlineView];
  const blockEntry: [string, NodeViewConstructor] = ["math_block", blockView];

  ctx.update(nodeViewCtx, (prev) => [
    ...prev.filter(([id]) => id !== "math_inline" && id !== "math_block"),
    inlineEntry,
    blockEntry,
  ]);
};

export const mathPlugins: MilkdownPlugin[] = [
  remarkMathPlugin.options,
  remarkMathPlugin.plugin,
  mathInlineSchema,
  mathBlockSchema,
  mathInlineInputRule,
  mathBlockInputRule,
  mathViewsPlugin,
];
