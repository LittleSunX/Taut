export type Platform = "windows" | "macos" | "linux" | "web";

const EXTERNAL_PROTOCOL_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

export function isRelativeAssetSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed || trimmed.startsWith("#")) {
    return false;
  }
  return !EXTERNAL_PROTOCOL_RE.test(trimmed);
}

export function normalizeRelativeAssetPath(src: string): string {
  const trimmed = src.trim();
  // Strip optional URL query or fragment (e.g. `./assets/diagram.svg?v=2#dark`)
  const withoutSuffix = trimmed.split(/[?#]/, 1)[0] ?? "";
  const normalized = withoutSuffix.replace(/\\/g, "/");
  const withoutLeadingDot = normalized.replace(/^(?:\.\/)+/, "");
  return withoutLeadingDot.replace(/^\/+/, "");
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function encodePathSegments(path: string): string {
  return path
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(safeDecodeSegment(segment)))
    .join("/");
}

/**
 * Maps a Markdown-relative image path (e.g. `./assets/demo.png`) into a
 * platform-correct `taut-img` custom protocol URL for WebView rendering.
 * The raw Markdown source is never modified.
 */
export function resolveAssetUrl(
  rawSrc: string,
  assetToken: string | null,
  platform: Platform,
): string {
  if (!assetToken || !isRelativeAssetSrc(rawSrc) || platform === "web") {
    return rawSrc;
  }

  const normalized = normalizeRelativeAssetPath(rawSrc);
  if (!normalized) {
    return rawSrc;
  }

  const encodedToken = encodeURIComponent(assetToken);
  const encodedPath = encodePathSegments(normalized);

  if (platform === "windows") {
    return `http://taut-img.localhost/${encodedToken}/${encodedPath}`;
  }

  return `taut-img://localhost/${encodedToken}/${encodedPath}`;
}
