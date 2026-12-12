# v0.2 文档入口

- 版本：`0.2.1`（**当前版本**，唯一标记见 [`../current.json`](../current.json)）
- 对应 Git tag：**`v0.2.1`**（本 minor 已发布 `v0.2.0`、`v0.2.1`）
- 全文快照：旧版文档不复制进仓库，**以 Git tag 快照为唯一全文来源**。可通过
  https://github.com/unitseek/tallystore/tree/v0.2.1/docs 访问该版本的完整文档。
  下列入口指向当前主干；如主干已先行演进，以 tag 快照为准。

## 文档入口

| 文档                                    | 说明                        |
| --------------------------------------- | --------------------------- |
| [GUIDE](../../GUIDE.md)                 | 概念、完整用法与常见问题    |
| [API](../../API.md)                     | 入口、签名与默认值          |
| [COMPATIBILITY](../../COMPATIBILITY.md) | 支持矩阵、渲染器与生产判定  |
| [PERFORMANCE](../../PERFORMANCE.md)     | 使用侧成本模型与可调开关    |
| [RECIPES](../../RECIPES.md)             | 可直接复制的常见场景配方    |
| [ARCHITECTURE](../../ARCHITECTURE.md)   | 分层、依赖方向与设计取舍    |
| [MIGRATION](../../MIGRATION.md)         | globalData → Store 迁移指南 |

## 变更

- **0.2.1（2026-12-12）**：文档补丁——README 重构与版面调整、采用等级措辞精简；无运行时 / API / 构建产物变化。
- **破坏性变更（类型层）**：`PersistenceOptions.filter` 改为必填；`persistencePlugin` 只保留工厂
  形态的类型签名（运行时行为不变：缺 `filter` 仍抛 `INVALID_CONFIG` / 生产期上报后禁用）。
- **新增**：`subscribe(..., { pinned })`（不占订阅额度、不被驱逐）；`ErrorCode` 运行时导出；
  初始状态含不可克隆对象的构造期告警；类型化数组 mutator 纳入状态保护；发布声明的消费者视角类型检查。
- **修复**：`this.state` 在 dispatch 之外写入不通知、`$patch` 别名键漏标脏、等值写入误报、
  destroy 后在途异步 action 仍可写、`ACTION_EXECUTION_ERROR` 回显原值与敏感键、持久化迁移后未立即写回、
  metrics 跨 Store 累加、监听器异常 source、异步通知链无界、getter 绑定期整页回滚、单对象集成形态文案等
  （逐条见 [CHANGELOG](../../../CHANGELOG.md) `[0.2.0]`）。

## 迁移

- 持久化配置补显式白名单：`persistencePlugin({ key, filter: (state) => ({ count: state.count }) })`；
  仅需关闭持久化时写 `filter: false`。见 [MIGRATION](../../MIGRATION.md) 与
  [API · persistencePlugin](../../API.md)。

## 已知问题

- 需求文档 `docs/requirements/PRD.md` 仍为 v0.1.0 需求基线；0.2.0 增量的需求化条目（含体积预算
  120KB → 128KB）随下一次需求修订同步。
- 体积预算 128KB（基线 raw 121,792B，余量约 9.1KB）：后续批次需先做体积评审再增长。

## 支持窗口

- 当前 minor（0.2）与上一 minor（0.1）获得修复；更早版本仅处理高危安全漏洞。
- 回滚影响面：`npm deprecate` + 发修复版；无持久化数据格式强制迁移（`filter` 变更只影响安装期配置）。
