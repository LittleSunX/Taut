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

export function replaceMatchedFragment(
  matchedText: string,
  replacement: string,
  query: string,
  options: FindOptions,
): string {
  if (!options.useRegex) {
    return replacement;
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
  return before + replaceMatchedFragment(match.text, replacement, query, options) + after;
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
        try {
          return matched.replace(new RegExp(query, options.caseSensitive ? "" : "i"), replacement);
        } catch {
          return replacement;
        }
      })
    : content.replace(regex, () => {
        count++;
        return replacement;
      });

  return { nextContent, count, error: null };
}
