<p align="center">
  <strong>English</strong> | <a href="ARCHITECTURE.zh-CN.md">简体中文</a>
</p>

# Taut Architecture

This document describes Taut's system architecture, security model, Markdown round-trip guarantees, and performance strategy.

## High-Level Overview

Taut uses a **Tauri 2.0** multi-window shell with a **React 19 + TypeScript** frontend and a **Rust** backend responsible for all disk I/O, filesystem watching, workspace search, custom image protocol serving, and external tool integration.

```mermaid
flowchart TB
  subgraph Frontend["Frontend (WebView — React 19 + TypeScript)"]
    UI["Typora-style UI\nTitlebar · Sidebar (Files / Outline / Search) · Statusbar · Preferences"]
    Stores["Zustand Stores\neditorStore · workspaceStore · settingsStore"]
    WYSIWYG["WYSIWYG Engine\nMilkdown (@milkdown/kit) + ProseMirror + Remark"]
    Source["Source Mode\nCodeMirror 6 (lazy-loaded)"]
    Renderers["On-Demand Renderers\nKaTeX · Mermaid 13 (strict) · CM6 Language Grammars"]
    UI --> Stores
    Stores --> WYSIWYG
    Stores --> Source
    WYSIWYG --> Renderers
  end

  subgraph IPC["Tauri 2.0 IPC & Custom Protocol"]
    Cmds["Typed invoke() Commands"]
    Events["Window Events\nmenu:action · fs:tree-changed · fs:active-file-modified · app:open-file-from-os"]
    Proto["Async Protocol: taut-img:// / http://taut-img.localhost"]
  end

  subgraph Backend["Rust Backend (src-tauri)"]
    Auth["AppState\nAuthorizedPaths · asset_roots · SelfWriteGuard · PendingOpenFiles"]
    FS["fs_ops & workspace_ops\nAtomic Write · BOM/CRLF Preservation · Trash Delete"]
    Watch["WatcherManager\nnotify-debouncer-mini (200ms)"]
    Search["search_ops\nignore + regex Parallel Scan"]
    Media["image_ops & protocol\nRelative Asset Saving · Safe MIME/SVG Serving"]
    Export["export_ops & theme_ops\nStandalone HTML · Pandoc CLI · User CSS Themes"]
    Win["window & menu\nAsync Multi-Window · Native macOS Menu"]
    Auth --> FS
    Auth --> Watch
    Auth --> Search
    Auth --> Media
    Auth --> Export
  end

  Frontend <--> Cmds
  Backend --> Events --> Frontend
  WYSIWYG -. local images .-> Proto --> Media
  Cmds --> Backend
```

## Core Design Principles

### 1. Typora-Style Single-Document Multi-Window Model

- Each window edits a single Markdown document (no tab bar clutter).
- Opening additional documents in parallel uses OS-native windows (`open_new_window`), registered with `tauri-plugin-single-instance` so OS double-click file opens route into existing or fresh windows cleanly.
- **Windows WebView2 Deadlock Prevention**: All commands that instantiate a `WebviewWindow` (`open_new_window`) are `async fn` (and menu callbacks spawn via `tauri::async_runtime::spawn`) so the Win32 UI thread is never blocked during WebView2 initialization. `tauri-plugin-window-state` is filtered to track only the `"main"` window.

### 2. Least-Privilege Security Architecture

Opening untrusted Markdown files from the internet must never lead to arbitrary filesystem access or command execution:

- **No raw filesystem or shell plugins**: `tauri-plugin-fs` and `tauri-plugin-shell` are intentionally omitted. Capabilities in [src-tauri/capabilities/default.json](../src-tauri/capabilities/default.json) grant only window controls, native dialogs, opener, settings store, and window state.
- **Rust-Enforced `AuthorizedPaths`**: Every file or workspace command checks `AppState::AuthorizedPaths` against canonicalized paths that the user explicitly opened via native dialogs or OS file associations. Path traversal (`..`) and symlink escapes are rejected.
- **Safe Rendering**:
  - Raw HTML nodes are sanitized with **DOMPurify** (`src/components/editor/milkdown/rawHtmlView.ts`).
  - **Mermaid** executes with `securityLevel: "strict"`.
  - **KaTeX** executes with `trust: false`.
  - Strict CSP in [src-tauri/tauri.conf.json](../src-tauri/tauri.conf.json) blocks inline scripts and untrusted remote scripts.
- **Asynchronous `taut-img` Protocol**: Relative local images are resolved in the rendering layer via `src/services/asset-url.ts` (`http://taut-img.localhost/` on Windows WebView2, `taut-img://localhost/` on macOS/Linux) without mutating Markdown source paths. Rust serves bytes asynchronously after canonical path authorization, MIME allowlist checks, and `Content-Security-Policy: sandbox` headers for SVG files.

### 3. Minimal-Diff Local-First Round-Trip

Taut treats plain `.md` files on disk as the single source of truth:

- **Atomic Writes**: `save_markdown` creates a `tempfile::NamedTempFile` in the **same directory** as the target file (avoiding cross-device `rename` failures) and retries `persist` with short backoff on transient Windows antivirus/OneDrive file locks.
- **Encoding & Line-Ending Fidelity**: Original UTF-8 BOM presence and `LF` / `CRLF` line endings are detected on load and preserved on save.
- **AST Preservation**: Milkdown is configured with `preserveSourceCtx = true`, dedicated YAML Frontmatter handling (`remark-frontmatter`), math nodes (`remark-math`), and raw HTML block preservation.
- **Self-Write Guard**: Rust tracks recently written paths and timestamps (`SelfWriteGuard`) so debounced file-watcher events (`notify-debouncer-mini`) ignore Taut's own saves while still alerting the user when another program modifies the open file.
- **IME Safety**: Custom input rules check `view.composing` (`imeSafeRules.ts`) so CJK IME composition never prematurely triggers Markdown syntax conversion.

### 4. Performance & Bundle Splitting

To keep cold startup fast and long documents responsive:

- Heavy modules are strictly dynamically imported on demand:
  - **KaTeX** (`katexLoader.ts`) loads only when math syntax appears.
  - **Mermaid 13** (`mermaidLoader.ts`) retains per-diagram dynamic chunks.
  - **CodeMirror 6** and per-language syntax grammars (`cmCodeBlockLoader.ts`, `SourceEditor.tsx`) load only when entering Source Mode or rendering a matching fenced code block.
- **Long-Document Protections**:
  - `content-visibility: auto` on code blocks and Mermaid previews reduces off-screen layout work.
  - Heading extraction is throttled (150ms), and word/line counting switches to throttled updates (160ms) for documents larger than 50 KB.
  - Documents exceeding 10,000 lines offer a one-click prompt to open in Source Mode (CodeMirror 6) for smooth editing.
  - The workspace file tree uses fixed-row virtualization (`28px` rows).

## Directory Structure

```text
Taut/
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug report & feature request templates
│   └── workflows/
│       ├── ci.yml              # 3-OS CI (Frontend checks + Rust fmt/clippy/test/build)
│       └── release.yml         # Tag-triggered cross-platform installer build & publish
├── guides/                     # Public developer & user documentation
├── src/
│   ├── components/
│   │   ├── editor/             # WysiwygEditor, SourceEditor, EditorContainer, FindReplaceBar, Milkdown plugins
│   │   ├── settings/           # Preferences modal (General, Appearance, Images, Export, Shortcuts)
│   │   ├── sidebar/            # Collapsible Sidebar (FileTree, Outline, SearchPanel)
│   │   ├── statusbar/          # Mode toggle, word/line counts, Focus/Typewriter toggles
│   │   └── titlebar/           # Frameless custom titlebar (Win/Linux) & macOS overlay chrome
│   ├── i18n/                   # Zero-dependency typed i18n (en, zh-CN)
│   ├── services/               # Tauri IPC wrappers, document/export actions, theme manager, asset-url
│   ├── stores/                 # Zustand stores (editorStore, workspaceStore, settingsStore)
│   ├── themes/                 # Built-in themes (taut-light, taut-dark, newsprint) & print.css
│   └── utils/                  # File tree helpers, outline extractor, text search engine
├── src-tauri/
│   ├── capabilities/           # Least-privilege Tauri 2.0 capability definition
│   └── src/
│       ├── commands/           # fs_ops, workspace_ops, image_ops, theme_ops, search_ops, export_ops
│       ├── lib.rs              # App builder, plugins, single-instance & OS file open
│       ├── menu.rs             # macOS localized native menu & event dispatch
│       ├── protocol.rs         # Async taut-img:// custom protocol handler
│       ├── state.rs            # AuthorizedPaths, asset roots, SelfWriteGuard, pending files
│       ├── watcher.rs          # Debounced filesystem watcher
│       └── window.rs           # Async multi-window creation & platform detection
└── tests/                      # Vitest unit tests, Markdown round-trip golden tests, perf tests
```
