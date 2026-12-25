import { readThemeCss } from "@/services/tauri-api";

export type BuiltinThemeId = "taut-light" | "taut-dark" | "newsprint";

export interface BuiltinThemeOption {
  id: BuiltinThemeId;
  previewBg: string;
  previewSurface: string;
  previewText: string;
  previewAccent: string;
}

export const BUILTIN_THEMES: readonly BuiltinThemeOption[] = [
  {
    id: "taut-light",
    previewBg: "#ffffff",
    previewSurface: "#f8f9fb",
    previewText: "#1f2328",
    previewAccent: "#2563eb",
  },
  {
    id: "taut-dark",
    previewBg: "#15181e",
    previewSurface: "#1b1f27",
    previewText: "#dce3ec",
    previewAccent: "#60a5fa",
  },
  {
    id: "newsprint",
    previewBg: "#f6f3ec",
    previewSurface: "#ede8dd",
    previewText: "#2c2824",
    previewAccent: "#9a3412",
  },
] as const;

const USER_THEME_STYLE_ID = "taut-user-theme-style";

export function isBuiltinThemeId(id: string): id is BuiltinThemeId {
  return id === "taut-light" || id === "taut-dark" || id === "newsprint";
}

function getOrCreateUserStyleElement(): HTMLStyleElement | null {
  if (typeof document === "undefined") {
    return null;
  }
  let el = document.getElementById(USER_THEME_STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = USER_THEME_STYLE_ID;
    document.head.appendChild(el);
  }
  return el;
}

function notifyThemeChanged(themeId: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("taut:theme-changed", { detail: { themeId } }));
  }
}

/**
 * Applies either a built-in Typora theme (`taut-light`, `taut-dark`, `newsprint`)
 * or dynamically loads a custom CSS file from the user's `themes/` config folder.
 */
export async function applyActiveTheme(themeId: string): Promise<void> {
  if (typeof document === "undefined") {
    return;
  }

  const styleEl = getOrCreateUserStyleElement();

  if (isBuiltinThemeId(themeId)) {
    document.documentElement.dataset.theme = themeId;
    if (styleEl) {
      styleEl.textContent = "";
    }
    notifyThemeChanged(themeId);
    return;
  }

  if (themeId.startsWith("custom:")) {
    const fileName = themeId.slice("custom:".length);
    document.documentElement.dataset.theme = "taut-light";
    try {
      const css = await readThemeCss(fileName);
      if (styleEl) {
        styleEl.textContent = css;
      }
      notifyThemeChanged(themeId);
      return;
    } catch {
      // Fallback safely to taut-light if user deleted the external theme file.
      if (styleEl) {
        styleEl.textContent = "";
      }
      notifyThemeChanged("taut-light");
      return;
    }
  }

  document.documentElement.dataset.theme = "taut-light";
  if (styleEl) {
    styleEl.textContent = "";
  }
  notifyThemeChanged("taut-light");
}
