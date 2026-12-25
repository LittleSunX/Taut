<p align="center">
  <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Taut Logo" width="88" height="88" />
</p>

<h1 align="center">Taut</h1>

<p align="center">
  <strong>A lightweight, local-first WYSIWYG Markdown desktop editor.</strong><br />
  Built with <strong>Tauri 2.0 (Rust)</strong> · <strong>React 19</strong> · <strong>Milkdown (<code>@milkdown/kit</code>)</strong> · <strong>CodeMirror 6</strong>
</p>

<p align="center">
  <a href="https://github.com/LittleSunX/Taut/actions/workflows/ci.yml"><img src="https://github.com/LittleSunX/Taut/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/LittleSunX/Taut/releases"><img src="https://img.shields.io/github/v/release/LittleSunX/Taut?label=release&color=24C8DB" alt="Release" /></a>
  <a href="LICENSE-MIT"><img src="https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-blue.svg" alt="License: MIT OR Apache-2.0" /></a>
  <a href="https://v2.tauri.app/"><img src="https://img.shields.io/badge/Tauri-2.0-24C8DB.svg" alt="Tauri 2.0" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg" alt="Platforms" />
</p>

<p align="center">
  <a href="#why-taut">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#download">Download</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/taut-dark-en.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/taut-light-en.png" />
    <img alt="Taut WYSIWYG Markdown Editor" src="assets/screenshots/taut-light-en.png" width="900" />
  </picture>
</p>

---

## Why Taut?

- **Lightweight & Native**: Runs on your OS system WebView and a compiled Rust backend — zero bundled Chromium runtime, targeting `< 15 MB` installers and `< 500 ms` cold start.
- **Distraction-Free Writing & Multi-Document Workflow**:
  - **Lightweight Multi-Tabs + Native Multi-Window**: Open multiple documents inside one window (`Ctrl+W`, `Ctrl+Shift+T`, `Ctrl+Tab`, drag-to-reorder) with a minimalist tab bar that stays hidden when only one document is open — plus OS-native multi-window editing (`Ctrl+Shift+N`) and classic **File · Edit · Paragraph · Format · View · Help** menus (frameless menu bar on Windows/Linux, localized native menus on macOS).
  - **Fast File Navigation & Session Restore**: Trusted **Open Recent** history, automatic startup session restore, and fuzzy **Quick Open** (`Ctrl+E`).
  - **Core Editing Ergonomics**: Inline **Link Popover** (open, edit, unlink, `#heading` anchor jump), floating visual **Table Toolbar** with `Tab` cell navigation & last-cell auto-add-row, `Alt+↑/↓` block/list-item/line moving, **Smart Paste** (auto-links selected text on URL paste & cleans pasted HTML), editor right-click context menu, **Focus Mode**, **Typewriter Mode**, and collapsible resizable sidebar (**Files · Outline · Search**).
  - **Instant Source Toggle**: Switch between WYSIWYG and lazy-loaded **CodeMirror 6** Source Mode (`Ctrl+/`) with scroll sync; automatically opens massive `10,000+`-line / `≥ 512 KB` files smoothly in Source Mode.
- **Local-First & Minimal-Diff Round-Trip**:
  - Edits standard `.md` files directly on disk with same-directory atomic writes (including Windows lock backoff retry & read-only protection), UTF-8 BOM & `LF`/`CRLF` preservation, YAML Frontmatter support, CJK IME-safe input rules, and golden double-roundtrip test coverage (currency `$` vs. math safety, code block `meta` preservation, complex tables, nested lists).
  - Per-window isolated file watchers detect external edits immediately and automatically pause Auto-Save while an unresolved conflict banner is shown.
- **Built for Technical Writing & Curated Extensions**:
  - **Local Image Management**: Clipboard/drag-and-drop image paste saved straight into `./assets` or `./<filename>.assets` and rendered via a secure async `taut-img` protocol without polluting Markdown paths. Click any image for the **Image Popover** (100% / 75% / 50% / 25% display width presets, Alt/src editing, reveal in file manager, safe Recycle Bin delete) and scan/clean **Unused Local Images** in Preferences.
  - **Curated Markdown Extensions**: **GitHub Callouts** (`> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`), inline **Highlight** (`==text==`), interactive **GFM Footnotes** (`[^1]` click-to-jump & return), and live clickable **Table of Contents** (`[TOC]`, exported with static anchor links).
  - **Math, Diagrams & Code**: Lazy-loaded **KaTeX** inline/block math (`$...$` / `$$...$$`, `trust: false`), lazy-loaded **Mermaid 13** live diagrams (`securityLevel: "strict"`, auto light/dark re-theme), and embedded **CodeMirror 6** fenced code blocks with language selector, copy, and quick delete.
- **High-Contrast Search, Rich Copy & Multi-Format Import/Export**:
  - In-file Find & Replace (`Ctrl+F` / `Ctrl+H`) with high-contrast active match highlighting across both WYSIWYG and Source Mode, case sensitivity, **Whole Word (`|ab|`)**, regex, and single-step undoable Replace / Replace All.
  - Multi-threaded Rust workspace full-text search (`Ctrl+Shift+F`, powered by `ignore` + `regex`).
  - One-click **Copy as Rich Text** (clean inline-styled HTML ready for WeChat, Feishu, Yuque, Word, and email), **Standalone HTML** export (theme CSS + Base64 local image inlining), **Print / PDF** (`Ctrl+P` with dedicated `@media print` layout), plus **Pandoc CLI** export (`.docx` / `.epub`) and **reverse import** (`File → Import…` for `.docx`, `.html`, `.epub`, `.rst`, `.tex`, `.org`, `.rtf`, `.odt`).
- **Customizable Themes, Bilingual UI & Signed Auto-Updates**: Ships with **Taut Light**, **Taut Dark**, and **Newsprint**, loads custom `.css` themes from your config directory, provides native **English** and **Simplified Chinese (`zh-CN`)** interfaces, and supports Ed25519-signed in-app auto-updates (`Help → Check for Updates…`, with silent startup check and skip-version support).
- **Security by Design**: No `plugin-fs` or `plugin-shell`; all disk I/O passes through Rust commands guarded by `AuthorizedPaths` (decoupled from read-only `asset_roots`), strict CSP, `DOMPurify` HTML sanitization, SVG sandbox CSP, Pandoc binary & format allowlists, Recycle Bin-scoped image cleanup, and `32 MB` document / `20 MB` image safety caps.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-light-en.png" alt="Taut Light Theme" /><br />
      <sub><strong>Taut Light</strong> — WYSIWYG, Mermaid, KaTeX &amp; Live Outline</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-dark-en.png" alt="Taut Dark Theme" /><br />
      <sub><strong>Taut Dark</strong> — Auto-Themed Dark Mermaid &amp; Low-Glare Canvas</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-newsprint.png" alt="Newsprint Theme and Floating Table Toolbar" /><br />
      <sub><strong>Newsprint Theme</strong> — Floating Table Toolbar, Task Lists &amp; Rust Highlighting</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-source-en.png" alt="CodeMirror 6 Source Mode" /><br />
      <sub><strong>Source Mode (<code>Ctrl+/</code>)</strong> — Lazy-Loaded CodeMirror 6</sub>
    </td>
  </tr>
</table>

## Documentation

- [Architecture & Security Model](guides/ARCHITECTURE.md)
- [Custom Themes Guide](guides/THEMES.md)
- [Keyboard Shortcuts](guides/SHORTCUTS.md)
- [Roadmap & Good First Issues](ROADMAP.md)
- [Contributing Guide](CONTRIBUTING.md)

## Download

![Platform](https://img.shields.io/badge/platform-macOS%20Universal%20%7C%20Windows%20x64%20%7C%20Linux%20x64-9e9e9e?style=for-the-badge)

<table>
  <tr>
    <td align="center" width="180">
      <a href="https://github.com/LittleSunX/Taut/releases/latest">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="assets/icons/macos-dark.svg" />
          <source media="(prefers-color-scheme: light)" srcset="assets/icons/macos-light.svg" />
          <img src="assets/icons/macos-light.svg" alt="macOS" width="48" height="48" />
        </picture>
      </a>
    </td>
    <td align="center" width="180">
      <a href="https://github.com/LittleSunX/Taut/releases/latest">
        <img src="assets/icons/windows.svg" alt="Windows" width="48" height="48" />
      </a>
    </td>
    <td align="center" width="180">
      <a href="https://github.com/LittleSunX/Taut/releases/latest">
        <img src="assets/icons/linux.svg" alt="Linux" width="48" height="48" />
      </a>
    </td>
  </tr>
  <tr>
    <td align="center">
      <a href="https://github.com/LittleSunX/Taut/releases/latest">
        <img src="https://img.shields.io/badge/macOS-Download-007ec6?style=flat&labelColor=555555" alt="Download for macOS" />
      </a><br />
      <sub><code>.dmg</code> · Universal</sub>
    </td>
    <td align="center">
      <a href="https://github.com/LittleSunX/Taut/releases/latest">
        <img src="https://img.shields.io/badge/Windows-Download-007ec6?style=flat&labelColor=555555" alt="Download for Windows" />
      </a><br />
      <sub><code>-setup.exe</code> · <code>.msi</code></sub>
    </td>
    <td align="center">
      <a href="https://github.com/LittleSunX/Taut/releases/latest">
        <img src="https://img.shields.io/badge/Linux-Download-007ec6?style=flat&labelColor=555555" alt="Download for Linux" />
      </a><br />
      <sub><code>.AppImage</code> · <code>.deb</code></sub>
    </td>
  </tr>
</table>

Browse all versions and release notes on [GitHub Releases](https://github.com/LittleSunX/Taut/releases).

> **Note**: Early open-source releases are currently unsigned, so Windows SmartScreen or macOS Gatekeeper may show a first-launch prompt. Signed in-app auto-updates (`Help → Check for Updates…`) are supported starting from `v0.1.0`.

## Development

### Prerequisites

- **Node.js 22+** and **pnpm**
- **Rust stable** toolchain (`rustup`, `rustc`, `cargo`, `rustfmt`, `clippy`)
- OS build prerequisites for Tauri 2 (see [Tauri 2 Prerequisites](https://v2.tauri.app/start/prerequisites/))
- _(Optional)_ [Pandoc](https://pandoc.org/) for `.docx` / `.epub` export and document import (`.docx`, `.html`, `.epub`, `.rst`, `.tex`, `.org`, `.rtf`, `.odt`)

### Run Locally

```bash
pnpm install
pnpm tauri dev
```

### Build Installer Locally

```bash
pnpm tauri build
```

### Verification & Tests

```bash
pnpm format:check
pnpm typecheck
pnpm lint
pnpm test
pnpm build
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

## Contributing

Contributions, themes, translations, and bug reports are very welcome! Check [ROADMAP.md](ROADMAP.md#good-first-issues) for starter ideas and read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Acknowledgements & Trademarks

- Taut's distraction-free, live-preview writing experience is inspired by minimalist Markdown editors such as **Typora**.
- **Disclaimer**: Taut is an independent open-source project and is **not** affiliated with, endorsed by, or sponsored by Typora or its developers. All product names, logos, and trademarks belong to their respective owners.
- Open-source dependency attributions are documented in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## License

Dual-licensed under either of:

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option.
