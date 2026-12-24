<p align="center">
  <a href="ARCHITECTURE.md">English</a> | <strong>简体中文</strong>
</p>

# Taut 架构与安全设计

本文档介绍 Taut 的系统架构、最小权限安全模型、Markdown 往返一致性保障以及性能优化策略。

## 系统总览

Taut 采用 **Tauri 2.0** 多窗口原生桌面架构：前端基于 **React 19 + TypeScript** 负责渲染与交互，后端基于 **Rust** 统一接管磁盘读写、文件监听、工作区多线程搜索、本地图片协议代理以及外部转换工具调用。

```mermaid
flowchart TB
  subgraph Frontend["前端（WebView — React 19 + TypeScript）"]
    UI["Typora 风格界面\n标题栏 · 侧边栏（文件 / 大纲 / 搜索）· 状态栏 · 偏好设置"]
    Stores["Zustand 状态管理\neditorStore · workspaceStore · settingsStore"]
    WYSIWYG["所见即所得引擎\nMilkdown (@milkdown/kit) + ProseMirror + Remark"]
    Source["源码模式\nCodeMirror 6（按需懒加载）"]
    Renderers["按需扩展渲染器\nKaTeX · Mermaid 13 (strict) · CM6 语言语法包"]
    UI --> Stores
    Stores --> WYSIWYG
    Stores --> Source
    WYSIWYG --> Renderers
  end

  subgraph IPC["Tauri 2.0 IPC 与自定义协议"]
    Cmds["类型化 invoke() 命令"]
    Events["窗口事件\nmenu:action · fs:tree-changed · fs:active-file-modified · app:open-file-from-os"]
    Proto["异步协议：taut-img:// / http://taut-img.localhost"]
  end

  subgraph Backend["Rust 后端（src-tauri）"]
    Auth["AppState\nAuthorizedPaths · asset_roots · SelfWriteGuard · PendingOpenFiles"]
    FS["fs_ops & workspace_ops\n同目录原子写入 · BOM/CRLF 保留 · 回收站删除"]
    Watch["WatcherManager\nnotify-debouncer-mini (200ms)"]
    Search["search_ops\nignore + regex 多线程扫描"]
    Media["image_ops & protocol\n相对路径图片落盘 · 安全 MIME/SVG 代理"]
    Export["export_ops & theme_ops\n自包含 HTML · Pandoc CLI · 自定义 CSS 主题"]
    Win["window & menu\n异步多窗口创建 · macOS 原生菜单"]
    Auth --> FS
    Auth --> Watch
    Auth --> Search
    Auth --> Media
    Auth --> Export
  end

  Frontend <--> Cmds
  Backend --> Events --> Frontend
  WYSIWYG -. 本地相对图片 .-> Proto --> Media
  Cmds --> Backend
```

## 核心设计原则

### 1. Typora 风格单文档多窗口模型

- 每个窗口专注编辑单个 Markdown 文档，界面保持纯粹无标签页干扰。
- 并行编辑多篇文档采用系统原生多窗口（`open_new_window`），并集成 `tauri-plugin-single-instance`，确保在操作系统中双击 `.md` 文件时能够干净地路由到现有或新建窗口。
- **Windows WebView2 死锁规避**：所有动态创建 `WebviewWindow` 的命令（`open_new_window`）均声明为 `async fn`（菜单回调内通过 `tauri::async_runtime::spawn` 派发），避免同步阻塞 Win32 UI 线程导致 WebView2 初始化卡死；同时 `tauri-plugin-window-state` 仅跟踪 `"main"` 窗口状态。

### 2. 最小权限安全架构

打开来自网络或他人的不可信 `.md` 文件时，必须确保不会造成任意文件读写或命令执行风险：

- **禁用高危通用插件**：刻意不引入 `tauri-plugin-fs` 与 `tauri-plugin-shell`。[src-tauri/capabilities/default.json](../src-tauri/capabilities/default.json) 中仅授予窗口控制、原生文件对话框、系统打开器、设置存储与窗口状态权限。
- **Rust 侧 `AuthorizedPaths` 白名单强校验**：所有文件与工作区读写命令均在 Rust 后端校验规范化路径（canonical path）是否落在用户通过系统对话框或文件关联显式授权的目录/文件范围内，严格拦截路径穿越（`..`）与符号链接越权。
- **内容安全渲染**：
  - 原始 HTML 节点经 **DOMPurify** 严格消毒后渲染（`src/components/editor/milkdown/rawHtmlView.ts`）。
  - **Mermaid** 强制启用 `securityLevel: "strict"`。
  - **KaTeX** 强制启用 `trust: false`。
  - [src-tauri/tauri.conf.json](../src-tauri/tauri.conf.json) 中配置严格 CSP，阻断内联脚本与外部未授权脚本。
- **异步 `taut-img` 图片协议**：相对路径本地图片仅在 DOM 渲染层通过 `src/services/asset-url.ts` 映射（Windows WebView2 映射为 `http://taut-img.localhost/`，macOS/Linux 映射为 `taut-img://localhost/`），绝不污染 `.md` 源码中的相对路径。Rust 侧异步读取字节并执行路径白名单校验、MIME 类型白名单检查，对 SVG 响应附加 `Content-Security-Policy: sandbox`。

### 3. 本地优先与最小化 Diff 往返

Taut 将磁盘上的标准 `.md` 文件视为唯一数据源：

- **同目录原子写入**：`save_markdown` 在目标文件**同目录**下创建 `tempfile::NamedTempFile`（规避跨磁盘分区 `rename` 失败），并在 Windows 杀毒软件或云盘短暂占锁时执行退避重试后原子替换。
- **编码与换行符保真**：打开文件时自动检测 UTF-8 BOM 与 `LF`/`CRLF` 换行风格，保存时原样写回，避免制造无关 Git Diff。
- **AST 往返保真**：启用 Milkdown 的 `preserveSourceCtx = true`，独立维护 YAML Frontmatter（`remark-frontmatter`）、数学公式（`remark-math`）与原始 HTML 块节点。
- **自写入防抖护栏（`SelfWriteGuard`）**：Rust 后端记录刚写入的路径与时间窗，文件系统监听器（`notify-debouncer-mini`）自动忽略编辑器自身的保存事件，同时准确捕获外部程序对当前文件的修改并弹出冲突提示。
- **中文输入法（IME）兼容**：自定义输入规则均检测 `view.composing` 状态（`imeSafeRules.ts`），确保拼音组合上屏期间不误触 Markdown 语法转换。

### 4. 性能与按需拆包策略

为保持 `< 500 ms` 冷启动与长文档流畅度：

- 重型依赖全部动态按需加载：
  - **KaTeX**（`katexLoader.ts`）仅在文档出现公式时加载。
  - **Mermaid 13**（`mermaidLoader.ts`）保留原生按图表类型分包的动态导入。
  - **CodeMirror 6** 及各语言语法高亮包（`cmCodeBlockLoader.ts`、`SourceEditor.tsx`）仅在切换源码模式或命中对应语言代码块时加载。
- **长文档保护**：
  - 代码块与 Mermaid 预览区应用 `content-visibility: auto`，大幅降低离屏重排开销。
  - 大纲提取采用 150ms 节流；文档超过 50 KB 时字数与行数统计自动切换为 160ms 节流。
  - 超过 10,000 行的超大文件自动弹出提示，支持一键切换至 CodeMirror 6 源码模式流畅编辑。
  - 工作区文件树采用定高（`28px`）虚拟列表渲染。

## 目录结构

```text
Taut/
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug 与功能建议模板
│   └── workflows/
│       ├── ci.yml              # 三端 CI（前端校验 + Rust fmt/clippy/test/build）
│       └── release.yml         # 标签触发的跨平台安装包自动构建发布
├── guides/                     # 开源社区文档（中英双语）
├── src/
│   ├── components/
│   │   ├── editor/             # WysiwygEditor、SourceEditor、EditorContainer、FindReplaceBar、Milkdown 插件
│   │   ├── settings/           # 偏好设置弹窗（常规、外观、图片、导出、快捷键）
│   │   ├── sidebar/            # 可折叠侧边栏（FileTree、Outline、SearchPanel）
│   │   ├── statusbar/          # 模式切换、字数统计、专注/打字机模式开关
│   │   └── titlebar/           # Win/Linux 自定义无边框标题栏与 macOS 顶部栏
│   ├── i18n/                   # 零依赖强类型多语言体系（en、zh-CN）
│   ├── services/               # Tauri IPC 封装、文档/导出动作、主题管理、跨平台图片 URL
│   ├── stores/                 # Zustand 状态库（editorStore、workspaceStore、settingsStore）
│   ├── themes/                 # 内置主题（taut-light、taut-dark、newsprint）与 print.css
│   └── utils/                  # 文件树工具、大纲提取器、查找替换引擎
├── src-tauri/
│   ├── capabilities/           # Tauri 2.0 最小权限能力配置
│   └── src/
│       ├── commands/           # fs_ops、workspace_ops、image_ops、theme_ops、search_ops、export_ops
│       ├── lib.rs              # 应用入口、插件注册、单实例与 OS 文件关联
│       ├── menu.rs             # macOS 双语原生菜单与事件分发
│       ├── protocol.rs         # 异步 taut-img:// 自定义协议处理器
│       ├── state.rs            # AuthorizedPaths、资源根目录、SelfWriteGuard、待打开文件队列
│       ├── watcher.rs          # 防抖文件系统监听器
│       └── window.rs           # 异步多窗口创建与平台检测
└── tests/                      # Vitest 单元测试、Markdown 往返测试与性能基准测试
```
