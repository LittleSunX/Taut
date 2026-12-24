export interface OutlineHeading {
  index: number;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  line: number;
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE_RE = /^(\s*)(`{3,}|~{3,})/;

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
 * Extracts ATX headings (`#`..`######`) with 1-based line numbers while safely
 * ignoring leading YAML Frontmatter and fenced code blocks.
 */
export function extractHeadingsFromMarkdown(markdown: string): OutlineHeading[] {
  if (!markdown) {
    return [];
  }

  const lines = markdown.split(/\r?\n/);
  const headings: OutlineHeading[] = [];
  let lineIndex = 0;

  // Skip leading YAML Frontmatter block if present
  if (lines[0]?.trim() === "---") {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === "---" || lines[i].trim() === "...") {
        lineIndex = i + 1;
        break;
      }
    }
  }

  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;

  for (let i = lineIndex; i < lines.length; i++) {
    const line = lines[i];

    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[2];
      const char = marker[0];
      if (!activeFenceChar) {
        activeFenceChar = char;
        activeFenceLen = marker.length;
        continue;
      }
      if (char === activeFenceChar && marker.length >= activeFenceLen && line.trim() === marker) {
        activeFenceChar = null;
        activeFenceLen = 0;
        continue;
      }
    }

    if (activeFenceChar) {
      continue;
    }

    const match = HEADING_RE.exec(line);
    if (!match) {
      continue;
    }

    const level = match[1].length as 1 | 2 | 3 | 4 | 5 | 6;
    const cleaned = cleanInlineMarkdown(match[2]);
    if (!cleaned) {
      continue;
    }

    headings.push({
      index: headings.length,
      level,
      text: cleaned,
      line: i + 1,
    });
  }

  return headings;
}
