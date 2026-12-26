import { nodeViewCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { InputRule } from "@milkdown/kit/prose/inputrules";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView, NodeView, NodeViewConstructor } from "@milkdown/kit/prose/view";
import { $inputRule, $node, $prose, $remark } from "@milkdown/kit/utils";
import { translate } from "@/i18n";
import { useSettingsStore } from "@/stores/settingsStore";
import { BLOCK_DELETE_EVENT, createBlockDeleteButton, deleteBlockNode } from "./blockNodeUtils";

const TOC_REFRESH_EVENT = "taut:toc-refresh";
const TOC_LINE_RE = /^\[toc\]$/i;

export interface TocHeadingEntry {
  index: number;
  level: number;
  text: string;
  slug: string;
}

/**
 * Returns rendered Markdown heading elements inside a ProseMirror editor,
 * excluding headings embedded inside raw HTML blocks (`.taut-raw-html`) and empty headings
 * so DOM indices stay aligned 1:1 with Outline and `[TOC]` entries.
 */
export function getMarkdownHeadingElements(root: ParentNode): HTMLElement[] {
  const scope =
    root instanceof Element && root.classList.contains("ProseMirror")
      ? root
      : (root.querySelector(".ProseMirror") ?? root);
  return Array.from(scope.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")).filter(
    (el) => !el.closest(".taut-raw-html") && (el.textContent?.trim().length ?? 0) > 0,
  );
}

export function slugifyTocHeading(text: string): string {
  return (
    text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, "")
      .replace(/\s+/g, "-") || "section"
  );
}

export function extractDocHeadings(doc: ProseMirrorNode): TocHeadingEntry[] {
  const items: TocHeadingEntry[] = [];
  const slugCounts = new Map<string, number>();

  doc.descendants((node) => {
    if (node.type.name === "heading") {
      const level = Math.max(1, Math.min(6, Number(node.attrs.level ?? 1)));
      const text = node.textContent.trim();
      if (text.length > 0) {
        const base = slugifyTocHeading(text);
        const count = slugCounts.get(base) ?? 0;
        slugCounts.set(base, count + 1);
        const slug = count === 0 ? base : `${base}-${count}`;
        items.push({ index: items.length, level, text, slug });
      }
      return false;
    }
    return true;
  });

  return items;
}

function headingsSignature(items: TocHeadingEntry[]): string {
  return items.map((h) => `${h.level}:${h.text}`).join("\u001f");
}

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
}

function transformTocParagraphs(node: MdastNode): void {
  if (!Array.isArray(node.children)) return;

  for (let i = 0; i < node.children.length; i += 1) {
    const child = node.children[i];
    if (
      child.type === "paragraph" &&
      Array.isArray(child.children) &&
      child.children.length === 1 &&
      child.children[0].type === "text" &&
      typeof child.children[0].value === "string" &&
      TOC_LINE_RE.test(child.children[0].value.trim())
    ) {
      node.children[i] = {
        type: "toc",
        value: child.children[0].value.trim(),
      };
      continue;
    }
    transformTocParagraphs(child);
  }
}

interface UnifiedDataBucket {
  toMarkdownExtensions?: unknown[];
}

function remarkTautToc(this: { data: () => UnifiedDataBucket }) {
  const data = this.data();
  const toMarkdownExtensions = data.toMarkdownExtensions ?? (data.toMarkdownExtensions = []);

  toMarkdownExtensions.push({
    handlers: {
      toc(node: MdastNode) {
        return typeof node.value === "string" && TOC_LINE_RE.test(node.value.trim())
          ? node.value.trim()
          : "[TOC]";
      },
    },
  });

  return (tree: MdastNode) => {
    transformTocParagraphs(tree);
  };
}

export const remarkTocPlugin = $remark(
  "remarkToc",
  () =>
    remarkTautToc as unknown as Parameters<typeof $remark>[1] extends (...args: never[]) => infer R
      ? R
      : never,
);

export const tocSchema = $node("toc", () => ({
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  attrs: {
    raw: { default: "[TOC]" },
  },
  parseDOM: [
    {
      tag: 'nav[data-type="toc"]',
      getAttrs: (dom) => ({
        raw: dom instanceof HTMLElement ? (dom.dataset.raw ?? "[TOC]") : "[TOC]",
      }),
    },
  ],
  toDOM: (node) => [
    "nav",
    {
      class: "taut-toc",
      "data-type": "toc",
      "data-raw": String(node.attrs.raw ?? "[TOC]"),
    },
    String(node.attrs.raw ?? "[TOC]"),
  ],
  parseMarkdown: {
    match: (node) => node.type === "toc",
    runner: (state, node, type) => {
      const raw = typeof node.value === "string" && node.value.trim() ? node.value.trim() : "[TOC]";
      state.addNode(type, { raw });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "toc",
    runner: (state, node) => {
      state.addNode("toc", undefined, String(node.attrs.raw ?? "[TOC]"));
    },
  },
}));

export const tocInputRule = $inputRule((ctx) => {
  const type = tocSchema.type(ctx);
  return new InputRule(/^\[TOC\]\s$/i, (state, _match, start) => {
    const $start = state.doc.resolve(start);
    if ($start.parent.type.name !== "paragraph") return null;
    const parentDepth = $start.depth;
    const containerDepth = parentDepth - 1;
    if (
      !$start
        .node(containerDepth)
        .canReplaceWith($start.index(containerDepth), $start.indexAfter(containerDepth), type)
    ) {
      return null;
    }
    const from = $start.before(parentDepth);
    const to = $start.after(parentDepth);
    const tocNode = type.create({ raw: "[TOC]" });
    const paragraphType = state.schema.nodes.paragraph;
    const nodes = paragraphType ? [tocNode, paragraphType.create()] : [tocNode];
    const tr = state.tr.replaceWith(from, to, nodes);
    if (paragraphType) {
      const caretPos = Math.min(tr.doc.content.size, from + tocNode.nodeSize + 1);
      tr.setSelection(TextSelection.near(tr.doc.resolve(caretPos)));
    }
    return tr;
  });
});

export function insertTocBlock(view: EditorView): boolean {
  const tocType = view.state.schema.nodes.toc;
  const paragraphType = view.state.schema.nodes.paragraph;
  if (!tocType) return false;

  const tocNode = tocType.create({ raw: "[TOC]" });
  const tr = view.state.tr.replaceSelectionWith(tocNode);
  if (paragraphType && tr.selection.to >= tr.doc.content.size) {
    tr.insert(tr.doc.content.size, paragraphType.create());
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

const tocSyncPluginKey = new PluginKey("taut-toc-sync");

const tocSyncPlugin = $prose(
  () =>
    new Plugin({
      key: tocSyncPluginKey,
      view(editorView) {
        let lastSig = headingsSignature(extractDocHeadings(editorView.state.doc));
        return {
          update(view, prevState) {
            if (view.state.doc === prevState.doc) return;
            const nextSig = headingsSignature(extractDocHeadings(view.state.doc));
            if (nextSig !== lastSig) {
              lastSig = nextSig;
              view.dom.dispatchEvent(new CustomEvent(TOC_REFRESH_EVENT));
            }
          },
        };
      },
    }),
);

const tocViewPlugin: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(SchemaReady);

  const tocView: NodeViewConstructor = (
    initialNode: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
  ): NodeView => {
    let currentNode = initialNode;
    let destroyed = false;

    const tr = (key: Parameters<typeof translate>[1]) =>
      translate(useSettingsStore.getState().locale, key);

    const nav = document.createElement("nav");
    nav.className = "taut-toc";
    nav.dataset.type = "toc";
    nav.dataset.raw = String(initialNode.attrs.raw ?? "[TOC]");
    nav.contentEditable = "false";

    const header = document.createElement("div");
    header.className = "taut-toc-header";

    const titleSpan = document.createElement("span");
    titleSpan.className = "taut-toc-title";

    const deleteSelf = () => {
      if (destroyed) return;
      const pos = getPos();
      if (typeof pos === "number") {
        deleteBlockNode(view, pos, currentNode.nodeSize);
      }
    };

    const deleteBtn = createBlockDeleteButton(tr("block.deleteToc"), deleteSelf);
    deleteBtn.classList.add("taut-toc-delete");

    header.appendChild(titleSpan);
    header.appendChild(deleteBtn);

    const listHost = document.createElement("div");
    listHost.className = "taut-toc-body";

    nav.appendChild(header);
    nav.appendChild(listHost);

    const renderList = () => {
      if (destroyed) return;
      const tocLabel = tr("toc.title");
      titleSpan.textContent = tocLabel;
      nav.setAttribute("aria-label", tocLabel);
      const deleteLabel = tr("block.deleteToc");
      deleteBtn.title = deleteLabel;
      deleteBtn.setAttribute("aria-label", deleteLabel);

      const headings = extractDocHeadings(view.state.doc);
      listHost.innerHTML = "";

      if (headings.length === 0) {
        const empty = document.createElement("p");
        empty.className = "taut-toc-empty";
        empty.textContent = tr("toc.empty");
        listHost.appendChild(empty);
        return;
      }

      const minLevel = Math.min(...headings.map((h) => h.level));
      const ul = document.createElement("ul");
      ul.className = "taut-toc-list";

      for (const heading of headings) {
        const li = document.createElement("li");
        li.className = "taut-toc-item";
        const depth = Math.max(0, heading.level - minLevel);
        li.dataset.level = String(heading.level);
        li.dataset.depth = String(depth);
        li.style.paddingLeft = `${depth * 16}px`;

        const link = document.createElement("a");
        link.className = "taut-toc-link";
        link.href = `#${heading.slug}`;
        link.textContent = heading.text;
        link.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const headingEls = getMarkdownHeadingElements(view.dom);
          const target = headingEls[heading.index];
          target?.scrollIntoView({ behavior: "smooth", block: "start" });
        });

        li.appendChild(link);
        ul.appendChild(li);
      }

      listHost.appendChild(ul);
    };

    const handleRefresh = () => {
      renderList();
    };

    view.dom.addEventListener(TOC_REFRESH_EVENT, handleRefresh);
    nav.addEventListener(BLOCK_DELETE_EVENT, deleteSelf);

    const unsubLocale = useSettingsStore.subscribe((state, prev) => {
      if (!destroyed && state.locale !== prev.locale) {
        renderList();
      }
    });

    renderList();

    return {
      dom: nav,
      update(updatedNode) {
        if (updatedNode.type.name !== "toc") return false;
        currentNode = updatedNode;
        nav.dataset.raw = String(updatedNode.attrs.raw ?? "[TOC]");
        renderList();
        return true;
      },
      destroy() {
        destroyed = true;
        view.dom.removeEventListener(TOC_REFRESH_EVENT, handleRefresh);
        nav.removeEventListener(BLOCK_DELETE_EVENT, deleteSelf);
        unsubLocale();
      },
      stopEvent: () => true,
      ignoreMutation: () => true,
    };
  };

  const entry: [string, NodeViewConstructor] = ["toc", tocView];
  ctx.update(nodeViewCtx, (prev) => [...prev.filter(([id]) => id !== "toc"), entry]);
};

export const tocPlugins: MilkdownPlugin[] = [
  remarkTocPlugin.options,
  remarkTocPlugin.plugin,
  tocSchema,
  tocInputRule,
  tocSyncPlugin,
  tocViewPlugin,
];
