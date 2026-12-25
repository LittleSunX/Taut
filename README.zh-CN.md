<p align="center">
  <a href="README.md">English</a> | <strong>简体中文</strong>
</p>

<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Taut 图标" width="88" height="88" />
</p>

<h1 align="center">Taut</h1>

<p align="center">
  <strong>轻量、本地优先的所见即所得（WYSIWYG）Markdown 桌面编辑器</strong><br />
  基于 <strong>Tauri 2.0（Rust）</strong> · <strong>React 19</strong> · <strong>Milkdown（<code>@milkdown/kit</code>）</strong> · <strong>CodeMirror 6</strong> 构建
</p>

<p align="center">
  <a href="https://github.com/LittleSunX/Taut/actions/workflows/ci.yml"><img src="https://github.com/LittleSunX/Taut/actions/workflows/ci.yml/badge.svg" alt="CI 状态" /></a>
  <a href="https://github.com/LittleSunX/Taut/releases"><img src="https://img.shields.io/github/v/release/LittleSunX/Taut?include_prereleases&label=release&color=24C8DB" alt="最新版本" /></a>
  <a href="LICENSE-MIT"><img src="https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-blue.svg" alt="MIT / Apache-2.0 双协议" /></a>
  <a href="https://v2.tauri.app/"><img src="https://img.shields.io/badge/Tauri-2.0-24C8DB.svg" alt="Tauri 2.0" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg" alt="支持平台" />
</p>

<p align="center">
  <a href="#核心特性">核心特性</a> ·
  <a href="#界面预览">界面预览</a> ·
  <a href="#下载安装">下载安装</a> ·
  <a href="#文档指南">文档指南</a> ·
  <a href="#本地开发">本地开发</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/taut-dark-zh.png" />
    <source media="(prefers-color-scheme: light)" srcset="assets/screenshots/taut-light-zh.png" />
    <img alt="Taut Markdown 编辑器实机界面" src="assets/screenshots/taut-light-zh.png" width="900" />
  </picture>
</p>

---

## 核心特性

- **原生轻量体验**：复用系统原生 WebView 与编译型 Rust 核心，告别 Electron 内存占用，目标安装包体积 `< 15 MB`、冷启动 `< 500 ms`。
- **纯粹沉浸的单文档写作体验**：
  - 单窗口单文档 + 系统原生多窗口协作（`Ctrl+Shift+N`），内置经典 **文件 · 编辑 · 段落 · 格式 · 视图** 顶部菜单栏（Windows/Linux 无边框融合菜单栏，macOS 原生双语菜单）。
  - 支持编辑器右键菜单、可视化 **悬浮表格工具栏**（增删行列、整列对齐）、**专注模式**、**打字机模式** 以及可折叠拖拽宽度的侧边栏（**文件树 · 实时大纲 · 全局搜索**）。
  - 支持 `Ctrl+/` 在所见即所得与 **CodeMirror 6** 源码模式间无感切换并同步滚动位置；面对 `10,000+` 行或 `≥ 512 KB` 超大文档自动平滑切入源码模式。
- **本地优先与最小化 Diff 往返**：
  - 直接读写本地标准 `.md` 文件，采用同目录原子写入（含 Windows 文件锁退避重试与只读文件保护），原样保留 UTF-8 BOM 与 `LF`/`CRLF` 换行符、无损保留 YAML Frontmatter，并对中文输入法（IME）组合输入进行专项防护。
  - 多窗口独立文件监听与销毁清理，精准感知外部修改并在存在未处理冲突提示时自动暂停自动保存，杜绝静默覆盖。
- **技术写作开箱即用**：
  - 剪贴板粘贴或拖拽图片直接落盘至 `./assets` 或 `./<文件名>.assets`，通过异步自定义 `taut-img` 协议跨平台安全渲染，绝不污染 Markdown 相对路径。
  - 按需懒加载 **KaTeX** 行内公式（`$...$`）与块级公式（`$$...$$`，强制 `trust: false`）。
  - 按需懒加载 **Mermaid 13** 图表实时预览（强制 `securityLevel: "strict"`），切换浅色/深色主题时自动重绘配色，点击即可展开源码编辑。
  - 代码块内嵌懒加载 **CodeMirror 6**，支持按语言动态高亮、语言切换与一键复制。
- **极速检索与多格式导出**：
  - 单文件内查找与替换（`Ctrl+F` / `Ctrl+H`），支持大小写敏感、正则匹配与防抖大文档优化。
  - 基于 Rust `ignore` + `regex` 的多线程工作区全文搜索（`Ctrl+Shift+F`），点击结果直达目标文件与行号。
  - 支持导出 **自包含单文件 HTML**（打包当前主题样式并将本地图片 Base64 内联）、**打印 / 导出 PDF**（`Ctrl+P`，专用 `@media print` 防跨页截断样式）以及调用本地 Pandoc CLI 导出 **Word（`.docx`）** 与 **EPUB**。
- **多主题与双语界面**：内置 **Taut 浅色（Taut Light）**、**Taut 深色（Taut Dark）** 与 **报刊（Newsprint）** 三套主题，支持通过外部 `.css` 文件自由扩展外观，并在偏好设置（`Ctrl+,`）中提供 **简体中文** 与 **English** 实时切换、正文字号/行宽调节与快捷键一览。
- **最小权限安全设计**：不向前端开放原始文件系统（`plugin-fs`）或任意命令执行（`plugin-shell`）；所有磁盘读写由 Rust 侧 `AuthorizedPaths` 白名单强校验（与只读图片资源域 `asset_roots` 彻底隔离），配合严格 CSP、`DOMPurify` 消毒、SVG 沙箱 CSP、Pandoc 可执行文件白名单以及 `32 MB` 文档 / `20 MB` 单图安全上限。

## 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-light-zh.png" alt="Taut 浅色主题" /><br />
      <sub><strong>Taut 浅色</strong> — 所见即所得、Mermaid 图表、KaTeX 公式与实时大纲</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-dark-zh.png" alt="Taut 深色主题" /><br />
      <sub><strong>Taut 深色</strong> — 暗色低眩光画布与自动适配深色 Mermaid</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-newsprint.png" alt="Newsprint 报刊主题与悬浮表格工具栏" /><br />
      <sub><strong>Newsprint 报刊主题</strong> — 悬浮表格工具栏、任务列表与 Rust 语法高亮</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-source-en.png" alt="CodeMirror 6 源码模式" /><br />
      <sub><strong>源码模式（<code>Ctrl+/</code>）</strong> — 按需懒加载 CodeMirror 6</sub>
    </td>
  </tr>
</table>

## 文档指南

- [架构与安全设计](guides/ARCHITECTURE.zh-CN.md)
- [自定义主题编写规范](guides/THEMES.zh-CN.md)
- [快捷键一览](guides/SHORTCUTS.zh-CN.md)
- [演进路线与新手任务](ROADMAP.zh-CN.md)
- [贡献指南](CONTRIBUTING.zh-CN.md)

## 下载安装

![支持平台](https://img.shields.io/badge/platform-macOS%20Universal%20%7C%20Windows%20x64%20%7C%20Linux%20x64-9e9e9e?style=for-the-badge)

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
        <img src="https://img.shields.io/badge/macOS-%E4%B8%8B%E8%BD%BD-007ec6?style=flat&labelColor=555555" alt="下载 macOS 版" />
      </a><br />
      <sub><code>.dmg</code> · Apple Silicon &amp; Intel 通用</sub>
    </td>
    <td align="center">
      <a href="https://github.com/LittleSunX/Taut/releases/latest">
        <img src="https://img.shields.io/badge/Windows-%E4%B8%8B%E8%BD%BD-007ec6?style=flat&labelColor=555555" alt="下载 Windows 版" />
      </a><br />
      <sub><code>-setup.exe</code> · <code>.msi</code></sub>
    </td>
    <td align="center">
      <a href="https://github.com/LittleSunX/Taut/releases/latest">
        <img src="https://img.shields.io/badge/Linux-%E4%B8%8B%E8%BD%BD-007ec6?style=flat&labelColor=555555" alt="下载 Linux 版" />
      </a><br />
      <sub><code>.AppImage</code> · <code>.deb</code></sub>
    </td>
  </tr>
</table>

查看全部历史版本与更新日志请前往 [GitHub Releases](https://github.com/LittleSunX/Taut/releases)。

> **说明**：早期开源版本的安装包暂未附加商业代码签名，首次安装时 Windows SmartScreen 或 macOS Gatekeeper 可能会弹出常规安全确认提示。从 `v0.1.0` 起已内置安全签名自动更新（**帮助 → 检查更新…**）。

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

欢迎提交 PR、主题样式、多语言翻译与问题反馈！你可以在 [演进路线图](ROADMAP.zh-CN.md#good-first-issues) 查看适合上手的 `good first issue` 方向，并在提交前阅读 [贡献指南](CONTRIBUTING.zh-CN.md)。

## 致谢与商标声明

- Taut 无分栏、单窗单文档的沉浸式写作交互理念，受 **Typora** 等经典极简 Markdown 编辑器启发。
- **免责声明**：Taut 为完全独立的开源项目，与 Typora 及其开发者**无任何关联、合作或背书关系**。文中提及的产品名称及商标均归其各自权利人所有。
- 本项目所使用的第三方开源组件及其许可证清单请参阅 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 开源协议

本项目采用双协议开源，你可任选其一使用：

- Apache License, Version 2.0（[LICENSE-APACHE](LICENSE-APACHE)）
- MIT License（[LICENSE-MIT](LICENSE-MIT)）
