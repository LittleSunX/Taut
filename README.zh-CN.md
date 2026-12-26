<p align="center">
  <a href="README.md">English</a> | <strong>简体中文</strong>
</p>

<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Taut 图标" width="88" height="88" />
</p>

<h1 align="center">Taut</h1>

<p align="center">
  <strong>轻量、本地优先的所见即所得 Markdown 桌面编辑器，支持 Windows、macOS 与 Linux。</strong>
</p>

<p align="center">
  <a href="https://github.com/LittleSunX/Taut/actions/workflows/ci.yml"><img src="https://github.com/LittleSunX/Taut/actions/workflows/ci.yml/badge.svg" alt="CI 状态" /></a>
  <a href="https://github.com/LittleSunX/Taut/releases"><img src="https://img.shields.io/github/v/release/LittleSunX/Taut?label=release&color=24C8DB" alt="最新版本" /></a>
  <a href="LICENSE-MIT"><img src="https://img.shields.io/badge/license-MIT%20%2F%20Apache--2.0-blue.svg" alt="MIT / Apache-2.0 双协议" /></a>
  <a href="https://v2.tauri.app/"><img src="https://img.shields.io/badge/Tauri-2.0-24C8DB.svg" alt="Tauri 2.0" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey.svg" alt="支持平台" />
</p>

<p align="center">
  <a href="#核心特性">核心特性</a> ·
  <a href="#下载安装">下载安装</a> ·
  <a href="#界面预览">界面预览</a> ·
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

- **原生轻量流畅**：基于 Tauri 2.0 与 Rust 构建，告别 Electron 内存占用——安装包小、启动快，万行大文档同样流畅编辑。
- **纯粹沉浸写作**：所见即所得与源码模式一键切换（`Ctrl+/`），支持专注模式、打字机模式、可折叠侧边栏（文件树 / 大纲 / 搜索），以及单文档时自动隐藏的轻量多标签页。
- **本地优先，安全不丢稿**：直接读写标准 `.md` 文件、无格式锁定，保留原始排版与换行习惯，支持自动保存与外部修改冲突保护。
- **开箱即用的技术写作**：内置数学公式（KaTeX）、Mermaid 图表、语法高亮代码块、GitHub Callouts 提示块、行内 `==高亮==`、交互式脚注、YAML Frontmatter 与 `[TOC]` 自动目录。
- **顺手的表格与图片管理**：可视化悬浮表格工具栏配合 `Tab` 快捷跳格；粘贴或拖拽图片自动归档到本地目录，支持一键缩放比例与未引用图片清理。
- **全能搜索与导出**：支持高对比文档内查找替换（覆盖代码块内部）、工作区全文搜索、一键 **复制为富文本**（适配微信公众号 / 飞书 / 语雀 / Word / 邮件）、HTML 与 PDF 导出，以及基于 Pandoc 的 Word（`.docx`）/ EPUB 导出与文档导入。
- **主题、双语与自动更新**：内置 **Taut 浅色**、**Taut 深色** 与 **报刊** 三套主题并支持自定义 CSS，原生中英文界面切换，支持应用内一键检查更新。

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

> **说明**：开源版本的安装包暂未附加商业代码签名证书，首次安装时 Windows SmartScreen 或 macOS Gatekeeper 可能会弹出常规安全确认提示。从 `v0.1.0` 起已支持应用内安全签名自动更新（**帮助 → 检查更新…**）。

## 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-light-zh.png" alt="Taut 浅色主题" /><br />
      <sub><strong>Taut 浅色</strong> — 多标签页、Callout 提示块、Mermaid、KaTeX 与实时大纲</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-dark-zh.png" alt="Taut 深色主题" /><br />
      <sub><strong>Taut 深色</strong> — 暗色低眩光画布、Callout 与自动适配深色 Mermaid</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-newsprint.png" alt="Newsprint 报刊主题与悬浮表格工具栏" /><br />
      <sub><strong>Newsprint 报刊主题</strong> — 悬浮表格工具栏、任务列表与 Rust 语法高亮</sub>
    </td>
    <td align="center" width="50%">
      <img src="assets/screenshots/taut-source-en.png" alt="CodeMirror 6 源码模式" /><br />
      <sub><strong>源码模式（<code>Ctrl+/</code>）</strong> — 多标签页与 CodeMirror 6</sub>
    </td>
  </tr>
</table>

## 文档指南

- [快捷键一览](guides/SHORTCUTS.zh-CN.md) — Windows、macOS 与 Linux 全平台快捷键参考
- [自定义主题编写规范](guides/THEMES.zh-CN.md) — 编写并加载自定义 `.css` 主题
- [架构与安全设计](guides/ARCHITECTURE.zh-CN.md) — 了解底层架构、数据安全机制与最小权限设计
- [贡献指南](CONTRIBUTING.zh-CN.md) — 代码规范、测试套件与参与贡献流程

## 本地开发

需准备 **Node.js 22+**、**pnpm**、**Rust stable（1.77+）** 及 [Tauri 2 系统构建依赖](https://v2.tauri.app/start/prerequisites/)（如需导出/导入 `.docx`、`.epub` 可选安装 [Pandoc](https://pandoc.org/)）。

```bash
pnpm install
pnpm tauri dev      # 启动本地开发模式
pnpm tauri build    # 打包桌面安装包
```

完整的检查与测试命令请参阅 [贡献指南](CONTRIBUTING.zh-CN.md)。欢迎通过 [GitHub Issues](https://github.com/LittleSunX/Taut/issues) 提交反馈、主题、翻译或 Pull Request。

## 致谢与商标声明

- Taut 无分栏、沉浸式的所见即所得写作交互理念，受 **Typora** 等经典极简 Markdown 编辑器启发。
- **免责声明**：Taut 为完全独立的开源项目，与 Typora 及其开发者**无任何关联、合作或背书关系**。文中提及的产品名称及商标均归其各自权利人所有。
- 第三方开源组件及其许可证清单请参阅 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 开源协议

本项目采用 [Apache-2.0](LICENSE-APACHE) / [MIT](LICENSE-MIT) 双协议开源，你可任选其一使用。
