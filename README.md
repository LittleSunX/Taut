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

### Lightweight & Native Performance

- **Zero Bundled Chromium**: Runs on your OS system WebView and a compiled Rust backend, targeting `< 15 MB` installers and `< 500 ms` cold start.
- **Strict Lazy-Loading & Bundle Budget**: Heavy renderers (**CodeMirror 6**, **KaTeX**, **Mermaid 13**) load strictly on demand and are guarded in CI by an automated cold-start bundle budget check.
- **Large-Document Ready**: Files with `≥ 10,000` lines or `≥ 512 KB` automatically open smoothly in **CodeMirror 6** Source Mode without freezing the WYSIWYG DOM; File Tree and Outline panels use fixed-row virtualization.

### Distraction-Free Writing & Multi-Document Workflow

- **Lightweight Multi-Tabs + Native Multi-Window**: Edit multiple documents in one window (`Ctrl+W` / `⌘+W` closes the active tab with unsaved protection, `Ctrl+Shift+T` reopens closed tabs, `Ctrl+Tab`, drag-to-reorder) with a minimalist tab bar that stays hidden when only one document is open — plus OS-native multi-window editing (`Ctrl+Shift+N`) and classic **File · Edit · Paragraph · Format · View · Help** menus (frameless menu bar on Windows/Linux, localized native menus on macOS).
- **Fast Navigation & Session Restore**: Trusted **Open Recent** history, automatic startup session restore, fuzzy **Quick Open** (`Ctrl+E` / `⌘+E`), **Focus Mode**, **Typewriter Mode**, and a collapsible resizable sidebar (**Files · Outline · Search**).
- **Core Editing Ergonomics**: Inline **Link Popover** (open, edit, unlink, `#heading` anchor jump), floating visual **Table Toolbar** with `Tab` cell navigation & last-cell auto-add-row, `Alt+↑/↓` block/list-item/line moving, **Smart Paste** (auto-links selected text on URL paste & cleans pasted HTML), editor right-click context menu, and instant WYSIWYG ↔ **CodeMirror 6** Source toggle (`Ctrl+/`) with scroll sync.

### Local-First Data Safety & Minimal-Diff Round-Trip

- **Atomic Disk Writes & Format Fidelity**: Edits standard `.md` files directly on disk with same-directory atomic writes (Windows lock backoff retry & read-only guard), UTF-8 BOM & `LF`/`CRLF` preservation, YAML Frontmatter fidelity, CJK IME-safe input rules, and golden double-roundtrip test coverage (currency `$` vs. math safety, code block `meta` preservation, complex tables, nested lists).
- **Multi-Tab Concurrency Hardening**: Per-tab serialized save queues, tab-bound WYSIWYG/Source change routing, synchronous pre-save / pre-switch debounce flushing with fail-safe fallback, departing-tab auto-save flush, out-of-order file open protection, in-place dirty-tab path rebinding on file/folder rename (including case-only renames on Windows/macOS), and full-window unsaved guards before closing or update restarts.
- **Deterministic External-Edit Detection**: Per-window isolated LRU directory watchers (up to 64 standalone directories with automatic `unwatch` on tab close and `mtimeMs` sync on tab switch / window focus), self-write suppression (`SelfWriteGuard`), per-tab isolated conflict banners, and automatic Auto-Save pause while an external conflict is unresolved.

### Technical Writing, Local Images & Curated Extensions

- **Local Image Governance**: Clipboard and drag-and-drop image paste saves straight into `./assets` or `./<filename>.assets` and renders via a secure async `taut-img` protocol (supporting Markdown images as well as raw HTML `<img>` and `<picture><source srcset>`). Click any image for the **Image Popover** (100% / 75% / 50% / 25% display width presets, Alt/src editing, reveal in file manager, Recycle Bin delete), and scan/clean **Unused Local Images** in Preferences (with shared sibling-folder protection and unchecked-by-default selection).
- **Curated Markdown Extensions**: **GitHub Callouts** (`> [!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]`), inline **Highlight** (`==text==`), interactive **GFM Footnotes** (`[^1]` click-to-jump & return), and live clickable **Table of Contents** (`[TOC]`, exported with static anchor links).
- **Math, Diagrams & Code**: Lazy-loaded **KaTeX** inline/block math (`$...$` / `$$...$$`, `trust: false`), lazy-loaded **Mermaid 13** live diagrams (`securityLevel: "strict"`, auto light/dark re-theme), and embedded **CodeMirror 6** fenced code blocks with language selector, copy, and quick delete.

### Full-Coverage Search, Rich Copy & Import/Export

- **In-File Find & Replace** (`Ctrl+F` / `Ctrl+H`): High-contrast active match highlighting across WYSIWYG prose, **embedded CodeMirror 6 code blocks**, and Source Mode; supports case sensitivity, **Whole Word (`|ab|`)**, full Emoji/UTF-16 offset accuracy, ECMAScript regex replacement (`$1`–`$99`, lookaround), single-step undoable Replace / Replace All, and synchronous focus restoration on `Esc` for instant `Ctrl+Z`.
- **Workspace Full-Text Search** (`Ctrl+Shift+F`): Multi-threaded Rust search (`ignore` + `regex`) aligned with File Tree visibility (`16 MB` per-file cap) with click-to-jump line navigation.
- **Copy as Rich Text & Multi-Format Export/Import**:
  - One-click **Copy as Rich Text** — waits for async Mermaid & KaTeX rendering, strips duplicate MathML, and generates clean inline-styled HTML ready for WeChat, Feishu, Yuque, Word, and email.
  - **Standalone HTML** export (inlining theme CSS, KaTeX styles, and local `<img>` / `<picture><source>` images as Base64) and **Print / PDF** (`Ctrl+P` with dedicated `@media print` layout).
  - **Pandoc CLI** export (`.docx` / `.epub`) and **reverse import** (`File → Import…` for `.docx`, `.html`, `.epub`, `.rst`, `.tex`, `.org`, `.rtf`, `.odt`).

### Themes, Signed Auto-Updates & Security by Design

- **Customizable Themes & Bilingual UI**: Ships with **Taut Light**, **Taut Dark**, and **Newsprint**, loads custom `.css` themes from your config directory, provides live **English** and **Simplified Chinese (`zh-CN`)** switching, typography controls, and dual React Error Boundaries.
- **Native-Style Signed Auto-Updates**: Ed25519-signed updates through a dedicated **Software Update** dialog (unified across `Help → Check for Updates…`, About modal, statusbar indicator, and Preferences) with silent startup check, release notes, download progress, skip-version, and unsaved-tab restart protection.
- **Least-Privilege Security Model**: No `plugin-fs` or `plugin-shell`; all disk I/O runs through Rust commands guarded by `AuthorizedPaths` (strictly decoupled from read-only `asset_roots`), poison-tolerant state locks, strict CSP, `DOMPurify` HTML sanitization, SVG sandbox CSP, Pandoc binary & format allowlists, Recycle Bin-scoped image cleanup, and `32 MB` document / `20 MB` image safety caps.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-light-en.png" alt="Taut Light Theme" /><br />
      <sub><strong>Taut Light</strong> — Multi-Tabs, Callouts, Mermaid, KaTeX &amp; Live Outline</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-dark-en.png" alt="Taut Dark Theme" /><br />
      <sub><strong>Taut Dark</strong> — Auto-Themed Dark Mermaid, Callouts &amp; Low-Glare Canvas</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-newsprint.png" alt="Newsprint Theme and Floating Table Toolbar" /><br />
      <sub><strong>Newsprint Theme</strong> — Floating Table Toolbar, Task Lists &amp; Rust Highlighting</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-source-en.png" alt="CodeMirror 6 Source Mode" /><br />
      <sub><strong>Source Mode (<code>Ctrl+/</code>)</strong> — Multi-Tabs &amp; Lazy-Loaded CodeMirror 6</sub>
    </td>
  </tr>
</table>

## Documentation

- [Architecture & Security Model](guides/ARCHITECTURE.md)
- [Custom Themes Guide](guides/THEMES.md)
- [Keyboard Shortcuts](guides/SHORTCUTS.md)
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

> **Note**: Open-source installers do not yet carry commercial OS code-signing certificates, so Windows SmartScreen or macOS Gatekeeper may show a first-launch prompt. Ed25519-signed in-app auto-updates (`Help → Check for Updates…`) are supported starting from `v0.1.0`.

## Development

### Prerequisites

- **Node.js 22+** and **pnpm**
- **Rust stable (1.77+)** toolchain (`rustup`, `rustc`, `cargo`, `rustfmt`, `clippy`)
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
pnpm test:coverage
pnpm build
pnpm check:bundle
pnpm test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

## Contributing

Contributions, themes, translations, and bug reports are very welcome! Feel free to browse [GitHub Issues](https://github.com/LittleSunX/Taut/issues) and read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Acknowledgements & Trademarks

- Taut's distraction-free, live-preview writing experience is inspired by minimalist Markdown editors such as **Typora**.
- **Disclaimer**: Taut is an independent open-source project and is **not** affiliated with, endorsed by, or sponsored by Typora or its developers. All product names, logos, and trademarks belong to their respective owners.
- Open-source dependency attributions are documented in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## License

Dual-licensed under either of:

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option.
