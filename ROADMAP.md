<p align="center">
  <strong>English</strong> | <a href="ROADMAP.zh-CN.md">简体中文</a>
</p>

# Taut Roadmap

Taut aims to deliver a fast, open-source, local-first, seamless WYSIWYG Markdown writing experience without Electron bloat.

## v0.1.2 (Released)

Data-safety hardening, standalone update UX, embedded code-block search, and end-to-end reliability:

- [x] **Multi-Tab Data-Safety Hardening**: Tab-scoped serialized save queues (`pendingSavesByTab`), tab-bound WYSIWYG/Source change routing and pre-check debounce flushing (`wysiwyg-sync`), per-tab external modification conflict isolation with additive multi-directory Rust file watching, departing-tab auto-save flush, out-of-order file open protection, in-place dirty-tab path rebinding on rename/move, and full-window dirty-tab guard before update restart.
- [x] **Standalone Software Update Dialog**: Replaced in-settings update cards with a focused native-style `UpdateModal` unified across Help menu, About modal, statusbar indicator, and Preferences.
- [x] **Code-Block Search & Editor Ergonomics**: Full in-document Find & Replace highlighting inside embedded CodeMirror 6 code blocks, SVG icon click reliability in Image/Link popovers, synchronous focus restoration on Find bar close for immediate `Ctrl+Z`, and instant math-block focus/deletion ergonomics.
- [x] **Architecture & Automated Quality Gates**: Modularized stores, hooks, menus, and Rust commands with dual React Error Boundaries, structured Rust `TautError` & mutex poison recovery, cold-start bundle budget checks, 127 Vitest unit/data-safety tests, and Playwright Chromium E2E CI.

## v0.1.1 (Released)

Reliability-first editing, multi-tab workspace ergonomics, curated Markdown extensions, and richer import/export:

- [x] **File Efficiency & Session Restore**: Trusted Rust recent files/workspaces history (`Open Recent`), optional startup session restore, `Ctrl+E` / `⌘+E` fuzzy Quick Open palette, and minimalist statusbar.
- [x] **Markdown Round-Trip Hardening**: 27 golden double-roundtrip regression tests covering complex GFM tables, nested lists, YAML Frontmatter, code block `meta` strings, currency `$` vs. LaTeX math boundaries, raw HTML sanitization, and UTF-8 BOM / `CRLF` fidelity.
- [x] **Dual-Mode Search Highlighting**: High-contrast active match + soft all-match highlighting across both WYSIWYG and CodeMirror 6 Source Mode, Whole Word (`|ab|`) matching, and single-step undoable in-place Replace / Replace All.
- [x] **Core Editing Ergonomics & Undo Safety**: Inline **Link Popover** (open/edit/unlink + `#heading` anchor jump), table `Tab` cell navigation with last-cell auto-add-row, `Alt+↑/↓` block/list-item/line moving, and Smart Paste (auto-link selected text on URL paste + clean pasted HTML).
- [x] **Lightweight Multi-Tabs & Image Asset Governance**: Single-window multi-tabs (auto-hidden when 1 document is open, `Ctrl+W` / `Ctrl+Shift+T` / `Ctrl+Tab`, drag-to-reorder, multi-tab unsaved close guard), **Image Popover** (100/75/50/25% width presets, Alt/src edit, reveal in file manager, safe Trash delete), and workspace/document **Unused Local Images** scanner & Recycle Bin cleaner.
- [x] **Curated Markdown Extensions**: GitHub Callouts (`> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`), inline highlight (`==highlight==`), interactive GFM Footnotes (`[^1]` jump & return), and live clickable `[TOC]` (with static TOC + anchor IDs in print PDF & standalone HTML export).
- [x] **Copy as Rich Text & Pandoc Reverse Import**: One-click inline-styled **Copy as Rich Text** compatible with WeChat, Feishu, Yuque, Word, and email; **File → Import…** via Pandoc (`.docx`, `.html`, `.epub`, `.rst`, `.tex`, `.org`, `.rtf`, `.odt`).
- [x] **External & Raw HTML Image Rendering Fixes**: Enabled passive `https:` / `http:` image loading in CSP, routed local relative `<img src>` and `<picture><source srcset>` inside raw HTML through `taut-img`, and fixed ProseMirror `white-space` / separator spacing for clean horizontal badges and centered HTML layouts.

## v0.1.0 (Released)

All planned core foundation, live-preview editing interactions, large-document performance optimizations, and security hardening are complete:

- [x] **Cross-platform Desktop Shell**: Tauri 2.0 + Rust backend, OS-native multi-window editing, frameless custom titlebar + classic **File / Edit / Paragraph / Format / View** menu bar (Windows/Linux) and localized native overlay menu (macOS), single-instance OS `.md` file association with smart target-window routing.
- [x] **Seamless WYSIWYG & Source Editing**: Modular Milkdown (`@milkdown/kit`) with IME-safe input rules, YAML Frontmatter, GFM tables/task lists, floating visual **Table Toolbar** (rows/columns/full-column alignment), editor right-click context menu, inline insert dialogs, DOMPurify-sanitized raw HTML, and instant toggle (`Ctrl+/`) to lazy-loaded CodeMirror 6 source mode with scroll sync.
- [x] **Local-First Atomic File Engine & Multi-Window Watchers**: Same-directory atomic saves with Windows file-lock retry & read-only guard, UTF-8 BOM & `LF`/`CRLF` preservation, per-window isolated file watchers with automatic cleanup on close, debounced auto-save that pauses during unresolved external conflict banners, and unsaved-changes close confirmation.
- [x] **Workspace & Navigation**: Collapsible resizable sidebar with virtualized File Tree (inline CRUD, drag-and-drop move, OS Recycle Bin delete), virtualized live Document Outline with scroll-spy, Focus Mode, and Typewriter Mode.
- [x] **Rich Technical Writing & Themes**: Clipboard/drag-and-drop image paste saved to local relative assets + async `taut-img` protocol, lazy-loaded KaTeX math, Mermaid 13 (`securityLevel: "strict"`, auto light/dark re-render), CodeMirror 6 code blocks with language picker & copy button, 3 built-in themes (`Taut Light`, `Taut Dark`, `Newsprint`), and custom external CSS themes.
- [x] **Large-Document Performance & Security Hardening**: Automatic Source Mode opening for `≥ 10,000`-line / `≥ 512 KB` files, zero-allocation word/line counters, decoupled read-only `asset_roots`, Pandoc executable allowlist, `32 MB` document / `20 MB` image safety caps, and standalone HTML `<style>` escape hardening.
- [x] **Search & Multi-Format Export**: In-file Find & Replace (case sensitivity & regex), Rust multi-threaded workspace full-text search (`ignore` + `regex`), standalone HTML export (Base64 image inlining), dedicated `@media print` PDF export, and Pandoc CLI `.docx` / `.epub` export.
- [x] **Internationalization & Preferences**: First-class Simplified Chinese (`zh-CN`) and English (`en`) UI with typography sliders, auto-save settings, image save strategies, Pandoc detection, and grouped shortcut reference.
- [x] **CI & Release Automation**: 3-OS GitHub Actions CI + tag-triggered cross-platform release workflow (`.msi`, `.exe`, Universal `.dmg`, `.AppImage`, `.deb`).
- [x] **Signed Auto-Updater**: Integrated `tauri-plugin-updater` + `tauri-plugin-process` with Ed25519 signature verification, atomic multi-platform `latest.json` generation on GitHub Releases, silent startup check with subtle statusbar notification, and unsaved-changes restart guard.

## v0.2 — Polish & Native Enhancements

- [ ] **Silent Native PDF Export**: Direct OS-native PDF generation (`PrintToPdfAsync` on WebView2, `WKWebView.createPDF` on macOS, `WebKitPrintOperation` on Linux) or optional lightweight Typst pipeline.
- [ ] **Expanded Localization**: Community translations for Japanese (`ja`), Korean (`ko`), German (`de`), French (`fr`), and Spanish (`es`).
- [ ] **Customizable Shortcuts & Presets**: Editable keybindings in Preferences with classic Markdown / VS Code presets.
- [ ] **Image Drag-to-Resize & Caption Helpers**: Visual drag handles for sizing local images and quick figure caption helpers.

## v0.3+ — Extensibility (Opt-In)

- [ ] **Lightweight Plugin System**: Safe lifecycle hooks and sidebar slots for community extensions (e.g., Git diff indicators, writing stats heatmaps, wiki-link backlinks).
- [ ] **Built-in Image Hosting**: Optional direct upload to S3, Cloudflare R2, or GitHub repositories without external tools.
- [ ] **Optional BYOK AI Writing Assistant**: Bring-your-own-key integration (OpenAI / Claude / local Ollama) strictly as an opt-in module, keeping the core editor lean and offline-first.

---

<a id="good-first-issues"></a>

## Good First Issues (Welcome Contributors!)

Looking for a well-scoped way to contribute to `v0.1.0` and `v0.2`? These areas are great starting points:

1. **Community Themes (`good first issue`)**: Author a clean CSS theme following [guides/THEMES.md](guides/THEMES.md) (e.g. GitHub Dark, Solarized, Dracula, Nord, or Zen Ink).
2. **Additional Languages (`good first issue`)**: Add a new strongly typed locale file under `src/i18n/locales/` (TypeScript enforces 100% key parity automatically).
3. **Markdown Round-Trip Golden Tests (`good first issue`)**: Add edge-case `.md` fixtures (nested lists, complex tables, escaped math, mixed HTML) under `tests/` to harden minimal-diff serialization.
4. **Shortcut Presets (`good first issue`)**: Help extract shortcut definitions into a configurable keymap table so users can customize bindings in Preferences.
5. **Print & Cross-Platform WebView Polish (`good first issue`)**: Test and refine `@media print` pagination, scrollbar appearance, and IME behavior on macOS WKWebView and Linux WebKitGTK.

See [CONTRIBUTING.md](CONTRIBUTING.md) to get started.
