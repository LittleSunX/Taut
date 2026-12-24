# Taut

> **Taut** — A lightweight, local-first, Typora-style WYSIWYG Markdown editor built with **Tauri 2.0**, **Rust**, **React 19**, and **Milkdown (`@milkdown/kit`)**.

## Highlights

- **Ultra-lightweight**: Native system WebView + Rust backend, targeting `< 15MB` installers and `< 500ms` cold start.
- **Typora-style Minimalism**: Seamless single-document writing per window with OS-native multi-window support, collapsible sidebar, and instant source-mode switching.
- **Local-First & Minimal-Diff Round-Trip**: Plain `.md` files on disk, preserving line endings (`LF`/`CRLF`), BOM, and YAML Frontmatter without breaking your Git diff.
- **Security by Design**: Least-privilege Tauri 2.0 capabilities, authorized path scoping in Rust, sanitized HTML rendering, and an asynchronous `taut-img` custom protocol for local relative images.

## Tech Stack

- **Desktop & Core**: Tauri 2.0 (Rust)
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, Zustand
- **Editor Engine**: Milkdown (`@milkdown/kit` — ProseMirror + Remark)
- **Testing**: Vitest (frontend & Markdown round-trip golden tests) + `cargo test` (Rust core)

## Quick Start

### Prerequisites

- Node.js 22+ and `pnpm`
- Rust stable toolchain (`rustup`, `rustc`, `cargo`)
- Platform WebView build prerequisites (see [Tauri 2 Prerequisites](https://v2.tauri.app/start/prerequisites/))

### Development

```bash
pnpm install
pnpm tauri dev
```

### Checks & Tests

```bash
pnpm typecheck
pnpm lint
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
```

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

Dual-licensed under either of:

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option.
