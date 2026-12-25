# Third-Party Open-Source Notices

Taut is dual-licensed under the [MIT License](LICENSE-MIT) and the [Apache License, Version 2.0](LICENSE-APACHE).

Taut is built with open-source components from the JavaScript/TypeScript and Rust ecosystems. All runtime dependencies use permissive licenses (MIT, Apache-2.0, ISC, BSD, Unicode-3.0, Zlib) or unmodified file-level MPL-2.0 libraries.

## Frontend Runtime Dependencies

| Component                                  | License                                          | Project                             |
| :----------------------------------------- | :----------------------------------------------- | :---------------------------------- |
| React / React DOM                          | MIT                                              | https://react.dev/                  |
| Milkdown (`@milkdown/kit`) & ProseMirror   | MIT                                              | https://milkdown.dev/               |
| CodeMirror 6 & Lezer                       | MIT                                              | https://codemirror.net/             |
| KaTeX (including KaTeX fonts)              | MIT (fonts: SIL OFL 1.1)                         | https://katex.org/                  |
| Mermaid                                    | MIT                                              | https://mermaid.js.org/             |
| DOMPurify                                  | Apache-2.0 (dual-licensed MPL-2.0 OR Apache-2.0) | https://github.com/cure53/DOMPurify |
| Zustand                                    | MIT                                              | https://github.com/pmndrs/zustand   |
| Lucide React                               | ISC                                              | https://lucide.dev/                 |
| remark-frontmatter / remark-math           | MIT                                              | https://github.com/remarkjs         |
| `@tauri-apps/api` & official Tauri plugins | MIT OR Apache-2.0                                | https://v2.tauri.app/               |

## Rust Backend Dependencies

| Component                                                                                                           | License                              | Project                               |
| :------------------------------------------------------------------------------------------------------------------ | :----------------------------------- | :------------------------------------ |
| Tauri 2.0 & official plugins (`dialog`, `opener`, `process`, `store`, `updater`, `window-state`, `single-instance`) | MIT OR Apache-2.0                    | https://v2.tauri.app/                 |
| Tokio                                                                                                               | MIT                                  | https://tokio.rs/                     |
| Serde & `serde_json`                                                                                                | MIT OR Apache-2.0                    | https://serde.rs/                     |
| `notify-debouncer-mini` / `notify`                                                                                  | MIT OR Apache-2.0                    | https://github.com/notify-rs/notify   |
| `ignore` & `regex`                                                                                                  | Unlicense OR MIT / MIT OR Apache-2.0 | https://github.com/BurntSushi         |
| `tempfile`                                                                                                          | MIT OR Apache-2.0                    | https://github.com/Stebalien/tempfile |
| `trash`                                                                                                             | MIT                                  | https://github.com/Byron/trash-rs     |
| `base64`, `mime_guess`, `percent-encoding`                                                                          | MIT / MIT OR Apache-2.0              | https://crates.io/                    |

### MPL-2.0 Transitive Rust Crates

The following upstream transitive crates (pulled in unmodified via Tauri) are licensed under the **Mozilla Public License 2.0 (MPL-2.0)**:

- `cssparser`, `cssparser-macros`, `dtoa-short`, `selectors` (Servo project — https://github.com/servo/rust-cssparser / https://github.com/servo/stylo)
- `option-ext` (https://github.com/soc/option-ext)

Taut does not modify the source code of any MPL-2.0 crate. Their unmodified source code is publicly available at the respective upstream repositories and exact resolved versions are locked in `src-tauri/Cargo.lock`.

## Optional External Tools

- **Pandoc** (GPL-2.0-or-later) is **not** bundled with or linked into Taut. When a user independently installs Pandoc on their system and triggers `.docx` / `.epub` export, Taut invokes the user-installed `pandoc` executable as a separate external CLI process.
