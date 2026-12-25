import { $remark } from "@milkdown/kit/utils";
import remarkMath from "remark-math";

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
