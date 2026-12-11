# TallyStore 项目协作说明

> 本文件是 TallyStore 仓库的 Agent 与贡献者入口。TallyStore 是独立 **MIT** 仓库，与 UnitSeek 主仓库的 Apache-2.0 模块许可证不同，许可证以本仓库 `LICENSE` 为准。

## 1. 项目定位

TallyStore 是只面向原生微信小程序的状态管理库：零运行时依赖、类型完备、行为可预测。当前版本 v0.2.0，发布包为 `@unitseek/tallystore`。

## 2. 许可证

- 本项目使用 **MIT**（见 [LICENSE](LICENSE)）；以 LICENSE 为许可依据。
- 源文件**不强制**逐文件版权头；如确需添加，必须使用 MIT 文本，**禁止写入 Apache-2.0 许可证头**。
- 不适用 UnitSeek 的 Apache-2.0 许可证头门禁；`tools/check-license-headers.mjs` 会自动跳过非 Apache 仓库。

## 3. 代码与文档规范

- TypeScript/TSDoc 注释使用简体中文（技术缩写、代码标识符保留英文）；公开 API 必须有 TSDoc；规范见 [code-documentation.md](../governance/docs/standards/code-documentation.md)。
- 文档分类、命名与写作规则见 [documentation.md](../governance/docs/standards/documentation.md)；README 首句符合模板。
- 测试代码不强制 Javadoc/TSDoc，但复杂测试意图必须有注释。

## 4. 常用命令

| 目的          | 命令                                                                 |
| ------------- | -------------------------------------------------------------------- |
| 安装依赖      | `pnpm install`                                                       |
| 源码类型检查  | `pnpm run typecheck`                                                 |
| 测试类型检查  | `pnpm run typecheck:tests`                                           |
| 单元/行为测试 | `pnpm test`                                                          |
| 覆盖率测试    | `pnpm run test:coverage`                                             |
| 格式检查      | `pnpm run format:check`                                              |
| 模块文档检查  | `node ../governance/tools/check-module-docs.mjs --module TallyStore` |
| 构建产物      | `pnpm run build`                                                     |

## 5. 提交前检查

- [ ] `pnpm run format:check` 通过；
- [ ] `pnpm run typecheck` 与 `pnpm run typecheck:tests` 通过；
- [ ] `pnpm test` 通过；
- [ ] 未提交 `node_modules/`、`dist-weapp/`、`coverage/`、`types/` 等生成物；
- [ ] 未修改 `LICENSE`，未新增 Apache-2.0 许可证头。

## 6. 分支与发布

- 主开发分支为 `develop`；发布相关说明见 [CONTRIBUTING.md](CONTRIBUTING.md) 与 [docs/versions/](docs/versions/)。
- 发布前运行 `prepublishOnly` 中的完整检查链（见 [package.json](package.json)）。

## 需求流程

- 需求先按 governance/docs/standards/requirements-process.md 完成 R0–R4，PRD Accepted 后进入 Spec/Plan；
- TallyStore 为 MIT/TypeScript 项目，不强制 RFC/Spec 模板，但 PRD 与验收标准必须评审。
