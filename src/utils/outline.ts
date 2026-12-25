export interface OutlineHeading {
  index: number;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  line: number;
}

const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE_RE = /^(\s*)(`{3,}|~{3,})/;
const MATH_FENCE_RE = /^\s*\$\$\s*$/;

function cleanInlineMarkdown(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__|\*|_|~~)(.*?)\1/g, "$2")
    .replace(/<[^>]+>/g, "")
    .trim();
}

/**
 * Extracts ATX headings (`#`..`######`) with 1-based line numbers using zero-split
 * line scanning (no massive temporary line array on 100k+ line documents), while
 * safely ignoring leading YAML Frontmatter and fenced code blocks.
 */
export function extractHeadingsFromMarkdown(markdown: string): OutlineHeading[] {
  const len = markdown.length;
  if (len === 0) {
    return [];
  }

  const headings: OutlineHeading[] = [];
  let pos = 0;
  let lineNum = 1;

  // Skip leading YAML Frontmatter block if present
  if (
    len >= 3 &&
    markdown.charCodeAt(0) === 45 &&
    markdown.charCodeAt(1) === 45 &&
    markdown.charCodeAt(2) === 45
  ) {
    const firstNl = markdown.indexOf("\n");
    const firstLine = (firstNl === -1 ? markdown : markdown.slice(0, firstNl)).trim();
    if (firstLine === "---" && firstNl !== -1) {
      let scan = firstNl + 1;
      let scanLine = 2;
      while (scan <= len) {
        const nl = markdown.indexOf("\n", scan);
        const end = nl === -1 ? len : nl;
        const trimmed = markdown.slice(scan, end).trim();
        if (trimmed === "---" || trimmed === "...") {
          pos = nl === -1 ? len : nl + 1;
          lineNum = scanLine + 1;
          break;
        }
        if (nl === -1) break;
        scan = nl + 1;
        scanLine++;
      }
    }
  }

  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;
  let inMathBlock = false;

  while (pos < len) {
    const nl = markdown.indexOf("\n", pos);
    const rawEnd = nl === -1 ? len : nl;
    const lineEnd = rawEnd > pos && markdown.charCodeAt(rawEnd - 1) === 13 ? rawEnd - 1 : rawEnd;

    // Fast path: skip lines that cannot possibly be a fence, math fence, or ATX heading without slicing!
    const firstChar = pos < lineEnd ? markdown.charCodeAt(pos) : 0;
    const maybeFence =
      firstChar === 96 || // `
      firstChar === 126 || // ~
      firstChar === 32 || // space
      firstChar === 9; // tab
    const maybeMathFence =
      !activeFenceChar &&
      (firstChar === 36 || // $
        firstChar === 32 ||
        firstChar === 9);
    const maybeHeading =
      !activeFenceChar &&
      !inMathBlock &&
      (firstChar === 35 || // #
        firstChar === 32); // up to 3 leading spaces per CommonMark

    if (maybeFence || maybeMathFence || maybeHeading) {
      const line = markdown.slice(pos, lineEnd);

      if (maybeFence && !inMathBlock) {
        const fenceMatch = FENCE_RE.exec(line);
        if (fenceMatch) {
          const marker = fenceMatch[2];
          const ch = marker[0];
          if (!activeFenceChar) {
            activeFenceChar = ch;
            activeFenceLen = marker.length;
          } else if (
            ch === activeFenceChar &&
            marker.length >= activeFenceLen &&
            line.trim() === marker
          ) {
            activeFenceChar = null;
            activeFenceLen = 0;
          }
          if (nl === -1) break;
          pos = nl + 1;
          lineNum++;
          continue;
        }
      }

      if (maybeMathFence && MATH_FENCE_RE.test(line)) {
        inMathBlock = !inMathBlock;
        if (nl === -1) break;
        pos = nl + 1;
        lineNum++;
        continue;
      }

      if (maybeHeading) {
        const match = HEADING_RE.exec(line);
        if (match) {
          const level = match[1].length as 1 | 2 | 3 | 4 | 5 | 6;
          const cleaned = cleanInlineMarkdown(match[2]);
          if (cleaned) {
            headings.push({
              index: headings.length,
              level,
              text: cleaned,
              line: lineNum,
            });
          }
        }
      }
    }

    if (nl === -1) break;
    pos = nl + 1;
    lineNum++;
  }

  return headings;
}
