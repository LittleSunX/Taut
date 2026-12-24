<p align="center">
  <a href="README.md">English</a> | <strong>简体中文</strong>
</p>

# Taut

[![CI](https://github.com/LittleSunX/Taut/actions/workflows/ci.yml/badge.svg)](https://github.com/LittleSunX/Taut/actions/workflows/ci.yml)
[![License: MIT OR Apache-2.0](https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-blue.svg)](LICENSE-MIT)
[![Tauri 2.0](https://img.shields.io/badge/Tauri-2.0-24C8DB.svg)](https://v2.tauri.app/)

> **Taut** 是一款轻量、本地优先、Typora 风格的所见即所得（WYSIWYG）Markdown 桌面编辑器，基于 **Tauri 2.0（Rust）**、**React 19**、**Milkdown（`@milkdown/kit`）** 与 **CodeMirror 6** 构建。

## 核心特性

- **原生轻量体验**：复用系统原生 WebView 与编译型 Rust 核心，告别 Electron 内存占用，目标安装包体积 `< 15 MB`、冷启动 `< 500 ms`。
- **纯粹的 Typora 写作质感**：单窗口单文档 + 系统原生多窗口协作、无干扰写作模式（**专注模式** & **打字机模式**）、可折叠拖拽宽度的侧边栏（**文件树 / 实时大纲 / 全局搜索**），支持 `Ctrl+/` 在所见即所得与源码模式间无感切换并同步滚动位置。
- **本地优先与最小化 Diff 往返**：直接读写本地标准 `.md` 文件，支持同目录原子写入（带 Windows 文件锁重试）、保留原文件 UTF-8 BOM 与 `LF`/`CRLF` 换行符、无损保留 YAML Frontmatter，并对中文输入法（IME）组合输入进行专项保护。
- **技术写作开箱即用**：
  - 截图或剪贴板图片 `Ctrl+V` 直接落盘至相对路径 `./assets` 或 `./<文件名>.assets`，通过异步自定义 `taut-img` 协议跨平台安全渲染，不污染源码路径。
  - 按需懒加载 **KaTeX** 行内公式（`$...$`）与块级公式（`$$...$$`）。
  - 按需懒加载 **Mermaid 13** 图表实时预览（强制 `securityLevel: "strict"`），点击即可展开源码编辑。
  - 代码块内嵌懒加载 **CodeMirror 6**，支持按语言动态高亮、语言切换与一键复制。
- **极速检索与多格式导出**：
  - 单文件内查找与替换（`Ctrl+F` / `Ctrl+H`），支持大小写敏感与正则表达式。
  - 基于 Rust `ignore` + `regex` 的多线程工作区全文搜索（`Ctrl+Shift+F`），点击结果直达目标文件与行号。
  - 支持导出 **自包含单文件 HTML**（自动打包当前主题样式并将本地图片 Base64 内联）、**打印 / 导出 PDF**（`Ctrl+P`，专用 `@media print` 防跨页截断样式）以及调用本地 Pandoc CLI 导出 **Word（`.docx`）** 与 **EPUB**。
- **多主题与双语界面**：内置 **Taut Light**、**Taut Dark** 与 **Newsprint** 三套主题，支持通过自定义 `.css` 文件无限扩展外观，并在偏好设置（`Ctrl+,`）中提供 **简体中文** 与 **English** 实时切换、正文字号/行宽调节与快捷键一览。
- **最小权限安全设计**：不向前端开放原始文件系统（`plugin-fs`）或任意命令执行（`plugin-shell`）；所有磁盘读写经由 Rust 侧 `AuthorizedPaths` 路径白名单强校验，配合严格 CSP 与 `DOMPurify` 消毒防护。

## 文档指南

- [架构与安全设计（Architecture）](guides/ARCHITECTURE.md)
- [自定义主题编写规范（Themes）](guides/THEMES.md)
- [快捷键一览（Shortcuts）](guides/SHORTCUTS.md)
- [演进路线与新手任务（Roadmap）](ROADMAP.md)
- [贡献指南（Contributing）](CONTRIBUTING.md)

## 下载安装

每当推送版本标签（`v*`）时，GitHub Actions 会自动构建并发布三端安装包至 [GitHub Releases](https://github.com/LittleSunX/Taut/releases)：

- **Windows**：`.msi` / `-setup.exe`（NSIS 安装包）
- **macOS**：`.dmg`（Apple Silicon & Intel 通用包）
- **Linux**：`.AppImage` / `.deb`

## 本地开发

### 环境依赖

- **Node.js 22+** 与 **pnpm**
- **Rust stable** 工具链（`rustup`、`rustc`、`cargo`、`rustfmt`、`clippy`）
- Tauri 2 对应操作系统的桌面构建依赖（参考 [Tauri 2 Prerequisites](https://v2.tauri.app/start/prerequisites/)）
- _（可选）_ 如需导出 `.docx` / `.epub`，请安装 [Pandoc](https://pandoc.org/)

### 启动开发模式

```bash
pnpm install
pnpm tauri dev
```

### 本地打包安装程序

```bash
pnpm tauri build
```

### 代码检查与测试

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

## 参与贡献

欢迎提交 PR、主题样式、多语言翻译与问题反馈！你可以在 [ROADMAP.md](ROADMAP.md#good-first-issues-welcome-contributors) 查看适合上手的 `good first issue` 方向，并在提交前阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 开源协议

本项目采用双协议开源，你可任选其一使用：

- Apache License, Version 2.0（[LICENSE-APACHE](LICENSE-APACHE)）
- MIT License（[LICENSE-MIT](LICENSE-MIT)）
