<p align="center">
  <a href="CONTRIBUTING.md">English</a> | <strong>简体中文</strong>
</p>

# 参与贡献（Contributing to Taut）

非常感谢你对 **Taut** 开源项目的关注与支持！

在开始编码前，推荐先浏览以下文档：

- [架构与安全设计](guides/ARCHITECTURE.zh-CN.md)
- [自定义主题编写规范](guides/THEMES.zh-CN.md)
- [快捷键一览](guides/SHORTCUTS.zh-CN.md)

## 本地开发环境搭建

1. 安装基础环境：Node.js 22+、`pnpm`、Rust stable 工具链（含 `rustfmt` 与 `clippy`）以及对应操作系统的 Tauri 2.0 构建依赖。
2. 克隆仓库并启动开发模式：

   ```bash
   pnpm install
   pnpm tauri dev
   ```

## 适合新手的贡献方向

- **自定义主题**：参照 [自定义主题编写规范](guides/THEMES.zh-CN.md) 贡献主题样式。
- **多语言翻译**：在 `src/i18n/locales/` 新增语言模块（TypeScript 会自动对照 `en.ts` 校验翻译键完整性）。
- **Markdown 往返测试**：在 `tests/` 下补充边缘 Markdown 样例，保障最小化 Diff 序列化不回归。

## 代码与安全规范

- **前端**：严格遵循 TypeScript Strict Mode、ESLint（`pnpm lint`）与 Prettier（`pnpm format:check`）。
- **后端（Rust）**：提交前须通过 `cargo fmt --all -- --check` 与 `cargo clippy --all-targets -- -D warnings`。
- **安全红线**：严禁向前端开放原始文件系统（`plugin-fs`）或不受限命令执行（`plugin-shell`）权限。所有磁盘 I/O 必须经由 Rust 命令实现并接受 `AuthorizedPaths` 白名单校验。
- **Markdown 往返一致性**：修改 Milkdown 解析器或序列化逻辑时，必须在 `tests/` 中补充对应回归测试。
- **提交规范**：遵循 [Conventional Commits](https://www.conventionalcommits.org/)（如 `feat(...)`、`fix(...)`、`docs(...)`、`refactor(...)`、`test(...)`、`chore(...)`）。

## 提交 PR 前本地校验

```bash
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test:coverage
pnpm build
pnpm check:bundle
pnpm test:e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --all -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

## 开源协议说明

向 Taut 提交代码即表示你同意你的贡献遵循本项目的 MIT 与 Apache-2.0 双开源协议发布。
