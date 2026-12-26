<p align="center">
  <strong>English</strong> | <a href="CONTRIBUTING.zh-CN.md">简体中文</a>
</p>

# Contributing to Taut

Thank you for your interest in contributing to **Taut**!

Before getting started, you may find these guides helpful:

- [Architecture & Security Model](guides/ARCHITECTURE.md)
- [Custom Themes Guide](guides/THEMES.md)
- [Keyboard Shortcuts](guides/SHORTCUTS.md)

## Development Setup

1. Install prerequisites: Node.js 22+, `pnpm`, Rust stable (`rustfmt`, `clippy`), and OS Tauri 2.0 build dependencies.
2. Clone the repository and install dependencies:

   ```bash
   pnpm install
   pnpm tauri dev
   ```

## Good First Contributions

- **Themes**: Add a custom CSS theme following [guides/THEMES.md](guides/THEMES.md).
- **Translations**: Add a new locale module under `src/i18n/locales/` (TypeScript verifies complete key coverage against `en.ts`).
- **Round-Trip Tests**: Add Markdown edge cases in `tests/` to guarantee minimal-diff serialization.

## Coding Standards

- **Frontend**: TypeScript strict mode, ESLint (`pnpm lint`), and Prettier (`pnpm format:check`).
- **Backend (Rust)**: `cargo fmt --all -- --check` and `cargo clippy --all-targets -- -D warnings`.
- **Security**: Never add raw filesystem (`plugin-fs`) or unrestricted shell (`plugin-shell`) capabilities to the frontend. All disk I/O must go through Rust commands with `AuthorizedPaths` validation.
- **Markdown Round-Trip**: Any changes to Milkdown parsers/serializers must include tests under `tests/`.
- **Commits**: Follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat(...)`, `fix(...)`, `docs(...)`, `refactor(...)`, `test(...)`, `chore(...)`).

## Verification Before Opening a PR

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test:coverage
pnpm build
pnpm check:bundle
pnpm test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

## License

By contributing to Taut, you agree that your contributions will be dual-licensed under MIT and Apache-2.0.
