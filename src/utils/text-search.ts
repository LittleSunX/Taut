export interface FindOptions {
  caseSensitive: boolean;
  useRegex: boolean;
  wholeWord?: boolean;
}

export interface TextMatch {
  index: number;
  start: number;
  end: number;
  line: number;
  column: number;
  text: string;
  captures?: Array<string | undefined>;
  namedGroups?: Record<string, string>;
}

export interface FindResult {
  matches: TextMatch[];
  truncated: boolean;
  error: string | null;
}

export const MAX_TEXT_MATCHES = 10_000;

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildPatternSource(query: string, options: FindOptions): string {
  const baseSource = options.useRegex ? query : escapeRegExp(query);
  if (!options.wholeWord) {
    return baseSource;
  }
  const startsWord = /^\w/.test(query);
  const endsWord = /\w$/.test(query);
  if (options.useRegex || (startsWord && endsWord)) {
    return `\\b(?:${baseSource})\\b`;
  }
  if (startsWord) {
    return `\\b(?:${baseSource})`;
  }
  if (endsWord) {
    return `(?:${baseSource})\\b`;
  }
  return baseSource;
}

export function buildSearchRegex(query: string, options: FindOptions): RegExp {
  const source = buildPatternSource(query, options);
  const flags = options.caseSensitive ? "g" : "gi";
  return new RegExp(source, flags);
}

/**
 * Expands JS regex replacement syntax (`$$`, `$&`, `$1`..`$99`, `$<name>`) directly from
 * the original full-text `RegExpExecArray` captures so lookahead/lookbehind patterns
 * (e.g. `foo(?=bar)`, `(?<=a)b`) replace accurately without losing surrounding context.
 */
export function expandRegexReplacement(
  replacement: string,
  matchedText: string,
  captures: Array<string | undefined>,
  namedGroups?: Record<string, string>,
): string {
  return replacement.replace(
    /\$(?:\$|&|<([^>]+)>|(\d{1,2}))/g,
    (token, groupName: string | undefined, groupNum: string | undefined) => {
      if (token === "$$") return "$";
      if (token === "$&") return matchedText;
      if (groupName !== undefined) {
        return namedGroups?.[groupName] ?? "";
      }
      if (groupNum !== undefined) {
        const idx = Number.parseInt(groupNum, 10);
        if (idx >= 1 && idx <= captures.length) {
          return captures[idx - 1] ?? "";
        }
        // Per ECMAScript GetSubstitution: if two-digit $nn exceeds capture count,
        // fall back to single-digit $n plus the trailing digit literally (e.g. $10 -> $1 + "0").
        if (groupNum.length === 2) {
          const singleIdx = Number.parseInt(groupNum[0], 10);
          if (singleIdx >= 1 && singleIdx <= captures.length) {
            return `${captures[singleIdx - 1] ?? ""}${groupNum[1]}`;
          }
        }
        return token;
      }
      return token;
    },
  );
}

export function replaceMatchedFragment(
  matchedText: string,
  replacement: string,
  query: string,
  options: FindOptions,
  matchContext?: {
    captures?: Array<string | undefined>;
    namedGroups?: Record<string, string>;
  },
): string {
  if (!options.useRegex) {
    return replacement;
  }
  if (matchContext?.captures !== undefined) {
    return expandRegexReplacement(
      replacement,
      matchedText,
      matchContext.captures,
      matchContext.namedGroups,
    );
  }
  try {
    const singleRegex = new RegExp(
      buildPatternSource(query, options),
      options.caseSensitive ? "" : "i",
    );
    return matchedText.replace(singleRegex, replacement);
  } catch {
    return replacement;
  }
}

/**
 * Single-pass incremental search that tracks 1-based line and 0-based column
 * without allocating a full-file line-offset index array, capped at `MAX_TEXT_MATCHES`.
 */
export function findTextMatches(content: string, query: string, options: FindOptions): FindResult {
  if (!query) {
    return { matches: [], truncated: false, error: null };
  }

  let regex: RegExp;
  try {
    regex = buildSearchRegex(query, options);
  } catch (err) {
    return {
      matches: [],
      truncated: false,
      error: err instanceof Error ? err.message : "Invalid regular expression",
    };
  }

  const matches: TextMatch[] = [];
  let truncated = false;
  let line = 1;
  let lineStart = 0;
  let scannedUpTo = 0;
  let execMatch: RegExpExecArray | null;

  while ((execMatch = regex.exec(content)) !== null) {
    if (matches.length >= MAX_TEXT_MATCHES) {
      truncated = true;
      break;
    }

    const matchedText = execMatch[0];
    const start = execMatch.index;
    const end = start + matchedText.length;

    // Advance line counter incrementally from previous match offset
    while (scannedUpTo < start) {
      const nl = content.indexOf("\n", scannedUpTo);
      if (nl === -1 || nl >= start) {
        scannedUpTo = start;
        break;
      }
      line++;
      lineStart = nl + 1;
      scannedUpTo = lineStart;
    }

    matches.push({
      index: matches.length,
      start,
      end,
      line,
      column: start - lineStart,
      text: matchedText,
      ...(options.useRegex
        ? {
            captures: execMatch.slice(1),
            namedGroups: execMatch.groups,
          }
        : {}),
    });

    // Guard against zero-length regex matches (e.g. `^`, `a*`) causing infinite loops.
    if (matchedText.length === 0) {
      regex.lastIndex += 1;
    }
  }

  return { matches, truncated, error: null };
}

export function replaceMatchAt(
  content: string,
  match: TextMatch,
  replacement: string,
  query: string,
  options: FindOptions,
): string {
  const before = content.slice(0, match.start);
  const after = content.slice(match.end);
  return (
    before +
    replaceMatchedFragment(match.text, replacement, query, options, {
      captures: match.captures,
      namedGroups: match.namedGroups,
    }) +
    after
  );
}

export function replaceAllMatches(
  content: string,
  query: string,
  replacement: string,
  options: FindOptions,
): { nextContent: string; count: number; error: string | null } {
  if (!query) {
    return { nextContent: content, count: 0, error: null };
  }

  let regex: RegExp;
  try {
    regex = buildSearchRegex(query, options);
  } catch (err) {
    return {
      nextContent: content,
      count: 0,
      error: err instanceof Error ? err.message : "Invalid regular expression",
    };
  }

  let count = 0;
  const nextContent = options.useRegex
    ? content.replace(regex, (...args) => {
        count++;
        const matched = String(args[0] ?? "");
        const lastArg = args[args.length - 1];
        const hasGroups = typeof lastArg === "object" && lastArg !== null;
        const captureEnd = hasGroups ? args.length - 3 : args.length - 2;
        const captures = args.slice(1, captureEnd) as Array<string | undefined>;
        const namedGroups = hasGroups ? (lastArg as Record<string, string>) : undefined;
        return expandRegexReplacement(replacement, matched, captures, namedGroups);
      })
    : content.replace(regex, () => {
        count++;
        return replacement;
      });

  return { nextContent, count, error: null };
}
