<p align="center">
  <a href="ARCHITECTURE.md">English</a> | <strong>简体中文</strong>
</p>

# Taut 架构与安全设计

本文档介绍 Taut 的系统架构、最小权限安全模型、Markdown 往返一致性保障以及大文档性能优化策略。

## 系统总览

Taut 采用 **Tauri 2.0** 多窗口原生桌面架构：前端基于 **React 19 + TypeScript** 负责渲染与交互，后端基于 **Rust** 统一接管磁盘读写、多窗口独立文件监听、工作区多线程搜索、本地图片协议代理以及外部转换工具调用。

```mermaid
flowchart TB
  subgraph Frontend["前端（WebView — React 19 + TypeScript）"]
    UI["极简桌面界面\n菜单栏与标题栏 · 侧边栏（文件 / 大纲 / 搜索）· 悬浮表格工具栏 · 右键菜单"]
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
    Auth["AppState\nAuthorizedPaths · 只读 asset_roots · SelfWriteGuard · PendingOpenFiles"]
    FS["fs_ops & workspace_ops\n同目录原子写入 (spawn_blocking) · BOM/CRLF 保留 · 回收站删除"]
    Watch["WatcherManager\n按窗口隔离 notify-debouncer-mini (300ms)"]
    Search["search_ops\nignore + regex 多线程扫描（16MB 上限）"]
    Media["image_ops & protocol\n相对路径图片落盘（20MB 上限）· 安全 MIME/SVG 代理"]
    Export["export_ops & theme_ops\n自包含 HTML · Pandoc 白名单 · 自定义 CSS 主题"]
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

### 1. 轻量多标签页与原生多窗口融合模型

- 支持单窗口轻量多标签页（仅打开 1 篇文档时自动隐藏标签栏保持零干扰，打开多篇时支持 `Ctrl+N`、`Ctrl+W`、`Ctrl+Shift+T`、`Ctrl+Tab` 与拖拽排序），每个标签页拥有独立的串行保存链与外部修改冲突状态，关窗与自动更新重启前统一保护全部脏标签页。
- 同时保留系统原生多窗口能力（`open_new_window`）并集成 `tauri-plugin-single-instance`。外部双击或命令行传入 `.md` 文件时（自动基于调用方工作目录解析相对路径）智能路由至当前聚焦窗口；若所有窗口均已关闭（例如 macOS 常驻后台），则自动异步创建新窗口打开目标文档。
- **按窗口隔离的 LRU 文件监听器**：`WatcherManager` 使用 `HashMap<window_label, ActiveWatcher>` 为每个窗口维护独立监听器，对多目录独立文件采用有序 LRU 淘汰与关闭标签主动 `unwatch` 回收机制，并在切标签/窗口聚焦时校验 `mtimeMs` 兜底，窗口销毁时自动注销清理。
- **Windows WebView2 死锁规避**：所有动态创建 `WebviewWindow` 的命令（`open_new_window`）均声明为 `async fn`（菜单与系统打开回调通过 `tauri::async_runtime::spawn` 派发），避免同步阻塞 Win32 UI 线程导致 WebView2 初始化卡死；同时 `tauri-plugin-window-state` 仅跟踪 `"main"` 窗口状态。

### 2. 最小权限安全架构

打开来自网络或他人的不可信 `.md` 文件时，必须确保不会造成任意文件读写或命令执行风险：

- **禁用高危通用插件**：刻意不引入 `tauri-plugin-fs` 与 `tauri-plugin-shell`。[src-tauri/capabilities/default.json](../src-tauri/capabilities/default.json) 中仅授予窗口控制、原生文件对话框、系统打开器、设置存储与窗口状态权限。
- **Rust 侧 `AuthorizedPaths` 白名单与 `asset_roots` 解耦**：所有文件、窗口与工作区命令均在 Rust 后端校验规范化路径（canonical path）是否落在用户显式授权范围内，严格拦截路径穿越（`..`）与符号链接越权。只读图片资源目录（`asset_roots`）与文档读写授权域彻底解耦，确保加载同级图片目录绝不会把读写权限扩大到同目录其他文件。
- **外部工具受限调用**：`export_ops.rs` 对自定义 Pandoc 路径进行严格校验，仅允许文件名精确为 `pandoc` 或 `pandoc.exe` 的可执行文件，杜绝任意程序执行风险。
- **内存与导出安全护栏**：
  - `read_markdown` 前置 `32 MB` 单文档上限，图片粘贴在前端与 Rust `save_pasted_image` 双向执行 `20 MB` 载荷上限校验。
  - 独立 HTML 导出时对自定义主题 CSS 中的 `</style` 闭合标签执行转义（`escape_style_content`），防止提前闭合 `<style>` 引发脚本注入。
  - `fs_ops`、`image_ops` 与 `export_ops` 中的阻塞磁盘 I/O 统一通过 `tokio::task::spawn_blocking` 调度，保持异步运行时响应流畅。
- **内容安全渲染**：
  - 原始 HTML 节点经 **DOMPurify** 严格消毒后渲染（`src/components/editor/milkdown/rawHtmlView.ts`）。
  - **Mermaid** 强制启用 `securityLevel: "strict"`。
  - **KaTeX** 强制启用 `trust: false`。
  - [src-tauri/tauri.conf.json](../src-tauri/tauri.conf.json) 中配置严格 CSP，阻断内联脚本与外部未授权脚本。
- **异步 `taut-img` 图片协议**：相对路径本地图片仅在 DOM 渲染层通过 `src/services/asset-url.ts` 映射（Windows WebView2 映射为 `http://taut-img.localhost/`，macOS/Linux 映射为 `taut-img://localhost/`），绝不污染 `.md` 源码中的相对路径。Rust 侧异步读取字节并执行路径白名单校验、MIME 类型白名单检查，对 SVG 响应附加 `Content-Security-Policy: sandbox`。

### 3. 本地优先与最小化 Diff 往返

Taut 将磁盘上的标准 `.md` 文件视为唯一数据源：

- **同目录原子写入与只读保护**：`save_markdown` 写入前显式拒绝只读目标文件，在目标文件**同目录**下创建 `tempfile::NamedTempFile`（规避跨磁盘分区 `rename` 失败），并在 Windows 杀毒软件或云盘短暂占锁时执行退避重试后原子替换。
- **编码与换行符保真**：打开文件时自动检测 UTF-8 BOM 与 `LF`/`CRLF` 换行风格，保存时原样写回，避免制造无关 Git Diff。
- **AST 往返保真**：启用 Milkdown 的 `preserveSourceCtx = true`，独立维护 YAML Frontmatter（`remark-frontmatter`）、数学公式（`remark-math`）、GFM 任务列表复选框与原始 HTML 块节点。
- **自写入防抖护栏（`SelfWriteGuard`）与自动保存冲突保护**：Rust 后端记录刚写入的路径与时间窗，文件系统监听器（`notify-debouncer-mini`，300ms）自动忽略编辑器自身的保存事件，同时准确捕获外部程序对当前文件的修改并弹出冲突提示。冲突横幅未处理期间，前端自动保存会自动暂停，防止覆盖外部修改。
- **中文输入法（IME）兼容**：自定义输入规则均检测 `view.composing` 状态（`imeSafeRules.ts`），确保拼音组合上屏期间不误触 Markdown 语法转换。

### 4. 性能与按需拆包策略

为保持 `< 500 ms` 冷启动与大文档流畅度：

- 重型依赖全部动态按需加载：
  - **KaTeX**（`katexLoader.ts`）仅在文档出现公式时加载。
  - **Mermaid 13**（`mermaidLoader.ts`）保留原生按图表类型分包的动态导入，并监听 `taut:theme-changed` 事件随浅/深主题实时重绘。
  - **CodeMirror 6** 及各语言语法高亮包（`cmCodeBlockLoader.ts`、`SourceEditor.tsx`）仅在切换源码模式或命中对应语言代码块时加载。
- **大文档与大工作区保护**：
  - 超过 `10,000` 行或 `≥ 512 KB` 的超大文件自动以 **CodeMirror 6 源码模式** 打开，避免阻塞所见即所得 DOM。
  - 采用零内存分配单遍扫描字数/行数统计（`countWords`、`countLines`），文档超过 `50 KB` 自动启用 `160ms` 节流更新。
  - **文件树** 与 **文档大纲** 均采用定高（`28px`）虚拟列表渲染。
  - 页内查找替换在关闭时零开销跳过索引，查询内置 `120ms` 防抖并将展示上限优雅截断在 `10,000+`。
  - Rust 工作区全文搜索强制 `16 MB` 单文件上限、命中上限提前终止及超长行居中片段截取；目录扫描剔除逐文件 `canonicalize` 系统调用并设置深度与节点数保护上限。
  - 代码块与 Mermaid 预览区应用 `content-visibility: auto`，大幅降低离屏重排开销。

## 目录结构

```text
Taut/
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug 与功能建议模板
│   └── workflows/
│       ├── ci.yml              # 三端 CI（前端校验 + Rust fmt/clippy/test/build）
│       └── release.yml         # 标签触发的跨平台安装包自动构建发布
├── assets/
│   └── screenshots/            # 中英双语实机界面截图（用于 README 展示）
├── guides/                     # 开源社区文档（中英双语）
├── src/
│   ├── components/
│   │   ├── editor/             # WysiwygEditor、SourceEditor、EditorContainer、FindReplaceBar、
│   │   │                       # EditorContextMenu、TableToolbar、InsertDialog、Milkdown 插件
│   │   ├── settings/           # 偏好设置弹窗（常规、外观、图片、导出、快捷键）
│   │   ├── sidebar/            # 可折叠侧边栏（FileTree、Outline、SearchPanel）
│   │   ├── statusbar/          # 模式切换、字数统计、专注/打字机模式开关
│   │   └── titlebar/           # Win/Linux 自定义无边框标题栏与经典菜单栏、macOS 顶部栏
│   ├── i18n/                   # 零依赖强类型多语言体系（en、zh-CN）
│   ├── services/               # Tauri IPC 封装、文档/导出动作、主题管理、跨平台图片 URL
│   ├── stores/                 # Zustand 状态库（editorStore、workspaceStore、settingsStore）
│   ├── themes/                 # 内置主题（taut-light、taut-dark、newsprint）与 print.css
│   └── utils/                  # 文件树工具、大纲提取器、查找替换引擎
├── src-tauri/
│   ├── capabilities/           # Tauri 2.0 最小权限能力配置
│   └── src/
│       ├── commands/           # fs_ops、workspace_ops、image_ops、theme_ops、search_ops、export_ops
│       ├── lib.rs              # 应用入口、插件注册、单实例与多窗口外部文件打开路由
│       ├── menu.rs             # macOS 双语原生菜单与事件分发
│       ├── protocol.rs         # 异步 taut-img:// 自定义协议处理器
│       ├── state.rs            # AuthorizedPaths、只读 asset_roots、SelfWriteGuard、待打开文件队列
│       ├── watcher.rs          # 按窗口隔离的防抖文件系统监听器管理
│       └── window.rs           # 异步多窗口创建、销毁监听清理与平台检测
└── tests/                      # Vitest 单元测试、Markdown 往返测试与性能基准测试
```
