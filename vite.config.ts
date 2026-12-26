import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
  clearScreen: false,
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("katex")) {
            return "katex-vendor";
          }
          if (id.includes("@lezer")) {
            return "lezer";
          }
          if (id.includes("@codemirror")) {
            return "codemirror";
          }
          if (id.includes("@milkdown") || id.includes("prosemirror")) {
            return "milkdown-prose";
          }
          if (
            id.includes("remark") ||
            id.includes("mdast") ||
            id.includes("micromark") ||
            id.includes("unified") ||
            id.includes("unist")
          ) {
            return "markdown-ast";
          }
          if (id.includes("react") || id.includes("zustand")) {
            return "react-vendor";
          }
        },
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx", "src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: [
        "src/constants/**/*.ts",
        "src/stores/**/*.ts",
        "src/utils/**/*.ts",
        "src/services/asset-url.ts",
        "src/components/editor/milkdown/mathSyntax.ts",
        "src/components/editor/milkdown/linkUtils.ts",
        "src/components/editor/milkdown/blockNodeUtils.ts",
      ],
      thresholds: {
        statements: 80,
        branches: 75,
        functions: 75,
        lines: 80,
      },
    },
  },
});
