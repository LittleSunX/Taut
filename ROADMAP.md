<p align="center">
  <strong>English</strong> | <a href="ROADMAP.zh-CN.md">简体中文</a>
</p>

# Taut Roadmap

Taut aims to deliver a fast, open-source, local-first Typora-class Markdown writing experience without Electron bloat.

## v0.1.0-alpha (Current Milestone)

All core foundation and daily writing features are implemented and ready for initial alpha release:

- [x] **Cross-platform Desktop Shell**: Tauri 2.0 + Rust backend, OS-native multi-window editing, frameless custom titlebar (Windows/Linux) and native overlay titlebar + menu (macOS), single-instance OS `.md` file association.
- [x] **Typora-Style WYSIWYG & Source Editing**: Modular Milkdown (`@milkdown/kit`) with IME-safe input rules, YAML Frontmatter, GFM tables/task lists, DOMPurify-sanitized raw HTML, and instant toggle (`Ctrl+/`) to lazy-loaded CodeMirror 6 source mode with scroll sync.
- [x] **Local-First Atomic File Engine**: Same-directory atomic saves with Windows file-lock retry, UTF-8 BOM & `LF`/`CRLF` preservation, debounced auto-save, unsaved-changes close guard, and external modification conflict detection.
- [x] **Workspace & Navigation**: Collapsible resizable sidebar with virtualized File Tree (inline CRUD, drag-and-drop move, OS Recycle Bin delete), live Document Outline with scroll-spy, Focus Mode, and Typewriter Mode.
- [x] **Rich Technical Writing & Themes**: Clipboard image paste saved to local relative assets + async `taut-img` protocol, lazy-loaded KaTeX math, Mermaid 13 (`securityLevel: "strict"`), CodeMirror 6 code blocks with language picker & copy button, 3 built-in themes (`Taut Light`, `Taut Dark`, `Newsprint`), and custom external CSS themes.
- [x] **Search & Multi-Format Export**: In-file Find & Replace (case sensitivity & regex), Rust multi-threaded workspace full-text search (`ignore` + `regex`), standalone HTML export (Base64 image inlining), dedicated `@media print` PDF export, and Pandoc CLI `.docx` / `.epub` export.
- [x] **Internationalization & Preferences**: First-class Simplified Chinese (`zh-CN`) and English (`en`) UI with typography sliders, auto-save settings, image save strategies, Pandoc detection, and shortcut reference.
- [x] **CI & Release Automation**: 3-OS GitHub Actions CI + tag-triggered cross-platform release workflow (`.msi`, `.exe`, Universal `.dmg`, `.AppImage`, `.deb`).

## v0.2 — Polish & Native Enhancements

- [ ] **Silent Native PDF Export**: Direct OS-native PDF generation (`PrintToPdfAsync` on WebView2, `WKWebView.createPDF` on macOS, `WebKitPrintOperation` on Linux) or optional lightweight Typst pipeline.
- [ ] **Signed Auto-Updater**: Integrate `tauri-plugin-updater` with GitHub Releases `latest.json`.
- [ ] **Expanded Localization**: Community translations for Japanese (`ja`), Korean (`ko`), German (`de`), French (`fr`), and Spanish (`es`).
- [ ] **Customizable Shortcuts & Presets**: Editable keybindings in Preferences with Typora / VS Code presets.
- [ ] **Table & Image UX Improvements**: Visual table toolbar (insert/delete rows & columns, alignment) and drag-and-drop image resizing hints.

## v0.3+ — Extensibility (Opt-In)

- [ ] **Lightweight Plugin System**: Safe lifecycle hooks and sidebar slots for community extensions (e.g., Git diff indicators, writing stats heatmaps, wiki-link backlinks).
- [ ] **Built-in Image Hosting**: Optional direct upload to S3, Cloudflare R2, or GitHub repositories without external tools.
- [ ] **Optional BYOK AI Writing Assistant**: Bring-your-own-key integration (OpenAI / Claude / local Ollama) strictly as an opt-in module, keeping the core editor lean and offline-first.

---

<a id="good-first-issues"></a>

## Good First Issues (Welcome Contributors!)

Looking for a well-scoped way to contribute to `v0.1.0-alpha` and `v0.2`? These areas are great starting points:

1. **Community Themes (`good first issue`)**: Author a clean CSS theme following [guides/THEMES.md](guides/THEMES.md) (e.g. GitHub Dark, Solarized, Dracula, Nord, or Zen Ink).
2. **Additional Languages (`good first issue`)**: Add a new strongly typed locale file under `src/i18n/locales/` (TypeScript enforces 100% key parity automatically).
3. **Markdown Round-Trip Golden Tests (`good first issue`)**: Add edge-case `.md` fixtures (nested lists, complex tables, escaped math, mixed HTML) under `tests/` to harden minimal-diff serialization.
4. **Shortcut Presets (`good first issue`)**: Help extract shortcut definitions into a configurable keymap table so users can customize bindings in Preferences.
5. **Print & Cross-Platform WebView Polish (`good first issue`)**: Test and refine `@media print` pagination, scrollbar appearance, and IME behavior on macOS WKWebView and Linux WebKitGTK.

See [CONTRIBUTING.md](CONTRIBUTING.md) to get started.
