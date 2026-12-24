<p align="center">
  <a href="THEMES.md">English</a> | <strong>简体中文</strong>
</p>

# 自定义主题编写指南

Taut 内置三套 Typora 质感主题，并支持将自定义 `.css` 文件直接放入本地配置目录实现无限外观扩展。

## 内置主题

| 主题 ID      | 名称      | 风格说明                             |
| :----------- | :-------- | :----------------------------------- |
| `taut-light` | Taut 浅色 | 干净通透的浅色画布与无衬线排版       |
| `taut-dark`  | Taut 深色 | 低眩光深色画布与柔和的语法高亮对比度 |
| `newsprint`  | 报刊衬线  | 暖纸色调画布配经典衬线阅读排版       |

## 安装自定义主题

1. 打开 **偏好设置**（Windows/Linux 按 `Ctrl+,`，macOS 按 `⌘+,`）。
2. 切换到 **外观（Appearance）** → **自定义主题（Custom Themes）**。
3. 点击 **打开主题目录**，系统会自动打开 `<app_config_dir>/themes/` 文件夹。
4. 将任意 `.css` 主题文件放入该目录，并在偏好设置中点击刷新按钮。
5. 点击选中新主题即可即时生效（配置会自动持久化并跨窗口同步）。

### 指定主题显示名称

在 CSS 文件前 12 行内添加可选的 `@name:` 注释，即可自定义偏好设置中展示的主题名称：

```css
/* @name: Solarized 暖纸 */
```

若未填写，Taut 会根据文件名自动生成显示名称（例如 `midnight-ink.css` → `Midnight Ink`）。

## CSS 变量规范（`--taut-*`）

自定义主题会覆盖注入到基础排版样式之上，你可以在 `:root` 中按需覆写以下任意 `--taut-*` 变量：

### 背景、表面与边框

| 变量名                      | 作用说明                         | 默认值（`taut-light`）   |
| :-------------------------- | :------------------------------- | :----------------------- |
| `--taut-bg`                 | 主编辑区与窗口主背景色           | `#ffffff`                |
| `--taut-bg-subtle`          | 侧边栏、标题栏、表头与卡片浅底色 | `#f8f9fb`                |
| `--taut-bg-hover`           | 按钮与文件树条目悬停高亮背景     | `rgba(15, 23, 42, 0.06)` |
| `--taut-border`             | 分割线、输入框与表格边框色       | `#e5e8ee`                |
| `--taut-code-bg`            | 行内代码与代码块底色             | `#f3f5f8`                |
| `--taut-frontmatter-bg`     | YAML Frontmatter 区域背景色      | `#f8fafc`                |
| `--taut-frontmatter-border` | YAML Frontmatter 虚线边框色      | `#e2e8f0`                |
| `--taut-blockquote-border`  | 引用块左侧竖条颜色               | `#d0d7de`                |

### 文字、字体与强调色

| 变量名                    | 作用说明                                     | 默认值（`taut-light`）                              |
| :------------------------ | :------------------------------------------- | :-------------------------------------------------- |
| `--taut-text`             | 正文主文字颜色                               | `#1f2328`                                           |
| `--taut-text-muted`       | 辅助标签、说明与引用文字颜色                 | `#656d76`                                           |
| `--taut-heading`          | 各级标题（`h1`–`h4`）文字颜色                | `#111827`                                           |
| `--taut-accent`           | 链接、焦点边框、光标与主强调色               | `#2563eb`                                           |
| `--taut-font-sans`        | 正文与界面字体栈                             | 系统无衬线 + 中文字体回退                           |
| `--taut-font-mono`        | 代码块与源码模式等宽字体栈                   | `JetBrains Mono`, `Cascadia Code`, `Fira Code`, ... |
| `--taut-editor-font-size` | 正文基准字号（也可在偏好设置滑块实时调节）   | `16px`                                              |
| `--taut-editor-max-width` | 居中写作栏最大宽度（也可在偏好设置滑块调节） | `780px`                                             |

### 代码语法高亮（CodeMirror 6）

| 变量名               | 语法类别                 | 默认值（`taut-light`） |
| :------------------- | :----------------------- | :--------------------- |
| `--taut-syn-keyword` | 关键字、流程控制、运算符 | `#cf222e`              |
| `--taut-syn-fn`      | 函数与方法名             | `#8250df`              |
| `--taut-syn-const`   | 数字、布尔值与常量       | `#0550ae`              |
| `--taut-syn-type`    | 类型、类与接口           | `#0550ae`              |
| `--taut-syn-string`  | 字符串字面量             | `#0a3069`              |
| `--taut-syn-comment` | 注释                     | `#6e7781`              |

> **深色主题提示**：建议在 `:root` 中加入 `color-scheme: dark;`，使原生滚动条与表单控件同步适配深色外观。

## 起步模板示例

将以下内容保存为 `solarized-warm.css` 并放入 Taut 的 `themes/` 目录即可体验：

```css
/* @name: Solarized Warm */

:root {
  --taut-bg: #fdf6e3;
  --taut-bg-subtle: #eee8d5;
  --taut-bg-hover: rgba(101, 123, 131, 0.12);
  --taut-border: #dcd5c1;
  --taut-text: #586e75;
  --taut-text-muted: #839496;
  --taut-heading: #073642;
  --taut-accent: #268bd2;
  --taut-code-bg: #f3ecda;
  --taut-frontmatter-bg: #f5eedb;
  --taut-frontmatter-border: #d5ceb9;
  --taut-blockquote-border: #2aa198;
  --taut-syn-keyword: #859900;
  --taut-syn-fn: #268bd2;
  --taut-syn-const: #d33682;
  --taut-syn-type: #b58900;
  --taut-syn-string: #2aa198;
  --taut-syn-comment: #93a1a1;
  color-scheme: light;
}

.taut-editor .ProseMirror h1 {
  border-bottom-width: 2px;
}
```

## 打印与 HTML 导出兼容性

- **自包含 HTML 导出**会自动内嵌当前生效主题的 CSS 规则，导出后的 `.html` 外观与编辑器内保持一致。
- **打印 / 导出 PDF** 会加载 [src/themes/print.css](../src/themes/print.css) 内的 `@media print` 规则，自动隐藏菜单与侧边栏，并对代码块、表格、公式与 Mermaid 图表防跨页截断。除非有特殊排版需求，建议自定义主题不要覆写 `@media print` 的显隐规则。
