# Contributing to Taut

Thank you for your interest in contributing to **Taut**!

## Development Setup

1. Install prerequisites: Node.js, `pnpm`, Rust stable (`rustfmt`, `clippy`), and OS Tauri 2.0 build dependencies.
2. Clone the repository and install dependencies:

   ```bash
   pnpm install
   pnpm tauri dev
   ```

## Coding Standards

- **Frontend**: TypeScript strict mode, ESLint (`pnpm lint`), and Prettier (`pnpm format:check`).
- **Backend (Rust)**: `cargo fmt --all -- --check` and `cargo clippy --all-targets -- -D warnings`.
- **Security**: Never add raw filesystem (`plugin-fs`) or unrestricted shell (`plugin-shell`) capabilities to the frontend. All disk I/O must go through Rust commands with authorized path validation.
- **Markdown Round-trip**: Any changes to Milkdown parsers/serializers must include tests in `tests/roundtrip/`.

## Verification Before Opening a PR

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

## License

By contributing to Taut, you agree that your contributions will be dual-licensed under MIT and Apache-2.0.
