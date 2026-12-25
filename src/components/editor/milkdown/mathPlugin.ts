import { nodeViewCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { InputRule } from "@milkdown/kit/prose/inputrules";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { $inputRule, $node, $remark } from "@milkdown/kit/utils";
import remarkMath from "remark-math";
import { translate } from "@/i18n";
import { useSettingsStore } from "@/stores/settingsStore";
import {
  BLOCK_COPY_EVENT,
  BLOCK_DELETE_EVENT,
  createBlockDeleteButton,
  deleteBlockNode,
} from "./blockNodeUtils";
import { renderMathToHtml } from "./katexLoader";

const CJK_CHAR_RE = /[\u3000-\u303F\u4E00-\u9FFF\uFF00-\uFFEF]/;
const LATEX_TEXT_CMD_RE = /\\(?:text|textrm|textbf|textit|mathrm|operatorname|mbox)\s*\{[^{}]*\}/g;

function isMicromarkLineEnding(code: number | null): boolean {
  return code !== null && (code < -2 || code === 10 || code === 13);
}

function isMicromarkWhitespace(code: number | null): boolean {
  return code === 32 || code === 9 || code === -2 || code === -1 || isMicromarkLineEnding(code);
}

function isAsciiDigit(code: number | null): boolean {
  return code !== null && code >= 48 && code <= 57;
}

function endsWithUnescapedBackslash(value: string): boolean {
  let backslashes = 0;
  for (let i = value.length - 1; i >= 0 && value.charCodeAt(i) === 92; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

/**
 * Detects currency-like prose mistakenly spanned by two single `$` signs
 * (e.g. `$100到$200`, `$200，公式$`, `$100-$200`) while allowing genuine LaTeX
 * expressions that begin with digits (e.g. `$2 + 2 = 4$`, `$10^{-5}$`, `$1, 2, \dots, n$`).
 */
export function isLikelyCurrencyProse(expr: string): boolean {
  if (!expr) return true;
  if (!/^\d/.test(expr)) return false;

  // Strip explicit LaTeX text wrappers before checking for prose CJK characters.
  const withoutLatexText = expr.replace(LATEX_TEXT_CMD_RE, "");
  if (CJK_CHAR_RE.test(withoutLatexText)) {
    return true;
  }

  // Price range prefix right before a second `$` (e.g. typing `$100-$200` or `$100~$200`).
  if (/^\d+(?:,\d{3})*(?:\.\d+)?\s*[-–—~]$/.test(expr)) {
    return true;
  }

  // Currency number followed by prose words/punctuation with no LaTeX commands or math operators.
  if (
    /^\d+(?:,\d{3})*(?:\.\d+)?(?:\/[A-Za-z]+)?[\s,;)]+[A-Za-z]{2,}/.test(withoutLatexText) &&
    !/[\\^_=<>±×÷]/.test(withoutLatexText)
  ) {
    return true;
  }

  return false;
}

export function isSafeInlineMathExpression(expr: string): boolean {
  if (!expr || expr.includes("\n") || expr.includes("\r")) return false;
  if (/^\s|\s$/.test(expr)) return false;
  if (endsWithUnescapedBackslash(expr)) return false;
  return !isLikelyCurrencyProse(expr);
}

interface MicromarkToken {
  type: string;
  end: unknown;
}

type MicromarkEvent = ["enter" | "exit", MicromarkToken, unknown];

interface MicromarkEffects {
  enter: (type: string) => MicromarkToken;
  exit: (type: string) => MicromarkToken;
  consume: (code: number) => void;
}

type MicromarkState = (code: number | null) => MicromarkState | undefined;

interface MicromarkContext {
  events: MicromarkEvent[];
}

function resolveSafeMathText(events: MicromarkEvent[]): MicromarkEvent[] {
  let tailExitIndex = events.length - 4;
  let headEnterIndex = 3;

  // Trim symmetric single space/EOL padding for multi-dollar inline math (`$$ x $$`).
  if (
    (events[headEnterIndex]?.[1].type === "lineEnding" ||
      events[headEnterIndex]?.[1].type === "space") &&
    (events[tailExitIndex]?.[1].type === "lineEnding" ||
      events[tailExitIndex]?.[1].type === "space")
  ) {
    let idx = headEnterIndex;
    while (++idx < tailExitIndex) {
      if (events[idx]?.[1].type === "mathTextData") {
        events[tailExitIndex][1].type = "mathTextPadding";
        events[headEnterIndex][1].type = "mathTextPadding";
        headEnterIndex += 2;
        tailExitIndex -= 2;
        break;
      }
    }
  }

  // Merge adjacent spaces and mathTextData tokens into contiguous mathTextData spans.
  let index = headEnterIndex - 1;
  tailExitIndex += 1;
  let enter: number | undefined;
  while (++index <= tailExitIndex) {
    if (enter === undefined) {
      if (index !== tailExitIndex && events[index]?.[1].type !== "lineEnding") {
        enter = index;
      }
    } else if (index === tailExitIndex || events[index]?.[1].type === "lineEnding") {
      events[enter][1].type = "mathTextData";
      if (index !== enter + 2) {
        events[enter][1].end = events[index - 1][1].end;
        events.splice(enter + 2, index - enter - 2);
        tailExitIndex -= index - enter - 2;
        index = enter + 2;
      }
      enter = undefined;
    }
  }

  return events;
}

/**
 * Pandoc / currency-safe micromark `mathText` construct:
 * - Double-dollar `$$...$$` inline math keeps full micromark-extension-math behavior.
 * - Single-dollar `$...$` enforces strict Pandoc-style boundaries:
 *   - opening `$` cannot be followed by whitespace or newline;
 *   - closing `$` cannot be preceded by whitespace or unescaped `\`, nor followed by a digit;
 *   - cannot span line breaks or unescaped nested `$`;
 *   - rejects currency prose patterns like `$100 and $200` or `$100到$200`.
 */
function createSafeMathTextConstruct() {
  return {
    name: "mathText",
    previous(this: MicromarkContext, code: number | null): boolean {
      return code !== 36 || this.events[this.events.length - 1]?.[1].type === "characterEscape";
    },
    resolve: resolveSafeMathText,
    tokenize(effects: MicromarkEffects, ok: MicromarkState, nok: MicromarkState): MicromarkState {
      let sizeOpen = 0;
      let size = 0;
      let closeToken: MicromarkToken | null = null;
      let lastCode: number | null = null;
      let escaped = false;
      const innerCodes: number[] = [];

      const start: MicromarkState = (code) => {
        effects.enter("mathText");
        effects.enter("mathTextSequence");
        return sequenceOpen(code);
      };

      const sequenceOpen: MicromarkState = (code) => {
        if (code === 36) {
          effects.consume(code);
          sizeOpen += 1;
          return sequenceOpen;
        }
        if (sizeOpen === 1 && (code === null || isMicromarkWhitespace(code))) {
          return nok(code);
        }
        effects.exit("mathTextSequence");
        return between(code);
      };

      const between: MicromarkState = (code) => {
        if (code === null) {
          return nok(code);
        }

        if (sizeOpen === 1 && isMicromarkLineEnding(code)) {
          return nok(code);
        }

        if (code === 36 && !escaped) {
          if (sizeOpen === 1 && (lastCode === null || isMicromarkWhitespace(lastCode))) {
            return nok(code);
          }
          closeToken = effects.enter("mathTextSequence");
          size = 0;
          return sequenceClose(code);
        }

        if (code === 32) {
          escaped = false;
          lastCode = 32;
          if (sizeOpen === 1) innerCodes.push(32);
          effects.enter("space");
          effects.consume(code);
          effects.exit("space");
          return between;
        }

        if (isMicromarkLineEnding(code)) {
          escaped = false;
          lastCode = code;
          effects.enter("lineEnding");
          effects.consume(code);
          effects.exit("lineEnding");
          return between;
        }

        effects.enter("mathTextData");
        return data(code);
      };

      const data: MicromarkState = (code) => {
        if (
          code === null ||
          code === 32 ||
          isMicromarkLineEnding(code) ||
          (code === 36 && !escaped)
        ) {
          effects.exit("mathTextData");
          return between(code);
        }

        if (sizeOpen === 1) {
          if (escaped) {
            escaped = false;
          } else if (code === 92) {
            escaped = true;
          }
          if (code > 0) innerCodes.push(code);
        }

        lastCode = code;
        effects.consume(code);
        return data;
      };

      const sequenceClose: MicromarkState = (code) => {
        if (code === 36) {
          effects.consume(code);
          size += 1;
          return sequenceClose;
        }

        if (size === sizeOpen) {
          if (sizeOpen === 1) {
            if (isAsciiDigit(code)) {
              return nok(code);
            }
            const inner = String.fromCodePoint(...innerCodes);
            if (!isSafeInlineMathExpression(inner)) {
              return nok(code);
            }
          }
          effects.exit("mathTextSequence");
          effects.exit("mathText");
          return ok(code);
        }

        if (sizeOpen === 1) {
          return nok(code);
        }

        if (closeToken) {
          closeToken.type = "mathTextData";
        }
        return data(code);
      };

      return start;
    },
  };
}

interface UnifiedDataBucket {
  micromarkExtensions?: Array<{
    flow?: Record<number, unknown>;
    text?: Record<number, unknown>;
  }>;
  toMarkdownExtensions?: Array<{
    unsafe?: Array<{
      character?: string;
      after?: string;
      inConstruct?: string | string[];
    }>;
  }>;
}

function remarkTautMath(this: { data: () => UnifiedDataBucket }) {
  remarkMath.call(this as never, { singleDollarTextMath: true });
  const data = this.data();

  const lastMicromark = data.micromarkExtensions?.[data.micromarkExtensions.length - 1];
  if (lastMicromark?.text && 36 in lastMicromark.text) {
    lastMicromark.text[36] = createSafeMathTextConstruct();
  }

  // Refine phrasing `$` escaping so currency like `$100` or `$ 50` in edited prose
  // stays clean instead of being noisily rewritten into `\$100`.
  const lastToMarkdown = data.toMarkdownExtensions?.[data.toMarkdownExtensions.length - 1];
  if (lastToMarkdown?.unsafe) {
    for (const rule of lastToMarkdown.unsafe) {
      if (rule.character === "$" && rule.inConstruct === "phrasing" && !rule.after) {
        rule.after = "[^\\s0-9]";
      }
    }
  }
}

export const remarkMathPlugin = $remark(
  "remarkMath",
  () =>
    remarkTautMath as unknown as Parameters<typeof $remark>[1] extends (...args: never[]) => infer R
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
