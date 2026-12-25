import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const DIST_DIR = resolve("dist");
const INDEX_HTML_PATH = resolve(DIST_DIR, "index.html");

const MAX_ENTRY_GZIP_KB = 135;
const MAX_TOTAL_EAGER_JS_GZIP_KB = 385;
const FORBIDDEN_EAGER_PATTERNS = [
  /katex/i,
  /SourceEditor/i,
  /codemirror/i,
  /mermaid/i,
  /swimlane/i,
];

function gzipSizeKb(filePath) {
  const raw = readFileSync(filePath);
  const gz = gzipSync(raw, { level: 9 });
  return gz.length / 1024;
}

const html = readFileSync(INDEX_HTML_PATH, "utf8");

const scriptMatches = [...html.matchAll(/<script[^>]+src="\/(assets\/[^"]+\.js)"/g)].map(
  (m) => m[1],
);
const preloadMatches = [
  ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="\/(assets\/[^"]+\.js)"/g),
].map((m) => m[1]);

const eagerJsAssets = [...new Set([...scriptMatches, ...preloadMatches])];

if (scriptMatches.length === 0) {
  console.error("[bundle-budget] Failed to locate main entry <script> in dist/index.html");
  process.exit(1);
}

let totalEagerGzipKb = 0;
const failures = [];

for (const relAsset of eagerJsAssets) {
  for (const forbidden of FORBIDDEN_EAGER_PATTERNS) {
    if (forbidden.test(relAsset)) {
      failures.push(`Lazy-loaded chunk leaked into initial HTML preload: ${relAsset}`);
    }
  }

  const kb = gzipSizeKb(resolve(DIST_DIR, relAsset));
  totalEagerGzipKb += kb;
  console.log(`[bundle-budget] eager ${relAsset}: ${kb.toFixed(2)} kB gzip`);

  if (scriptMatches.includes(relAsset) && kb > MAX_ENTRY_GZIP_KB) {
    failures.push(
      `Entry bundle ${relAsset} (${kb.toFixed(2)} kB gzip) exceeded limit (${MAX_ENTRY_GZIP_KB} kB)`,
    );
  }
}

console.log(
  `[bundle-budget] total eager JS: ${totalEagerGzipKb.toFixed(2)} kB gzip (budget: <= ${MAX_TOTAL_EAGER_JS_GZIP_KB} kB)`,
);

if (totalEagerGzipKb > MAX_TOTAL_EAGER_JS_GZIP_KB) {
  failures.push(
    `Total eager JS (${totalEagerGzipKb.toFixed(2)} kB gzip) exceeded budget (${MAX_TOTAL_EAGER_JS_GZIP_KB} kB)`,
  );
}

if (failures.length > 0) {
  for (const msg of failures) {
    console.error(`[bundle-budget] FAIL: ${msg}`);
  }
  process.exit(1);
}

console.log("[bundle-budget] OK: Cold-start bundle size & lazy-load boundaries are within budget.");
