<p align="center">
  <strong>English</strong> | <a href="README.zh-CN.md">简体中文</a>
</p>

# Taut

[![CI](https://github.com/LittleSunX/Taut/actions/workflows/ci.yml/badge.svg)](https://github.com/LittleSunX/Taut/actions/workflows/ci.yml)
[![License: MIT OR Apache-2.0](https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-blue.svg)](LICENSE-MIT)
[![Tauri 2.0](https://img.shields.io/badge/Tauri-2.0-24C8DB.svg)](https://v2.tauri.app/)

> **Taut** — A lightweight, local-first, Typora-style WYSIWYG Markdown desktop editor built with **Tauri 2.0 (Rust)**, **React 19**, **Milkdown (`@milkdown/kit`)**, and **CodeMirror 6**.

## Why Taut?

- **Lightweight & Native**: Uses the OS system WebView and a compiled Rust core — no bundled Chromium runtime, targeting `< 15 MB` installers and `< 500 ms` cold start.
- **Authentic Typora-Style Focus**: Single document per window with OS-native multi-window support, distraction-free writing (**Focus Mode** & **Typewriter Mode**), collapsible resizable sidebar (**Files / Outline / Search**), and instant WYSIWYG ↔ Source Mode (`Ctrl+/`) switching with scroll sync.
- **Local-First & Minimal-Diff Round-Trip**: Works directly on plain `.md` files with same-directory atomic writes, UTF-8 BOM & `LF`/`CRLF` preservation, YAML Frontmatter support, and IME-safe input rules.
- **Built for Technical Writing**:
  - Clipboard image paste directly saved into relative `./assets` or `./<filename>.assets` folders and rendered via a secure async `taut-img` protocol.
  - Lazy-loaded **KaTeX** inline/block math (`$...$` / `$$...$$`).
  - Lazy-loaded **Mermaid 13** live diagram rendering (`securityLevel: "strict"`).
  - Embedded **CodeMirror 6** code blocks with on-demand language syntax highlighting and one-click copy.
- **Fast Search & Multi-Format Export**:
  - In-file Find & Replace (`Ctrl+F` / `Ctrl+H`) with case sensitivity & regex.
  - Multi-threaded Rust workspace full-text search (`Ctrl+Shift+F`, powered by `ignore` + `regex`).
  - Export to **Standalone HTML** (with theme CSS & Base64 local image inlining), **Print / PDF** (`Ctrl+P` with dedicated `@media print` layout), and **Word (`.docx`) / EPUB** via local Pandoc CLI.
- **Customizable Themes & Bilingual UI**: Ships with **Taut Light**, **Taut Dark**, and **Newsprint**, supports loading custom CSS themes from your config folder, and includes built-in **English** and **Simplified Chinese (`zh-CN`)** interfaces.
- **Security by Design**: No `plugin-fs` or `plugin-shell`; all disk operations pass through Rust commands guarded by `AuthorizedPaths`, strict CSP, and `DOMPurify` HTML sanitization.

## Documentation

- [Architecture & Security Model](guides/ARCHITECTURE.md)
- [Custom Themes Guide](guides/THEMES.md)
- [Keyboard Shortcuts](guides/SHORTCUTS.md)
- [Roadmap & Good First Issues](ROADMAP.md)
- [Contributing Guide](CONTRIBUTING.md)

## Download

Pre-built cross-platform installers are published on [GitHub Releases](https://github.com/LittleSunX/Taut/releases) when version tags (`v*`) are pushed:

- **Windows**: `.msi` / `-setup.exe` (NSIS)
- **macOS**: `.dmg` (Apple Silicon & Intel Universal)
- **Linux**: `.AppImage` / `.deb`

## Development

### Prerequisites

- **Node.js 22+** and **pnpm**
- **Rust stable** toolchain (`rustup`, `rustc`, `cargo`, `rustfmt`, `clippy`)
- OS build prerequisites for Tauri 2 (see [Tauri 2 Prerequisites](https://v2.tauri.app/start/prerequisites/))
- _(Optional)_ [Pandoc](https://pandoc.org/) for `.docx` and `.epub` export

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

Contributions, themes, translations, and bug reports are very welcome! Check [ROADMAP.md](ROADMAP.md#good-first-issues-welcome-contributors) for starter ideas and read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

Dual-licensed under either of:

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option.
