<p align="center">
  <strong>English</strong> | <a href="THEMES.zh-CN.md">简体中文</a>
</p>

# Custom Themes Guide

Taut ships with three built-in Typora-inspired themes and supports dropping custom `.css` files directly into your local configuration directory.

## Built-in Themes

| Theme ID     | Name       | Style                                                   |
| :----------- | :--------- | :------------------------------------------------------ |
| `taut-light` | Taut Light | Clean neutral light canvas with sans-serif typography   |
| `taut-dark`  | Taut Dark  | Low-glare dark canvas with syntax-balanced contrast     |
| `newsprint`  | Newsprint  | Warm paper canvas with classic serif reading typography |

## Installing Custom Themes

1. Open **Preferences** (`Ctrl+,` on Windows/Linux, `⌘+,` on macOS).
2. Navigate to **Appearance** → **Custom Themes**.
3. Click **Open Themes Folder** to reveal `<app_config_dir>/themes/`.
4. Place any `.css` file inside that folder and click the refresh button in Preferences.
5. Select your theme to apply it immediately (changes persist across restarts and sync across windows).

### Naming Your Theme

Add an optional `@name:` header comment within the first 12 lines of your CSS file to control the display name shown in Preferences:

```css
/* @name: Solarized Paper */
```

If omitted, Taut derives the display name automatically from the filename (e.g. `midnight-ink.css` → `Midnight Ink`).

## CSS Variable Reference (`--taut-*`)

Custom themes are injected on top of the base layout styles. Override any subset of the `--taut-*` custom properties on `:root`:

### Surfaces & Borders

| Variable                    | Description                                       | Default (`taut-light`)   |
| :-------------------------- | :------------------------------------------------ | :----------------------- |
| `--taut-bg`                 | Primary editor & window background                | `#ffffff`                |
| `--taut-bg-subtle`          | Sidebar, titlebar, table header, and card surface | `#f8f9fb`                |
| `--taut-bg-hover`           | Hover highlight for buttons and tree items        | `rgba(15, 23, 42, 0.06)` |
| `--taut-border`             | Hairline dividers, inputs, and table borders      | `#e5e8ee`                |
| `--taut-code-bg`            | Inline code and fenced code block background      | `#f3f5f8`                |
| `--taut-frontmatter-bg`     | YAML Frontmatter block background                 | `#f8fafc`                |
| `--taut-frontmatter-border` | YAML Frontmatter dashed border color              | `#e2e8f0`                |
| `--taut-blockquote-border`  | Left accent bar of blockquotes                    | `#d0d7de`                |

### Typography & Accents

| Variable                  | Description                                                   | Default (`taut-light`)                              |
| :------------------------ | :------------------------------------------------------------ | :-------------------------------------------------- |
| `--taut-text`             | Primary body text color                                       | `#1f2328`                                           |
| `--taut-text-muted`       | Secondary labels, captions, and blockquote text               | `#656d76`                                           |
| `--taut-heading`          | Heading (`h1`–`h4`) color                                     | `#111827`                                           |
| `--taut-accent`           | Links, active focus rings, caret, and accents                 | `#2563eb`                                           |
| `--taut-font-sans`        | Body & UI font stack                                          | System sans + CJK fallbacks                         |
| `--taut-font-mono`        | Code block & source mode monospace font stack                 | `JetBrains Mono`, `Cascadia Code`, `Fira Code`, ... |
| `--taut-editor-font-size` | Base prose font size (also adjustable via Preferences slider) | `16px`                                              |
| `--taut-editor-max-width` | Centered writing column width (also adjustable via slider)    | `780px`                                             |

### Code Syntax Highlighting (CodeMirror 6)

| Variable             | Token Group                       | Default (`taut-light`) |
| :------------------- | :-------------------------------- | :--------------------- |
| `--taut-syn-keyword` | Keywords, control flow, operators | `#cf222e`              |
| `--taut-syn-fn`      | Function and method names         | `#8250df`              |
| `--taut-syn-const`   | Numbers, booleans, constants      | `#0550ae`              |
| `--taut-syn-type`    | Types, classes, interfaces        | `#0550ae`              |
| `--taut-syn-string`  | String literals                   | `#0a3069`              |
| `--taut-syn-comment` | Comments                          | `#6e7781`              |

> **Tip for Dark Themes**: Include `color-scheme: dark;` inside `:root` so native scrollbars and form controls match your palette.

## Starter Theme Template

Save the snippet below as `solarized-warm.css` inside your Taut `themes/` folder:

```css
/* @name: Solarized Warm */

:root {
  --taut-bg: #fdf6e3;
  --taut-bg-subtle: #eee8d5;
  --taut-bg-hover: rgba(101, 123, 131, 0.12);
  --taut-border: #dcd5c1;
  --taut-text: #586e75;
  --taut-text-muted: #839496;
  --taut-heading: #073642;
  --taut-accent: #268bd2;
  --taut-code-bg: #f3ecda;
  --taut-frontmatter-bg: #f5eedb;
  --taut-frontmatter-border: #d5ceb9;
  --taut-blockquote-border: #2aa198;
  --taut-syn-keyword: #859900;
  --taut-syn-fn: #268bd2;
  --taut-syn-const: #d33682;
  --taut-syn-type: #b58900;
  --taut-syn-string: #2aa198;
  --taut-syn-comment: #93a1a1;
  color-scheme: light;
}

.taut-editor .ProseMirror h1 {
  border-bottom-width: 2px;
}
```

## Print & HTML Export Compatibility

- **Standalone HTML Export** automatically embeds the active CSS rules so your exported `.html` matches the look of your theme.
- **Print / PDF Export** applies [src/themes/print.css](../src/themes/print.css) under `@media print` to hide editor chrome and prevent awkward page breaks inside code blocks, tables, math blocks, and Mermaid diagrams. Avoid overriding `@media print` visibility rules unless you intend to customize printed pagination.
