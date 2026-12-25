export interface FuzzyMatchResult {
  score: number;
  indices: number[];
}

function isBoundaryChar(ch: string): boolean {
  return ch === "/" || ch === "\\" || ch === "-" || ch === "_" || ch === "." || ch === " ";
}

/**
 * Lightweight, zero-dependency fuzzy subsequence matcher tuned for file paths and names.
 * Rewards prefix hits, path/word-boundary hits, consecutive runs, and shorter targets.
 */
export function fuzzyMatch(query: string, target: string): FuzzyMatchResult | null {
  const trimmed = query.trim();
  if (!trimmed) {
    return { score: 0, indices: [] };
  }

  const qLower = trimmed.toLowerCase();
  const tLower = target.toLowerCase();

  let qi = 0;
  const indices: number[] = [];
  let score = 0;
  let consecutive = 0;

  for (let ti = 0; ti < tLower.length && qi < qLower.length; ti++) {
    if (tLower[ti] === qLower[qi]) {
      indices.push(ti);
      score += 10;

      if (ti === 0) {
        score += 18;
      } else {
        const prev = target[ti - 1];
        if (isBoundaryChar(prev)) {
          score += 15;
        } else if (prev >= "a" && prev <= "z" && target[ti] >= "A" && target[ti] <= "Z") {
          // CamelCase boundary bonus
          score += 10;
        }
      }

      if (indices.length >= 2 && indices[indices.length - 2] === ti - 1) {
        consecutive++;
        score += 8 * Math.min(consecutive, 6);
      } else {
        consecutive = 0;
      }

      qi++;
    }
  }

  if (qi !== qLower.length) {
    return null;
  }

  // Exact filename match / prefix bonus
  const lastSlash = Math.max(tLower.lastIndexOf("/"), tLower.lastIndexOf("\\"));
  const fileName = lastSlash >= 0 ? tLower.slice(lastSlash + 1) : tLower;
  if (fileName === qLower) {
    score += 80;
  } else if (fileName.startsWith(qLower)) {
    score += 40;
  }

  // Gentle preference for tighter / shorter paths
  score -= Math.min(30, Math.floor(target.length * 0.25));

  return { score, indices };
}
