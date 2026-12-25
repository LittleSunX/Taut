<p align="center">
  <a href="ROADMAP.md">English</a> | <strong>简体中文</strong>
</p>

# Taut 演进路线图

Taut 致力于提供轻量、开源、本地优先、无割裂的所见即所得 Markdown 桌面写作体验，彻底告别 Electron 内存与包体积负担。

## v0.1.0（当前里程碑 — Alpha 已发布，Beta 就绪）

全部核心底座、沉浸式写作交互打磨、大文档性能优化与安全边界加固均已实现：

- [x] **跨平台原生桌面壳**：Tauri 2.0 + Rust 后端、系统原生多窗口编辑、Windows/Linux 自定义无边框标题栏与经典 **文件 / 编辑 / 段落 / 格式 / 视图** 菜单栏、macOS 原生双语融合菜单、单实例与操作系统 `.md` 文件关联及智能目标窗口路由。
- [x] **无缝所见即所得与源码双模式**：基于模块化 Milkdown（`@milkdown/kit`），支持 IME 防误触规则、YAML Frontmatter、GFM 表格/任务列表、可视化 **悬浮表格工具栏**（增删行列与整列对齐）、编辑器右键上下文菜单、行内插入弹窗、DOMPurify 消毒原始 HTML，支持 `Ctrl+/` 与懒加载 CodeMirror 6 源码模式瞬时切换并同步滚动。
- [x] **本地优先原子文件引擎与多窗口监听**：同目录原子写入（含 Windows 文件锁退避重试与只读保护）、UTF-8 BOM 与 `LF`/`CRLF` 换行符保留、按窗口标签隔离的独立文件监听及销毁自动清理、遇到外部修改冲突时自动暂停自动保存、关闭未保存确认保护。
- [x] **工作区与文档导航**：可折叠拖拽宽度的侧边栏、定高虚拟滚动文件树（支持行内新建/重命名、拖拽移动、移入系统回收站）、虚拟滚动实时文档大纲与阅读联动（Scroll-Spy）、专注模式与打字机模式。
- [x] **技术写作与主题引擎**：剪贴板/拖拽图片落盘 + 异步 `taut-img` 协议渲染、按需懒加载 KaTeX 公式、Mermaid 13 实时图表（`securityLevel: "strict"`，支持浅/深主题实时重绘）、内嵌 CodeMirror 6 代码块（语言切换 + 一键复制）、3 套内置主题（Taut 浅色、Taut 深色、报刊衬线）与外部自定义 CSS 主题。
- [x] **大文档性能与安全架构加固**：`≥ 10,000` 行或 `≥ 512 KB` 大文档自动以源码模式流畅打开、零分配字数/行数统计、读写权限与只读图片资源域（`asset_roots`）解耦、Pandoc 二进制白名单、`32 MB` 文档 / `20 MB` 图片上限保护及独立 HTML 导出 `<style>` 标签转义。
- [x] **全文检索与多格式导出**：单文件查找替换（大小写敏感与正则）、Rust 多线程工作区全文搜索（`ignore` + `regex`）、自包含 HTML 导出（Base64 本地图片内联）、专用 `@media print` PDF 打印导出以及 Pandoc CLI `.docx` / `.epub` 导出。
- [x] **双语界面与偏好设置**：原生简体中文（`zh-CN`）与英文（`en`）界面，支持正文字号/最大行宽实时调节、自动保存设置、图片保存策略、Pandoc 环境检测与分组快捷键一览。
- [x] **自动化 CI 与三端发布**：三端 GitHub Actions CI 以及打 Tag 自动构建发布流水线（`.msi`、`.exe`、Universal `.dmg`、`.AppImage`、`.deb`）。
- [x] **安全签名自动更新**：集成 `tauri-plugin-updater` 与 `tauri-plugin-process`，支持 Ed25519 签名校验、GitHub Releases 稳定轨三端聚合 `latest.json`、启动静默检查与状态栏轻量提示以及重启前未保存文档保护。

## v0.2 — 体验打磨与原生能力增强

- [ ] **一键静默原生 PDF 导出**：按三端封装原生静默导出接口（Windows WebView2 `PrintToPdfAsync` / macOS `WKWebView.createPDF` / Linux `WebKitPrintOperation`）或集成轻量 Typst 排版管道。
- [ ] **更多语言翻译**：扩展日语（`ja`）、韩语（`ko`）、德语（`de`）、法语（`fr`）、西班牙语（`es`）等社区语言包。
- [ ] **自定义快捷键与预设**：支持在偏好设置中自定义按键映射，并提供经典 Markdown / VS Code 快捷键预设。
- [ ] **图片拖拽缩放与图注辅助**：支持可视化拖拽调整本地图片显示宽度与快捷图注编辑。

## v0.3+ — 按需扩展生态（可选开关）

- [ ] **轻量插件系统**：开放安全的编辑器生命周期钩子与侧边栏插槽，支持社区扩展（如 Git 状态标记、写作字数热力图、双链反向引用）。
- [ ] **内置图床上传**：原生支持 S3、Cloudflare R2 与 GitHub 仓库图片自动上传，摆脱对外部工具的依赖。
- [ ] **可选 AI 写作辅助（BYOK）**：支持用户自带 API Key（OpenAI / Claude / 本地 Ollama），保持核心编辑器纯粹、离线优先，AI 仅作为独立可选模块。

---

<a id="good-first-issues"></a>

## 新手任务（Good First Issues）

如果你想参与 `v0.1.0` 与 `v0.2` 的共建，以下边界清晰的任务非常适合上手：

1. **社区主题贡献（`good first issue`）**：参照 [自定义主题编写规范](guides/THEMES.zh-CN.md) 制作高质量 CSS 主题（如 GitHub Dark、Solarized、Dracula、Nord、墨韵等）。
2. **新增界面语言（`good first issue`）**：在 `src/i18n/locales/` 下新增强类型语言包（TypeScript 会自动校验是否遗漏翻译键）。
3. **Markdown 往返测试用例（`good first issue`）**：在 `tests/` 中补充复杂边缘 `.md` 样例（嵌套列表、复杂表格、转义公式、混合 HTML）以加固最小化 Diff 序列化。
4. **快捷键预设抽离（`good first issue`）**：协助将快捷键定义抽离为可配置映射表，为自定义按键铺路。
5. **打印样式与三端 WebView 细节优化（`good first issue`）**：在 macOS WKWebView 与 Linux WebKitGTK 上实测并优化 `@media print` 分页、滚动条与输入法体验。

欢迎阅读 [贡献指南](CONTRIBUTING.zh-CN.md) 开始你的第一个 PR。
