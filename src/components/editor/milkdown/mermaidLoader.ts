type MermaidApi = typeof import("mermaid").default;

let mermaidPromise: Promise<MermaidApi> | null = null;
let renderCounter = 0;

function isDarkActiveTheme(): boolean {
  if (typeof document === "undefined") return false;
  const theme = document.documentElement.dataset.theme ?? "";
  if (theme === "taut-dark") return true;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    return window.getComputedStyle(document.documentElement).colorScheme === "dark";
  }
  return false;
}

/**
 * Dynamically imports Mermaid.js on first `mermaid` fenced code block,
 * strictly enforcing `securityLevel: "strict"` to prevent SVG XSS escalation.
 */
export async function renderMermaidSvg(source: string): Promise<string> {
  if (!mermaidPromise) {
    mermaidPromise = import("mermaid").then((mod) => mod.default);
  }
  const mermaid = await mermaidPromise;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: isDarkActiveTheme() ? "dark" : "neutral",
  });

  const id = `taut-mermaid-${++renderCounter}`;
  const { svg } = await mermaid.render(id, source);
  return svg;
}
