import { nodeViewCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { InputRule } from "@milkdown/kit/prose/inputrules";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { $inputRule, $node } from "@milkdown/kit/utils";
import { translate } from "@/i18n";
import { useSettingsStore } from "@/stores/settingsStore";
import {
  BLOCK_COPY_EVENT,
  BLOCK_DELETE_EVENT,
  createBlockDeleteButton,
  deleteBlockNode,
} from "./blockNodeUtils";
import { renderMathToHtml } from "./katexLoader";
import { isLikelyCurrencyProse, isSafeInlineMathExpression, remarkMathPlugin } from "./mathSyntax";

export { isLikelyCurrencyProse, isSafeInlineMathExpression, remarkMathPlugin };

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
    const rawExpr = match[1] ?? "";
    if (!isSafeInlineMathExpression(rawExpr)) return null;
    return state.tr.replaceWith(start, end, type.create({ value: rawExpr }));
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
    const startedEmpty = initialNode.textContent.trim().length === 0;
    let editing = startedEmpty;
    let destroyed = false;
    let renderToken = 0;
    let copiedFeedbackActive = false;

    const tr = (key: Parameters<typeof translate>[1]) =>
      translate(useSettingsStore.getState().locale, key);

    const wrapper = document.createElement("div");
    wrapper.className = "taut-math-block";
    wrapper.dataset.type = "math_block";
    wrapper.dataset.editing = String(editing);
    wrapper.contentEditable = "false";

    // Sleek hover/editing header bar (LaTeX badge + Edit/Preview + Copy + Delete)
    const header = document.createElement("div");
    header.className = "taut-math-block-header";

    const badge = document.createElement("span");
    badge.className = "taut-math-block-badge";
    badge.textContent = "LaTeX";

    const actions = document.createElement("div");
    actions.className = "taut-code-block-actions";

    const toggleEditBtn = document.createElement("button");
    toggleEditBtn.type = "button";
    toggleEditBtn.className = "taut-code-block-btn";
    toggleEditBtn.addEventListener("mousedown", (e) => e.preventDefault());

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "taut-code-block-btn";
    copyBtn.addEventListener("mousedown", (e) => e.preventDefault());

    const deleteSelf = () => {
      if (destroyed) return;
      const pos = getPos();
      if (typeof pos === "number") {
        deleteBlockNode(view, pos, currentNode.nodeSize);
      }
    };

    const deleteBtn = createBlockDeleteButton(tr("block.deleteMathBlock"), deleteSelf);

    actions.appendChild(toggleEditBtn);
    actions.appendChild(copyBtn);
    actions.appendChild(deleteBtn);
    header.appendChild(badge);
    header.appendChild(actions);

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

    wrapper.appendChild(header);
    wrapper.appendChild(editorPanel);
    wrapper.appendChild(preview);

    const syncLabels = () => {
      toggleEditBtn.textContent = editing ? tr("block.preview") : tr("block.edit");
      copyBtn.textContent = copiedFeedbackActive ? tr("block.copied") : tr("block.copy");
      const deleteLabel = tr("block.deleteMathBlock");
      deleteBtn.title = deleteLabel;
      deleteBtn.setAttribute("aria-label", deleteLabel);
    };

    const syncVisibility = () => {
      wrapper.dataset.editing = String(editing);
      editorPanel.style.display = editing ? "block" : "none";
      syncLabels();
    };

    const renderPreview = (expr: string) => {
      const myToken = ++renderToken;
      if (!expr.trim()) {
        preview.textContent = "$$ ... $$";
        return;
      }
      preview.textContent = expr;
      void renderMathToHtml(expr, true).then((html) => {
        if (!destroyed && myToken === renderToken) {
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
      const trDoc = view.state.tr;
      if (nextText.length > 0) {
        trDoc.replaceWith(from, to, view.state.schema.text(nextText));
      } else {
        trDoc.delete(from, to);
      }
      view.dispatch(trDoc);
    };

    const copySelf = () => {
      void navigator.clipboard?.writeText(currentNode.textContent).then(() => {
        copiedFeedbackActive = true;
        syncLabels();
        window.setTimeout(() => {
          if (!destroyed) {
            copiedFeedbackActive = false;
            syncLabels();
          }
        }, 1400);
      });
    };

    toggleEditBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      editing = !editing;
      syncVisibility();
      if (editing) {
        textarea.value = currentNode.textContent;
        textarea.rows = Math.max(2, Math.min(12, textarea.value.split("\n").length));
        textarea.focus();
      } else {
        view.focus();
      }
    });

    copyBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      copySelf();
    });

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
        return;
      }
      // Empty-block Backspace escape so users can immediately remove an empty math block.
      if (
        e.key === "Backspace" &&
        !e.isComposing &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        textarea.value.length === 0
      ) {
        e.preventDefault();
        e.stopPropagation();
        deleteSelf();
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

    wrapper.addEventListener(BLOCK_DELETE_EVENT, deleteSelf);
    wrapper.addEventListener(BLOCK_COPY_EVENT, copySelf);

    const unsubLocale = useSettingsStore.subscribe((state, prev) => {
      if (!destroyed && state.locale !== prev.locale) {
        syncLabels();
      }
    });

    syncVisibility();
    renderPreview(initialNode.textContent);

    if (startedEmpty) {
      const focusTextarea = () => {
        if (!destroyed && editing && document.contains(textarea)) {
          textarea.focus();
        }
      };
      queueMicrotask(focusTextarea);
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => {
          if (document.activeElement !== textarea) {
            focusTextarea();
          }
        });
      }
    }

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
      destroy() {
        destroyed = true;
        unsubLocale();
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
