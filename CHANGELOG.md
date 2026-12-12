# Changelog

TallyStore 遵循 [Semantic Versioning](https://semver.org/spec/v2.0.0.html)。
仓库：https://github.com/unitseek/TallyStore
支持窗口与响应时效：见 [docs/ISSUE-TRIAGE.md](docs/ISSUE-TRIAGE.md)。

## [Unreleased]

## [0.2.1] - 2026-12-12

### Changed

- 文档：README 重构——新增目录与三段式版面，章节顺序调整为「示例前移、采用等级后移」，三步接入标题自带
  文件位置，文档索引按入门 / 参考 / 深入 / 工程分组。
- 文档：README「采用等级」精简——S1 独立可嵌入只保留适用 / 不适用场景，不再展开 Java 宿主表述。

### Fixed

- 文档：README 修正持久化示例变量名（`store.use` → `counter.use`）、「三步接入」与可选第四步的矛盾、
  敏感字段说明的残留损伤（原「（ 拦截）」），并按当前导出面更正能力地图。

## [0.2.0] - 2026-12-12

### Breaking

- `PersistenceOptions.filter` 类型改为必填；`persistencePlugin` 不再以裸 `Plugin` 形态受类型支持
  （运行时行为不变：缺 `filter` 仍抛 `INVALID_CONFIG` / 生产期上报后禁用）。

### Added

- 文档与治理基线。
- `ErrorCode` 现作为运行时值从主入口导出（此前仅类型；F-3 方案 A）。
- `subscribe(listener, { pinned: true })`：声明不占订阅额度、不被驱逐的订阅（插件用）。
- 构造期开发告警：初始状态含不可克隆对象（类实例、类型化数组、`Promise` 等）时指出路径。
- `scripts/check-module-docs-guard.mjs`：模块文档检查前的守卫——模块键未在 `module-docs.config.json`
  登记即 exit 2（此前 vendored 检查器静默回退 Apache-2.0 默认口径）。
- `check:boundary:fixture`：发布链复用 CI 的「违规 fixture 必须被检出」判定（检查器崩溃、未检出或
  fixture 缺失都失败）。
- 产物可达性门禁：`build-weapp` 写出产物后从发布入口沿 `require` 做可达性检查，存在入口不可达的模块
  即构建失败（`scripts/lib/dist-graph.mjs`）。
- `prepublishOnly` 补齐 CI 的门禁集合：`check-docs-version` / `check-docs-examples`、
  `check:boundary:fixture`、`pnpm audit --audit-level high`、`sbom`。
- 门禁脚本自身的用例：coverage-manifest、dual-renderer smoke、docs-lint、sync-wiki、模块文档守卫、
  分包边界包装脚本与产物可达性（`tests/unit/tools/`）。

### Changed

- 订阅上限 `maxSubscribers` 只统计非 `pinned` 订阅；`pinned: true` 的订阅不占额度、永远不被驱逐
  （内置插件的订阅已声明 `pinned`）。
- 文档化 `$reset()` 的已知限制：不可克隆对象与初始源共享同一实例，重置不会还原它们的修改。
- 绑定期映射键取值失败（如 getter 在初始状态抛错）改为单键隔离：跳过该键、经 `onError('mapping')`
  上报，不再让整页 / 整 App 的绑定回滚。
- CI 与 Docs Check 工作流在 `develop` 直推时也运行（此前仅 `main` 与 PR）。
- `coverage-manifest` 的核心模块清单移到 `scripts/core-coverage-exceptions.json` 的 `coreModules` 字段
  （单一真源），并支持 `--coverage-dir` / `--exceptions` / `--output`。
- `dual-renderer-smoke`：WebView 与 Skyline 两组都必须有检查项（0/0 不再判通过），支持
  `--stdout-file` / `--output`。
- `docs-lint`：畸形链接（无法解码）记 ERROR 而非崩溃；越出仓库根的链接记 ERROR（AGENTS.md 的两条
  governance 跨仓链接豁免）；ERROR 行改走 stderr。
- `sync-wiki`：0 个公开页面时 exit 1（`--allow-empty` 显式放行），不再把空镜像推上 wiki。
- 集成层内部模块按职责拆分（`mapping` / `mapper` / `host` / `delivery`），删除
  `src/integrations/utils.ts` 与死 barrel `src/core/store/index.ts`；纯类型模块 `types.ts` 不再产出运行时文件。
- 示例工程不再提交预构建的 `miniprogram_npm`：改由微信开发者工具「构建 npm」从 `node_modules`
  生成（新增 `examples/miniprogram/package.json`；删除手工同步脚本与 `examples:sync` / 镜像漂移门禁）。
- 体积门禁硬预算 120KB → 128KB（三批修复后余量不足 1KB）：基线 raw 121,792B 不变，余量恢复
  到约 9.1KB；`scripts/size-baseline.json` 的增长容差说明同步改为「两项同时超出才阻断」。

### Fixed

- `this.state` 写入在 dispatch 同步事务之外（`await` 续段、回调式续段）不再调度通知的问题：
  现在与 `this.setState` 同口径即时通知（F-2 方案 A）。
- `$patch` 就地深合并时，引用同一对象的其它顶层键未标脏（集成层按脏键过滤会漏 `setData`）。
- action 内 `this.state` 的等值写入（`Object.is` 相同）、删除不存在的键、`Map.set` 同键同值、
  `Set.add` 已存在成员不再被计为变更：`notify.onlyOnChange` 与脏键过滤不再被误触发。
- destroy 之后在途异步 action 仍可用 `this.state` 静默写入的问题：现在与 `setState` 同口径抛错且不落地。
- `ACTION_EXECUTION_ERROR` 的 `context` 不再携带 action 原始实参（改为 `argsCount`）；敏感键的非法直写
  错误消息不再回显原值。
- persistence 在默认同步通知下恢复发生迁移 / 补版本信封后不再立即写回：现在安装完成后立即
  把升级后的信封写回存储，不依赖下一次状态变更。
- metrics 计数器的作用域从插件工厂移到 `install`：同一插件实例装到多个 Store 时不再跨 Store 累加。
- 三端集成写成单对象 `withPageStore({ store, ... })` 时现在在装饰期抛带两参数提示的 `TypeError`
  （此前是 `store.getState is not a function`）；同步更正 skill 文档与 API.md 的表述。
- 监听器（含同步模式的映射更新器）抛错经 `onError` 上报时现在带 `source='notify'`；API.md 的 source
  枚举补全 `'subscribe'` / `'restore'` 与钩子名。
- `notify.async` 下监听器内无条件写入不再形成无界微任务循环：最多连续 8 轮，超出经
  `onError('notify')` 上报并丢弃该轮。
- `Store` 类签名的 `subscribe` 补上 `pinned` 选项（此前只有 `Store` 接口签名有，`createStore`
  返回的类类型不接受该选项；由新增的发布声明消费者视角类型检查发现）。
- 类型化数组的 mutator（`set` / `fill` / `sort` / `reverse` / `copyWithin`）纳入状态保护：此前经方法调用可静默改写裸状态。
- 浅保护下根为类实例 / 类型化数组时方法未绑定原始接收者（`#private` / 内部槽位访问抛 `TypeError`）：现在与深保护同口径。
- 状态保护层与脏跟踪层共用代理注册表：任一层产出的代理写进另一层管辖的容器时都会被解包成原始对象
  （此前跨层写入会把代理落进裸状态；经 `setState` 落库的脏跟踪代理现在读出的是保护代理）。
- 覆盖率例外清单中 5 条「防御性」分支实际可覆盖，已补用例并删除豁免（18 → 13 条）。

## [0.1.0] - 2026-10-28

首个正式版本：面向原生微信小程序的状态管理库，零运行时依赖，发布产物为 `dist-weapp/`
（微信「构建 npm」可直接消费的 CJS）与 `types/`。

### 状态管理

- `createStore` / `Store`：`getState` / `setState` / `$patch` / `$replaceState` /
  `$snapshot` / `$restore` / `dispatch` / `getter` / `subscribe` / `use` / `batch` /
  `startBatch` / `endBatch` / `destroy` / `$reset`。
- 显式写入口与状态保护代理；开发期非法直写拦截，生产期可配置降级并统一经 `onError` 上报。
- Action 同步/异步执行、直接调用与 `dispatch` 语义一致；Getters 无缓存、错误码可判别。
- 只读订阅零拷贝；可写订阅按份克隆；`notify.clone` / `onlyOnChange` / `async`；
  脏键查询、订阅上限与驱逐策略。
- 批量写入、快照/恢复（深克隆 + 冻结 + 体积上限）、身份切换状态重置。
- `defineStores` 模块注册、循环依赖检测、`resetAll`。

### 小程序集成

- `withPageStore` / `withComponentStore` / `withAppStore`；`mapState` /
  `mapGetters` / `mapActions`；生命周期自动解绑与泄漏告警。
- 渲染器无关调度：WebView 逐次、Skyline 同 tick 合并；前后台更新策略可配置。
- 字段级脏键过滤、`setData` 载荷守卫与拆分建议、运行期不可序列化值拦截。
- 分包边界检查、渐进迁移支持；宿主 `data` / `properties` / `methods` 冲突处理。

### 插件与数据

- `persistencePlugin` + `WxStorageBackend`：必须显式 `filter` 白名单，默认不落盘；
  版本迁移、配额告警、恢复延迟/关闭、卸载补写。
- `loggerPlugin`：开发期结构化日志（脱敏、可开关），reset/hostWrite 归因。
- `metricsPlugin`：通知/宿主写入/action/错误/订阅指标，单次与累计载荷、Action→宿主归因，
  sink 可注入、采样可配置、事件 schema 运行时校验。
- `createRaceGuard`：请求序号/最新判定/取消，结果级取消不等于网络中断。

### 安全与质量

- 敏感键清单、递归落盘审计（命中拒绝整次落盘）、日志深度脱敏、隐私 API 扫描。
- 错误码体系、错误隔离、开发期校验与生产降级、可观测错误通道。
- 类型契约、API 稳定性分级、契约测试、类型测试、覆盖率与体积/性能门禁。
- SBOM、许可证白名单、可复现构建、发布 manifest（tarball sha256）与 provenance 发布流程。
- 文档：API/GUIDE/ARCHITECTURE/COMPATIBILITY/PERFORMANCE/MIGRATION/RELEASE/SECURITY/
  TEAM-RULES/ISSUE-TRIAGE；示例工程与宿主模拟 e2e。

### 已知边界

- 仅支持原生微信小程序；存储为明文，库不提供加密、权限控制或服务端鉴权。
- 受限路径增量更新（path patch）不在本版本范围，后续版本按需评估。
