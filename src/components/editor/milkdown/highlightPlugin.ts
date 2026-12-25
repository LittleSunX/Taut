import { toggleMark } from "@milkdown/kit/prose/commands";
import { markRule } from "@milkdown/kit/prose";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { $command, $inputRule, $markSchema, $remark } from "@milkdown/kit/utils";

const EQUALS_CODE = 61; // '='

const CONSTRUCTS_WITHOUT_HIGHLIGHT = [
  "autolink",
  "destinationLiteral",
  "destinationRaw",
  "reference",
  "titleQuote",
  "titleApostrophe",
];

interface MicromarkPoint {
  line: number;
  column: number;
  offset: number;
}

interface MicromarkToken {
  type: string;
  start: MicromarkPoint;
  end: MicromarkPoint;
  _open?: boolean;
  _close?: boolean;
}

interface MicromarkContext {
  previous: number | null;
  events: MicromarkEvent[];
  parser: {
    constructs: {
      insideSpan: {
        null?: Array<{
          resolveAll?: (events: MicromarkEvent[], ctx: MicromarkContext) => MicromarkEvent[];
        }>;
      };
    };
  };
}

type MicromarkEvent = ["enter" | "exit", MicromarkToken, MicromarkContext];

interface MicromarkEffects {
  enter: (type: string) => MicromarkToken;
  exit: (type: string) => MicromarkToken;
  consume: (code: number) => void;
}

type MicromarkState = (code: number | null) => MicromarkState | undefined;

function isWhitespaceOrEof(code: number | null): boolean {
  if (code === null || code < 0) return true;
  if (code === 32 || code === 9 || code === 10 || code === 13 || code === 160) return true;
  return code > 127 && /\s/.test(String.fromCodePoint(code));
}

function spliceEvents(
  target: MicromarkEvent[],
  start: number,
  remove: number,
  items: MicromarkEvent[],
): void {
  // Chunked splice avoids argument-limit issues on very large documents.
  target.splice(start, remove);
  const chunkSize = 10_000;
  for (let offset = 0; offset < items.length; offset += chunkSize) {
    const chunk = items.slice(offset, offset + chunkSize);
    target.splice(start + offset, 0, ...chunk);
  }
}

function runResolveAll(
  constructs: Array<{
    resolveAll?: (events: MicromarkEvent[], ctx: MicromarkContext) => MicromarkEvent[];
  }>,
  events: MicromarkEvent[],
  context: MicromarkContext,
): MicromarkEvent[] {
  let result = events;
  const called = new Set<unknown>();
  for (const construct of constructs) {
    if (construct.resolveAll && !called.has(construct.resolveAll)) {
      called.add(construct.resolveAll);
      result = construct.resolveAll(result, context);
    }
  }
  return result;
}

function createMicromarkHighlightExtension() {
  const resolveAllHighlight = (
    events: MicromarkEvent[],
    context: MicromarkContext,
  ): MicromarkEvent[] => {
    let index = -1;
    while (++index < events.length) {
      if (
        events[index]?.[0] === "enter" &&
        events[index][1].type === "highlightSequenceTemporary" &&
        events[index][1]._close
      ) {
        let open = index;
        while (open--) {
          if (
            events[open]?.[0] === "exit" &&
            events[open][1].type === "highlightSequenceTemporary" &&
            events[open][1]._open &&
            events[index][1].end.offset - events[index][1].start.offset ===
              events[open][1].end.offset - events[open][1].start.offset
          ) {
            events[index][1].type = "highlightSequence";
            events[open][1].type = "highlightSequence";

            const highlightToken: MicromarkToken = {
              type: "highlight",
              start: { ...events[open][1].start },
              end: { ...events[index][1].end },
            };
            const textToken: MicromarkToken = {
              type: "highlightText",
              start: { ...events[open][1].end },
              end: { ...events[index][1].start },
            };

            const nextEvents: MicromarkEvent[] = [
              ["enter", highlightToken, context],
              ["enter", events[open][1], context],
              ["exit", events[open][1], context],
              ["enter", textToken, context],
            ];

            const insideSpan = context.parser.constructs.insideSpan.null;
            if (insideSpan) {
              const inner = runResolveAll(insideSpan, events.slice(open + 1, index), context);
              nextEvents.push(...inner);
            }

            nextEvents.push(
              ["exit", textToken, context],
              ["enter", events[index][1], context],
              ["exit", events[index][1], context],
              ["exit", highlightToken, context],
            );

            spliceEvents(events, open - 1, index - open + 3, nextEvents);
            index = open + nextEvents.length - 2;
            break;
          }
        }
      }
    }

    for (const event of events) {
      if (event[1].type === "highlightSequenceTemporary") {
        event[1].type = "data";
      }
    }
    return events;
  };

  const tokenizeHighlight = function (
    this: MicromarkContext,
    effects: MicromarkEffects,
    ok: MicromarkState,
    nok: MicromarkState,
  ): MicromarkState {
    const previous = this.previous;
    const events = this.events;
    let size = 0;

    const start: MicromarkState = (code) => {
      if (previous === EQUALS_CODE && events[events.length - 1]?.[1].type !== "characterEscape") {
        return nok(code);
      }
      effects.enter("highlightSequenceTemporary");
      return more(code);
    };

    const more: MicromarkState = (code) => {
      if (code === EQUALS_CODE) {
        // Strictly require exactly two `=` signs; `===` is never a highlight marker.
        if (size > 1) return nok(code);
        effects.consume(code);
        size += 1;
        return more;
      }
      if (size !== 2) return nok(code);

      const token = effects.exit("highlightSequenceTemporary");
      // Opening `==` must not be followed by whitespace; closing `==` must not be preceded by whitespace.
      // This keeps CJK punctuation inside highlights working while ignoring `a == b` and `== spaced ==`.
      token._open = !isWhitespaceOrEof(code);
      token._close = !isWhitespaceOrEof(previous);
      return ok(code);
    };

    return start;
  };

  const tokenizer = {
    name: "highlight",
    tokenize: tokenizeHighlight,
    resolveAll: resolveAllHighlight,
  };

  return {
    text: {
      [EQUALS_CODE]: tokenizer,
    },
    insideSpan: {
      null: [tokenizer],
    },
    attentionMarkers: {
      null: [EQUALS_CODE],
    },
  };
}

interface FromMarkdownCompileContext {
  enter: (node: Record<string, unknown>, token: unknown) => void;
  exit: (token: unknown) => void;
}

interface ToMarkdownState {
  enter: (construct: string) => () => void;
  createTracker: (info: Record<string, unknown>) => {
    move: (value: string) => string;
    current: () => Record<string, unknown>;
  };
  containerPhrasing: (node: unknown, info: Record<string, unknown>) => string;
}

function handleHighlightToMarkdown(
  node: unknown,
  _parent: unknown,
  state: ToMarkdownState,
  info: Record<string, unknown>,
): string {
  const tracker = state.createTracker(info);
  const exit = state.enter("highlight");
  let value = tracker.move("==");
  value += state.containerPhrasing(node, {
    ...tracker.current(),
    before: value,
    after: "=",
  });
  value += tracker.move("==");
  exit();
  return value;
}

interface UnifiedDataBucket {
  micromarkExtensions?: unknown[];
  fromMarkdownExtensions?: unknown[];
  toMarkdownExtensions?: unknown[];
}

function remarkTautHighlight(this: { data: () => UnifiedDataBucket }) {
  const data = this.data();
  const micromarkExtensions = data.micromarkExtensions ?? (data.micromarkExtensions = []);
  const fromMarkdownExtensions = data.fromMarkdownExtensions ?? (data.fromMarkdownExtensions = []);
  const toMarkdownExtensions = data.toMarkdownExtensions ?? (data.toMarkdownExtensions = []);

  micromarkExtensions.push(createMicromarkHighlightExtension());

  fromMarkdownExtensions.push({
    enter: {
      highlight(this: FromMarkdownCompileContext, token: unknown) {
        this.enter({ type: "highlight", children: [], position: undefined }, token);
      },
    },
    exit: {
      highlight(this: FromMarkdownCompileContext, token: unknown) {
        this.exit(token);
      },
    },
  });

  toMarkdownExtensions.push({
    handlers: {
      highlight: handleHighlightToMarkdown,
    },
    unsafe: [
      {
        character: "=",
        before: "=",
        after: "[^\\s=]",
        inConstruct: "phrasing",
        notInConstruct: CONSTRUCTS_WITHOUT_HIGHLIGHT,
      },
    ],
  });
}

export const remarkHighlightPlugin = $remark(
  "remarkHighlight",
  () =>
    remarkTautHighlight as unknown as Parameters<typeof $remark>[1] extends (
      ...args: never[]
    ) => infer R
      ? R
      : never,
);

export const highlightSchema = $markSchema("highlight", () => ({
  parseDOM: [
    { tag: "mark" },
    {
      tag: "span[data-type='highlight']",
    },
  ],
  toDOM: () => ["mark", { class: "taut-highlight" }, 0],
  parseMarkdown: {
    match: (node) => node.type === "highlight",
    runner: (state, node, markType) => {
      if (state.hasMark(markType)) {
        state.next(node.children);
        return;
      }
      state.openMark(markType);
      state.next(node.children);
      state.closeMark(markType);
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === "highlight",
    runner: (state, mark) => {
      state.withMark(mark, "highlight");
    },
  },
}));

export const toggleHighlightCommand = $command("ToggleHighlight", (ctx) => () => {
  return toggleMark(highlightSchema.type(ctx));
});

export const highlightInputRule = $inputRule((ctx) => {
  return markRule(/(?<![=\\])==([^\s=](?:[^=\n]*?[^\s=])?)==$/, highlightSchema.type(ctx));
});

export const highlightPlugins: MilkdownPlugin[] = [
  remarkHighlightPlugin.options,
  remarkHighlightPlugin.plugin,
  highlightSchema.ctx,
  highlightSchema.mark,
  toggleHighlightCommand,
  highlightInputRule,
];
