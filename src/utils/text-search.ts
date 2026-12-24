export interface FindOptions {
  caseSensitive: boolean;
  useRegex: boolean;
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
  error: string | null;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildSearchRegex(query: string, options: FindOptions): RegExp {
  const source = options.useRegex ? query : escapeRegExp(query);
  const flags = options.caseSensitive ? "g" : "gi";
  return new RegExp(source, flags);
}

function buildLineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function offsetToLineColumn(
  lineStarts: number[],
  offset: number,
): { line: number; column: number } {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const lineIdx = Math.max(0, hi);
  return {
    line: lineIdx + 1,
    column: offset - lineStarts[lineIdx],
  };
}

export function findTextMatches(content: string, query: string, options: FindOptions): FindResult {
  if (!query) {
    return { matches: [], error: null };
  }

  let regex: RegExp;
  try {
    regex = buildSearchRegex(query, options);
  } catch (err) {
    return {
      matches: [],
      error: err instanceof Error ? err.message : "Invalid regular expression",
    };
  }

  const lineStarts = buildLineStarts(content);
  const matches: TextMatch[] = [];
  let execMatch: RegExpExecArray | null;

  while ((execMatch = regex.exec(content)) !== null) {
    const matchedText = execMatch[0];
    const start = execMatch.index;
    const end = start + matchedText.length;
    const { line, column } = offsetToLineColumn(lineStarts, start);

    matches.push({
      index: matches.length,
      start,
      end,
      line,
      column,
      text: matchedText,
    });

    // Guard against zero-length regex matches (e.g. `^`, `a*`) causing infinite loops.
    if (matchedText.length === 0) {
      regex.lastIndex += 1;
    }
    if (matches.length >= 10000) {
      break;
    }
  }

  return { matches, error: null };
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
  if (!options.useRegex) {
    return before + replacement + after;
  }
  try {
    const singleRegex = new RegExp(query, options.caseSensitive ? "" : "i");
    const replaced = match.text.replace(singleRegex, replacement);
    return before + replaced + after;
  } catch {
    return before + replacement + after;
  }
}

export function replaceAllMatches(
  content: string,
  query: string,
  replacement: string,
  options: FindOptions,
): { nextContent: string; count: number; error: string | null } {
  const { matches, error } = findTextMatches(content, query, options);
  if (error || matches.length === 0) {
    return { nextContent: content, count: 0, error };
  }

  const regex = buildSearchRegex(query, options);
  const nextContent = options.useRegex
    ? content.replace(regex, replacement)
    : content.replace(regex, () => replacement);

  return { nextContent, count: matches.length, error: null };
}
