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
    UI["Minimalist Desktop UI\nMenu Bar & Titlebar · Sidebar (Files / Outline / Search) · TableToolbar · Context Menu"]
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
    Auth["AppState\nAuthorizedPaths · Read-Only asset_roots · SelfWriteGuard · PendingOpenFiles"]
    FS["fs_ops & workspace_ops\nAtomic Write (spawn_blocking) · BOM/CRLF Preservation · Trash Delete"]
    Watch["WatcherManager\nPer-Window notify-debouncer-mini (300ms)"]
    Search["search_ops\nignore + regex Parallel Scan (16MB Cap)"]
    Media["image_ops & protocol\nRelative Asset Saving (20MB Cap) · Safe MIME/SVG Serving"]
    Export["export_ops & theme_ops\nStandalone HTML · Pandoc Allowlist · User CSS Themes"]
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

### 1. Lightweight Multi-Tab & Native Multi-Window Model

- Single-window multi-tabs stay zero-clutter: the tab bar automatically hides when only 1 document is open and appears when 2+ documents are open (`Ctrl+N`, `Ctrl+W`, `Ctrl+Shift+T`, `Ctrl+Tab`, drag-to-reorder), with per-tab serialized save queues, per-tab external conflict tracking, and full-window dirty-tab guards on close or updater restart.
- Opening additional documents in separate windows uses OS-native windows (`open_new_window`), registered with `tauri-plugin-single-instance`. Incoming OS `.md` open events route to the focused window (falling back to `"main"` or any surviving window), resolving relative CLI paths against the caller's working directory and spawning a new window if all windows were closed.
- **Per-Window Isolated LRU File Watchers**: `WatcherManager` stores watchers in a `HashMap<window_label, ActiveWatcher>` with deterministic LRU eviction for extra standalone directories (capped safely with automatic `unwatch` on tab close and `mtimeMs` verification on tab switch / window focus), and cleans up automatically on `WindowEvent::Destroyed`.
- **Windows WebView2 Deadlock Prevention**: All commands that instantiate a `WebviewWindow` (`open_new_window`) are `async fn` (and menu/OS callbacks spawn via `tauri::async_runtime::spawn`) so the Win32 UI thread is never blocked during WebView2 initialization. `tauri-plugin-window-state` is filtered to track only the `"main"` window.

### 2. Least-Privilege Security Architecture

Opening untrusted Markdown files from the internet must never lead to arbitrary filesystem access or command execution:

- **No raw filesystem or shell plugins**: `tauri-plugin-fs` and `tauri-plugin-shell` are intentionally omitted. Capabilities in [src-tauri/capabilities/default.json](../src-tauri/capabilities/default.json) grant only window controls, native dialogs, opener, settings store, and window state.
- **Rust-Enforced `AuthorizedPaths` & Decoupled `asset_roots`**: Every file, window, or workspace command validates canonicalized paths against `AppState::AuthorizedPaths` (explicitly opened via native dialogs or OS file associations). Read-only image serving roots (`asset_roots`) are strictly decoupled from write/read document roots so registering a document's parent directory for relative image loading never escalates read/write privileges to sibling files.
- **Restricted External Tooling**: Custom Pandoc paths in `export_ops.rs` are verified to be executable files strictly named `pandoc` or `pandoc.exe`, preventing arbitrary binary execution.
- **Resource & Export Safety Boundaries**:
  - `32 MB` maximum document size guard on `read_markdown` and `20 MB` single-image payload guard on both frontend paste and Rust `save_pasted_image`.
  - Standalone HTML export escapes `</style` tags inside custom CSS themes (`escape_style_content`) to prevent breaking out of `<style>` blocks.
  - Blocking disk I/O in `fs_ops`, `image_ops`, and `export_ops` runs on `tokio::task::spawn_blocking` to keep the async runtime responsive.
- **Safe Rendering**:
  - Raw HTML nodes are sanitized with **DOMPurify** (`src/components/editor/milkdown/rawHtmlView.ts`).
  - **Mermaid** executes with `securityLevel: "strict"`.
  - **KaTeX** executes with `trust: false`.
  - Strict CSP in [src-tauri/tauri.conf.json](../src-tauri/tauri.conf.json) blocks inline scripts and untrusted remote scripts.
- **Asynchronous `taut-img` Protocol**: Relative local images are resolved in the rendering layer via `src/services/asset-url.ts` (`http://taut-img.localhost/` on Windows WebView2, `taut-img://localhost/` on macOS/Linux) without mutating Markdown source paths. Rust serves bytes asynchronously after canonical path authorization, MIME allowlist checks, and `Content-Security-Policy: sandbox` headers for SVG files.

### 3. Minimal-Diff Local-First Round-Trip

Taut treats plain `.md` files on disk as the single source of truth:

- **Atomic Writes & Read-Only Guard**: `save_markdown` rejects read-only target files upfront, creates a `tempfile::NamedTempFile` in the **same directory** as the target file (avoiding cross-device `rename` failures), and retries `persist` with short backoff on transient Windows antivirus/OneDrive file locks.
- **Encoding & Line-Ending Fidelity**: Original UTF-8 BOM presence and `LF` / `CRLF` line endings are detected on load and preserved on save.
- **AST Preservation**: Milkdown is configured with `preserveSourceCtx = true`, dedicated YAML Frontmatter handling (`remark-frontmatter`), math nodes (`remark-math`), GFM task checkboxes, and raw HTML block preservation.
- **Self-Write Guard & Auto-Save Conflict Protection**: Rust tracks recently written paths and timestamps (`SelfWriteGuard`) so debounced file-watcher events (`notify-debouncer-mini`, 300ms) ignore Taut's own saves while still alerting the user when another program modifies the open file. While an unresolved external conflict banner is active, frontend Auto-Save pauses automatically to prevent overwriting external edits.
- **IME Safety**: Custom input rules check `view.composing` (`imeSafeRules.ts`) so CJK IME composition never prematurely triggers Markdown syntax conversion.

### 4. Performance & Bundle Splitting

To keep cold startup fast and long documents responsive:

- Heavy modules are strictly dynamically imported on demand:
  - **KaTeX** (`katexLoader.ts`) loads only when math syntax appears.
  - **Mermaid 13** (`mermaidLoader.ts`) retains per-diagram dynamic chunks and listens for `taut:theme-changed` to re-theme SVGs live.
  - **CodeMirror 6** and per-language syntax grammars (`cmCodeBlockLoader.ts`, `SourceEditor.tsx`) load only when entering Source Mode or rendering a matching fenced code block.
- **Long-Document & Large-Workspace Protections**:
  - Documents with `≥ 10,000` lines or `≥ 512 KB` automatically open in **Source Mode (CodeMirror 6)** for smooth editing without freezing the WYSIWYG DOM.
  - Zero-allocation single-pass word/line counters (`countWords`, `countLines`) and throttled metrics updates (`160ms` above `50 KB`).
  - Both the **File Tree** and **Outline** panels use fixed-row (`28px`) virtualization.
  - In-file Find & Replace skips indexing while closed, debounces queries (`120ms`), and caps match rendering cleanly at `10,000+`.
  - Rust workspace search enforces a `16 MB` per-file cap, early match break, and centered snippets for minified/long lines; workspace scanning avoids redundant per-file `canonicalize` syscalls and enforces depth/node limits.
  - `content-visibility: auto` on code blocks and Mermaid previews reduces off-screen layout work.

## Directory Structure

```text
Taut/
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug report & feature request templates
│   └── workflows/
│       ├── ci.yml              # 3-OS CI (Frontend checks + Rust fmt/clippy/test/build)
│       └── release.yml         # Tag-triggered cross-platform installer build & publish
├── assets/
│   └── screenshots/            # Bilingual application screenshots for README
├── guides/                     # Public developer & user documentation (EN & zh-CN)
├── src/
│   ├── components/
│   │   ├── editor/             # WysiwygEditor, SourceEditor, EditorContainer, FindReplaceBar,
│   │   │                       # EditorContextMenu, TableToolbar, InsertDialog, Milkdown plugins
│   │   ├── settings/           # Preferences modal (General, Appearance, Images, Export, Shortcuts)
│   │   ├── sidebar/            # Collapsible Sidebar (FileTree, Outline, SearchPanel)
│   │   ├── statusbar/          # Mode toggle, word/line counts, Focus/Typewriter toggles
│   │   └── titlebar/           # Frameless custom titlebar + classic menus (Win/Linux) & macOS chrome
│   ├── i18n/                   # Zero-dependency typed i18n (en, zh-CN)
│   ├── services/               # Tauri IPC wrappers, document/export actions, theme manager, asset-url
│   ├── stores/                 # Zustand stores (editorStore, workspaceStore, settingsStore)
│   ├── themes/                 # Built-in themes (taut-light, taut-dark, newsprint) & print.css
│   └── utils/                  # File tree helpers, outline extractor, text search engine
├── src-tauri/
│   ├── capabilities/           # Least-privilege Tauri 2.0 capability definition
│   └── src/
│       ├── commands/           # fs_ops, workspace_ops, image_ops, theme_ops, search_ops, export_ops
│       ├── lib.rs              # App builder, plugins, single-instance & smart OS file open routing
│       ├── menu.rs             # macOS localized native menu & event dispatch
│       ├── protocol.rs         # Async taut-img:// custom protocol handler
│       ├── state.rs            # AuthorizedPaths, decoupled asset_roots, SelfWriteGuard, pending files
│       ├── watcher.rs          # Per-window isolated debounced filesystem watcher manager
│       └── window.rs           # Async multi-window creation, destroy cleanup & platform detection
└── tests/                      # Vitest unit tests, Markdown round-trip golden tests, perf tests
```
