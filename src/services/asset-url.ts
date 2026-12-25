export type Platform = "windows" | "macos" | "linux" | "web";
export type ImageWidthPreset = 25 | 50 | 75 | null;

const EXTERNAL_PROTOCOL_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const IMAGE_WIDTH_FRAGMENT_RE = /#w=(25|50|75)%?$/i;

export function parseImageWidthPercent(rawSrc: string): ImageWidthPreset {
  const match = IMAGE_WIDTH_FRAGMENT_RE.exec(rawSrc.trim());
  if (!match) return null;
  const parsed = Number(match[1]);
  if (parsed === 25 || parsed === 50 || parsed === 75) {
    return parsed;
  }
  return null;
}

export function setImageWidthPercent(rawSrc: string, width: ImageWidthPreset): string {
  const stripped = rawSrc.trim().replace(IMAGE_WIDTH_FRAGMENT_RE, "");
  if (!stripped || width === null) {
    return stripped;
  }
  return `${stripped}#w=${width}%`;
}

export function isLocalAssetsImageSrc(rawSrc: string): boolean {
  if (!isRelativeAssetSrc(rawSrc)) return false;
  const normalized = normalizeRelativeAssetPath(rawSrc).toLowerCase();
  const segments = normalized.split("/");
  if (segments.length < 2) return false;
  return segments
    .slice(0, -1)
    .some((seg) => seg === "assets" || (seg.endsWith(".assets") && seg.length > ".assets".length));
}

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

/**
 * Resolves every relative image URL inside an HTML `srcset` attribute
 * (e.g. `assets/dark.png` or `assets/a.png 1x, assets/a@2x.png 2x`) into
 * platform-specific `taut-img` URLs without mutating Markdown source.
 */
export function resolveSrcset(
  rawSrcset: string,
  assetToken: string | null,
  platform: Platform,
): string {
  return rawSrcset
    .split(",")
    .map((candidate) => {
      const trimmed = candidate.trim();
      if (!trimmed) return "";
      const spaceIdx = trimmed.search(/\s/);
      if (spaceIdx === -1) {
        return resolveAssetUrl(trimmed, assetToken, platform);
      }
      const url = trimmed.slice(0, spaceIdx);
      const descriptor = trimmed.slice(spaceIdx);
      return `${resolveAssetUrl(url, assetToken, platform)}${descriptor}`;
    })
    .filter(Boolean)
    .join(", ");
}
