type KatexModule = typeof import("katex").default;

let katexLoaderPromise: Promise<KatexModule> | null = null;

/**
 * Dynamically loads KaTeX and its stylesheet on first math node usage so
 * initial cold start stays free of KaTeX JS/font overhead.
 */
export function loadKatex(): Promise<KatexModule> {
  if (!katexLoaderPromise) {
    katexLoaderPromise = Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(
      ([mod]) => mod.default,
    );
  }
  return katexLoaderPromise;
}

export async function renderMathToHtml(expression: string, displayMode: boolean): Promise<string> {
  const katex = await loadKatex();
  return katex.renderToString(expression, {
    displayMode,
    throwOnError: false,
    strict: false,
    trust: false,
  });
}
