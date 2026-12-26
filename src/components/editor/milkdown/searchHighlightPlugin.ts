import { prosePluginsCtx, SchemaReady } from "@milkdown/kit/core";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import {
  buildSearchRegex,
  expandRegexReplacement,
  replaceMatchedFragment,
} from "@/utils/text-search";

export interface SearchHighlightQuery {
  query: string;
  caseSensitive: boolean;
  useRegex: boolean;
  wholeWord?: boolean;
  activeIndex: number;
}

export interface WysiwygSearchMatch {
  from: number;
  to: number;
  blockPos: number;
  blockSize: number;
  isCustomBlockView: boolean;
  isInlineAtom: boolean;
  captures?: Array<string | undefined>;
  namedGroups?: Record<string, string>;
}

export interface SearchMatchSummary {
  count: number;
  activeIndex: number;
  truncated: boolean;
  error: string | null;
}

interface SearchHighlightPluginState {
  spec: SearchHighlightQuery | null;
  matches: WysiwygSearchMatch[];
  truncated: boolean;
  error: string | null;
  decorations: DecorationSet;
}

const MAX_WYSIWYG_SEARCH_MATCHES = 2_000;
const CUSTOM_BLOCK_VIEW_NAMES = new Set(["code_block", "math_block"]);

export const SEARCH_HIGHLIGHT_CHANGED_EVENT = "taut:search-highlight-changed";

export interface BlockLocalSearchRange {
  from: number;
  to: number;
  active: boolean;
}

export const searchHighlightPluginKey = new PluginKey<SearchHighlightPluginState>(
  "taut-search-highlight",
);

const EMPTY_STATE: SearchHighlightPluginState = {
  spec: null,
  matches: [],
  truncated: false,
  error: null,
  decorations: DecorationSet.empty,
};

function computeSearchState(
  doc: ProseMirrorNode,
  spec: SearchHighlightQuery | null,
): SearchHighlightPluginState {
  if (!spec || !spec.query) {
    return EMPTY_STATE;
  }

  let regex: RegExp;
  try {
    regex = buildSearchRegex(spec.query, {
      caseSensitive: spec.caseSensitive,
      useRegex: spec.useRegex,
      wholeWord: spec.wholeWord,
    });
  } catch (err) {
    return {
      spec,
      matches: [],
      truncated: false,
      error: err instanceof Error ? err.message : "Invalid regular expression",
      decorations: DecorationSet.empty,
    };
  }

  const matches: WysiwygSearchMatch[] = [];
  let truncated = false;

  doc.descendants((node, pos) => {
    if (truncated) return false;
    if (!node.isTextblock) return true;

    const isCustomBlockView = CUSTOM_BLOCK_VIEW_NAMES.has(node.type.name);
    let blockText = "";
    const charToPos: number[] = [];

    node.forEach((child, offset) => {
      const childPos = pos + 1 + offset;
      if (child.isText && child.text) {
        blockText += child.text;
        for (let i = 0; i < child.text.length; i += 1) {
          charToPos.push(childPos + i);
        }
      } else if (child.type.name === "math_inline") {
        // Check matches inside inline math expressions as well (atom node highlights whole formula).
        const expr = String(child.attrs.value ?? "");
        if (expr) {
          regex.lastIndex = 0;
          if (regex.test(expr)) {
            if (matches.length >= MAX_WYSIWYG_SEARCH_MATCHES) {
              truncated = true;
            } else {
              matches.push({
                from: childPos,
                to: childPos + child.nodeSize,
                blockPos: pos,
                blockSize: node.nodeSize,
                isCustomBlockView: false,
                isInlineAtom: true,
              });
            }
          }
        }
        // Insert sentinel so matches never bridge across an inline atom node.
        blockText += "\uFFFC";
        charToPos.push(-1);
      } else if (child.isLeaf) {
        blockText += "\uFFFC";
        charToPos.push(-1);
      }
    });

    if (blockText.length === 0 || truncated) {
      return false;
    }

    regex.lastIndex = 0;
    let execMatch: RegExpExecArray | null;
    while ((execMatch = regex.exec(blockText)) !== null) {
      if (matches.length >= MAX_WYSIWYG_SEARCH_MATCHES) {
        truncated = true;
        break;
      }

      const matchedText = execMatch[0];
      if (matchedText.length === 0) {
        regex.lastIndex += 1;
        continue;
      }

      const startIdx = execMatch.index;
      const endIdx = startIdx + matchedText.length - 1;
      const from = charToPos[startIdx];
      const lastCharPos = charToPos[endIdx];

      if (
        typeof from === "number" &&
        from >= 0 &&
        typeof lastCharPos === "number" &&
        lastCharPos >= 0
      ) {
        matches.push({
          from,
          to: lastCharPos + 1,
          blockPos: pos,
          blockSize: node.nodeSize,
          isCustomBlockView,
          isInlineAtom: false,
          ...(spec.useRegex
            ? {
                captures: execMatch.slice(1),
                namedGroups: execMatch.groups,
              }
            : {}),
        });
      }
    }

    return false;
  });

  // Sort matches in document order (relevant when math_inline atoms coexist with text matches).
  matches.sort((a, b) => a.from - b.from || a.to - b.to);

  const safeActiveIndex =
    matches.length > 0 ? Math.max(0, Math.min(spec.activeIndex, matches.length - 1)) : 0;

  const decorations: Decoration[] = [];
  const customBlockState = new Map<number, { size: number; active: boolean }>();

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const isActive = i === safeActiveIndex;

    if (match.isCustomBlockView) {
      const existing = customBlockState.get(match.blockPos);
      customBlockState.set(match.blockPos, {
        size: match.blockSize,
        active: Boolean(existing?.active) || isActive,
      });
      continue;
    }

    if (match.isInlineAtom) {
      decorations.push(
        Decoration.node(match.from, match.to, {
          class: isActive ? "taut-search-match taut-search-match-active" : "taut-search-match",
        }),
      );
      continue;
    }

    decorations.push(
      Decoration.inline(match.from, match.to, {
        class: isActive ? "taut-search-match taut-search-match-active" : "taut-search-match",
      }),
    );
  }

  for (const [blockPos, info] of customBlockState.entries()) {
    decorations.push(
      Decoration.node(blockPos, blockPos + info.size, {
        class: info.active
          ? "taut-search-block-match taut-search-block-match-active"
          : "taut-search-block-match",
      }),
    );
  }

  return {
    spec: { ...spec, activeIndex: safeActiveIndex },
    matches,
    truncated,
    error: null,
    decorations: DecorationSet.create(doc, decorations),
  };
}

export function getWysiwygSearchSummary(view: EditorView): SearchMatchSummary {
  const state = searchHighlightPluginKey.getState(view.state) ?? EMPTY_STATE;
  return {
    count: state.matches.length,
    activeIndex: state.spec?.activeIndex ?? 0,
    truncated: state.truncated,
    error: state.error,
  };
}

export function getSearchMatchesForBlock(
  view: EditorView,
  blockPos: number,
): BlockLocalSearchRange[] {
  const state = searchHighlightPluginKey.getState(view.state);
  if (!state?.spec || state.matches.length === 0) {
    return [];
  }
  const activeIdx = state.spec.activeIndex;
  const contentStart = blockPos + 1;
  const localRanges: BlockLocalSearchRange[] = [];

  for (let i = 0; i < state.matches.length; i += 1) {
    const m = state.matches[i];
    if (m.blockPos === blockPos && m.isCustomBlockView) {
      const from = m.from - contentStart;
      const to = m.to - contentStart;
      if (to > from && from >= 0) {
        localRanges.push({ from, to, active: i === activeIdx });
      }
    }
  }
  return localRanges;
}

export function scrollActiveSearchMatchIntoView(view: EditorView): void {
  const activeEl =
    view.dom.querySelector<HTMLElement>(
      ".taut-search-match-active, .cm-taut-search-match-active",
    ) ?? view.dom.querySelector<HTMLElement>(".taut-search-block-match-active");
  activeEl?.scrollIntoView?.({
    behavior: "smooth",
    block: "center",
    inline: "nearest",
  });
}

export function setWysiwygSearchHighlight(
  view: EditorView,
  spec: SearchHighlightQuery | null,
  options?: { scrollToActive?: boolean },
): SearchMatchSummary {
  const tr = view.state.tr.setMeta(searchHighlightPluginKey, spec);
  view.dispatch(tr);
  if (options?.scrollToActive) {
    requestAnimationFrame(() => {
      if (!view.isDestroyed) {
        scrollActiveSearchMatchIntoView(view);
      }
    });
  }
  return getWysiwygSearchSummary(view);
}

/**
 * Replaces the currently highlighted match directly inside ProseMirror via a
 * single undoable transaction (no full-editor reload, preserves formatting & undo stack).
 */
export function replaceActiveWysiwygMatch(
  view: EditorView,
  replacement: string,
): SearchMatchSummary {
  const pluginState = searchHighlightPluginKey.getState(view.state);
  if (!pluginState?.spec || pluginState.matches.length === 0) {
    return getWysiwygSearchSummary(view);
  }

  const idx = Math.max(0, Math.min(pluginState.spec.activeIndex, pluginState.matches.length - 1));
  const match = pluginState.matches[idx];
  if (!match) {
    return getWysiwygSearchSummary(view);
  }

  const { query, caseSensitive, useRegex, wholeWord } = pluginState.spec;

  if (match.isInlineAtom) {
    const atom = view.state.doc.nodeAt(match.from);
    if (atom && atom.type.name === "math_inline") {
      const currentVal = String(atom.attrs.value ?? "");
      try {
        const regex = buildSearchRegex(query, { caseSensitive, useRegex, wholeWord });
        const nextVal = useRegex
          ? currentVal.replace(regex, (...args) => {
              const matched = String(args[0] ?? "");
              const lastArg = args[args.length - 1];
              const hasGroups = typeof lastArg === "object" && lastArg !== null;
              const captureEnd = hasGroups ? args.length - 3 : args.length - 2;
              const captures = args.slice(1, captureEnd) as Array<string | undefined>;
              const namedGroups = hasGroups ? (lastArg as Record<string, string>) : undefined;
              return expandRegexReplacement(replacement, matched, captures, namedGroups);
            })
          : currentVal.replace(regex, () => replacement);
        if (nextVal !== currentVal) {
          view.dispatch(
            view.state.tr.setNodeMarkup(match.from, undefined, {
              ...atom.attrs,
              value: nextVal,
            }),
          );
        }
      } catch {
        // Ignore invalid regex
      }
    }
    return getWysiwygSearchSummary(view);
  }

  const matchedText = view.state.doc.textBetween(match.from, match.to, "\n", "\uFFFC");
  const nextText = replaceMatchedFragment(
    matchedText,
    replacement,
    query,
    { caseSensitive, useRegex, wholeWord },
    { captures: match.captures, namedGroups: match.namedGroups },
  );

  view.dispatch(view.state.tr.insertText(nextText, match.from, match.to));
  return getWysiwygSearchSummary(view);
}

/**
 * Replaces all highlighted matches in a single atomic ProseMirror transaction
 * so `Ctrl+Z` undoes the entire Replace All in one step.
 */
export function replaceAllWysiwygMatches(
  view: EditorView,
  replacement: string,
): { replaced: number; summary: SearchMatchSummary } {
  const pluginState = searchHighlightPluginKey.getState(view.state);
  if (!pluginState?.spec || pluginState.matches.length === 0) {
    return { replaced: 0, summary: getWysiwygSearchSummary(view) };
  }

  const { query, caseSensitive, useRegex, wholeWord } = pluginState.spec;
  const tr = view.state.tr;
  let replaced = 0;

  for (let i = pluginState.matches.length - 1; i >= 0; i -= 1) {
    const match = pluginState.matches[i];
    if (match.isInlineAtom) {
      const atom = tr.doc.nodeAt(match.from);
      if (atom && atom.type.name === "math_inline") {
        const currentVal = String(atom.attrs.value ?? "");
        try {
          const regex = buildSearchRegex(query, { caseSensitive, useRegex, wholeWord });
          const nextVal = useRegex
            ? currentVal.replace(regex, (...args) => {
                const matched = String(args[0] ?? "");
                const lastArg = args[args.length - 1];
                const hasGroups = typeof lastArg === "object" && lastArg !== null;
                const captureEnd = hasGroups ? args.length - 3 : args.length - 2;
                const captures = args.slice(1, captureEnd) as Array<string | undefined>;
                const namedGroups = hasGroups ? (lastArg as Record<string, string>) : undefined;
                return expandRegexReplacement(replacement, matched, captures, namedGroups);
              })
            : currentVal.replace(regex, () => replacement);
          if (nextVal !== currentVal) {
            tr.setNodeMarkup(match.from, undefined, { ...atom.attrs, value: nextVal });
            replaced += 1;
          }
        } catch {
          // Ignore invalid regex
        }
      }
      continue;
    }

    const matchedText = tr.doc.textBetween(match.from, match.to, "\n", "\uFFFC");
    const nextText = replaceMatchedFragment(
      matchedText,
      replacement,
      query,
      { caseSensitive, useRegex, wholeWord },
      { captures: match.captures, namedGroups: match.namedGroups },
    );
    tr.insertText(nextText, match.from, match.to);
    replaced += 1;
  }

  if (replaced > 0) {
    view.dispatch(tr);
  }

  return { replaced, summary: getWysiwygSearchSummary(view) };
}

export const searchHighlightPlugin: MilkdownPlugin = (ctx) => async () => {
  await ctx.wait(SchemaReady);

  const plugin = new Plugin<SearchHighlightPluginState>({
    key: searchHighlightPluginKey,
    state: {
      init: () => EMPTY_STATE,
      apply(tr, prev, _oldState, newState) {
        const meta = tr.getMeta(searchHighlightPluginKey) as
          SearchHighlightQuery | null | undefined;
        if (meta !== undefined) {
          return computeSearchState(newState.doc, meta);
        }
        if (tr.docChanged && prev.spec) {
          return computeSearchState(newState.doc, prev.spec);
        }
        return prev;
      },
    },
    view() {
      return {
        update(editorView, prevState) {
          const nextSearch = searchHighlightPluginKey.getState(editorView.state);
          const prevSearch = searchHighlightPluginKey.getState(prevState);
          if (nextSearch !== prevSearch) {
            editorView.dom.dispatchEvent(new CustomEvent(SEARCH_HIGHLIGHT_CHANGED_EVENT));
          }
        },
      };
    },
    props: {
      decorations(state) {
        return searchHighlightPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
      },
    },
  });

  ctx.update(prosePluginsCtx, (prev) => [...prev, plugin]);
};
