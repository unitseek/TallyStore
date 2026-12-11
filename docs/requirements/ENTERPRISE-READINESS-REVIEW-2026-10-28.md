# TallyStore 企业级生产可行性审查报告

- 审查日期：2026-10-28
- 审查对象：`@unitseek/tallystore` v0.1.0
- 仓库状态：`main` / `cd9b91d` / tag `v0.1.0`（本地，未推送；本轮修复后 amend）
- 审查范围：代码、测试、构建产物、CI、发布流程、文档、示例、供应链
- 文档性质：临时审查文档，未纳入 Git 提交

> 结论先行：**代码级可进入受控试点（Conditional Go）**；
> **企业级正式 GA / 生产发布为 No-Go**，直到本报告 P0 项全部关闭。

## 1. 执行摘要

TallyStore 的工程基础明显高于一般小程序开源库：零运行时依赖、显式写入口、
强制持久化白名单、敏感数据审计、错误隔离、API 快照、可复现构建、SBOM、
发布 manifest、CI 覆盖率/体积/隐私/分部门禁均已在仓库内落地。

当前主要风险不在核心功能实现，而在 **发布事实证据** 与 **外部环境验证**：

1. 包尚未真正发布到 npm，也没有远端仓库、推送后的 tag、provenance 和 GitHub Release；
2. WebView/Skyline 只有 Node 宿主模拟，真实 DevTools/真机四组记录仍为 pending；
3. 性能回归基线路径/数据已失真：`bench:compare` 当前直接失败，固定硬件基准未执行；
4. LICENSE 版权署名仍为旧品牌 `Paleocraft-dev`，发布前必须修正；
5. 发布 workflow 的门禁未完全覆盖 CI 门禁（缺少边界/可复现/e2e/示例同步等强校验）。

代码本身未发现阻断级功能缺陷；测试与覆盖率足以支撑受控试点，但不能替代真实设备矩阵。

## 1.1 本轮修复进展（2026-10-28）

| 条目                       | 状态               | 说明                                                                                                                                                                    |
| -------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0-1 LICENSE 署名          | **已关闭**         | `LICENSE` 改为 `Copyright (c) 2026 UnitSeek`；全仓无 `Paleocraft` 引用                                                                                                  |
| P0-4 bench 基线路径/数据   | **路径与数据已修** | `bench:save/compare` 统一为 `bench/baseline.json`；基线重锚当前 35 文件/114,616B/54 cases；`bench:compare` 可执行，但本机共享环境仍出现 >25% 抖动，固定硬件复测仍需完成 |
| P1-1 release workflow 门禁 | **已关闭**         | 补齐 format/示例同步/e2e/smoke/boundary/publish/repro/audit；Action 已 pin SHA                                                                                          |
| P1-2 供应链硬化            | **部分关闭**       | checkout/setup-node/upload-artifact 已 pin SHA；Dependabot/CodeQL 仍待补                                                                                                |
| P0-2 真实发布/provenance   | **未关闭（外部）** | 仍无 remote/push/npm publish/GitHub Release                                                                                                                             |
| P0-3 真实设备矩阵          | **部分证据**       | DevTools × Skyline 手工运行已记录；DevTools × WebView、iOS、Android 真机仍待执行                                                                                        |

> 因此结论保持：受控试点 Conditional Go；企业 GA 仍为 No-Go（P0-2/P0-3 与固定硬件基线未闭合）。

## 2. 评分卡

| 维度           | 评级       | 结论                                                                                                 |
| -------------- | ---------- | ---------------------------------------------------------------------------------------------------- |
| 功能完整性     | A-         | Store/集成/插件/安全/重置/竞态/指标均已落地；受限路径增量更新不在本版本范围                          |
| 正确性与稳定性 | A-         | 63 suites / 1,141 tests；四维覆盖率 99.84 / 99.08 / 99.81 / 99.87；错误隔离与有界重试有测试          |
| 安全与隐私     | B          | 边界文档清晰、敏感键审计与脱敏较强；但无存储加密，stateProtection 不是安全边界，敏感判定是键名启发式 |
| 性能与体积     | B-         | raw 114,616B / 120KB，余量 8,264B；仅 Node 基准，无真机；bench 回归门禁当前不可用                    |
| 兼容性         | B-         | WebView/Skyline 宿主模拟通过；真实 DevTools/真机四组记录未完成；示例已人工确认可运行                 |
| 测试体系       | A-         | 单测/集成/契约/类型/e2e 模拟齐全；缺真实设备、模糊测试、长稳与内存剖析                               |
| CI/CD 与供应链 | B-         | CI 门禁强；部分 Actions 未 pin SHA；无 Dependabot/CodeQL；发布 workflow 门禁不完整                   |
| 文档与 API     | A-         | 文档完整、API 快照与类型测试强；LICENSE 署名需修正                                                   |
| 支持与运维     | B-         | 有分级/SLA/EOL 文档；缺少可验证的专属支持联系人与生产可观测接入证据                                  |
| 综合           | B / 条件性 | 受控试点可 Go；企业 GA 需关闭 P0                                                                     |

## 3. 已验证证据

### 3.1 测试与质量门禁

| 检查                            | 结果                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm run test:ci`              | 63 suites / 1,141 tests 全部通过                                                                        |
| 覆盖率                          | statements 99.84% / branches 99.08% / functions 99.81% / lines 99.87%                                   |
| `coverage:manifest`             | 7 个核心模块；pass=2 / exception=5 / fail=0；coverage-gap=0；例外 16 条（defensive 13 + unreachable 3） |
| `typecheck` / `typecheck:tests` | 通过                                                                                                    |
| `format:check`                  | 通过                                                                                                    |
| `check:publish`                 | 4 个运行时入口 / 4 个类型声明 / 无意外 dist                                                             |
| `check:boundary`                | 主包 11 个源文件无分包反向引用                                                                          |
| `check:privacy`                 | 37 个文件仅使用白名单内的 wx 接口                                                                       |
| `check:repro`                   | 两次构建 35 个文件 sha256 全部一致                                                                      |
| `api:report -- --check`         | 58 个导出名与快照一致                                                                                   |
| e2e（host-smoke）               | 46 项检查通过（App/Page/Component、持久化、Skyline 合并、分包/未迁移页）                                |
| dual-renderer-smoke             | WebView 41/41、Skyline 5/5（Node 宿主模拟）；真实四组记录仍 pending                                     |
| `pnpm audit --audit-level high` | 1 个 low（仅 dev 依赖 `deepmerge`，Jest 传递依赖；无运行时依赖）                                        |

### 3.2 体积与发布产物

| 项目                 | 数值                                      |
| -------------------- | ----------------------------------------- |
| dist-weapp raw       | 114,616B（111.9 KiB）                     |
| 硬预算               | 120KB = 122,880B；余量 8,264B（约 6.7%）  |
| gzip                 | 48,394B                                   |
| 核心入口闭包         | 95,517B raw / 39,378B gzip                |
| types                | 105,756B / 37 文件                        |
| npm pack             | 约 80,612B 压缩 / 236,139B 解包 / 75 文件 |
| runtime dependencies | 0                                         |

### 3.3 发布链路（本地 dry-run）

- `release:check` 通过；tarball `unitseek-tallystore-0.1.0.tgz` 生成后计算 sha256 并可随 manifest 归档；
- `sbom.cdx.json` 可生成，根组件许可证 MIT，7 个开发依赖全部 scope:excluded；
- `release.yml` 提供 `workflow_dispatch`，默认 dry-run=true；非 dry-run 使用 `npm publish --provenance` + `gh release create`；
- 但这些均为**本地/未执行**状态：无 remote、无推送、无 npm 发布、无 GitHub Release、无 provenance 产物。

## 4. 阻塞项（P0）

### P0-1（已关闭）LICENSE 署名错误

- 状态：已关闭。`LICENSE` 为 `Copyright (c) 2026 UnitSeek`；全仓无 `Paleocraft` 引用；tarball 随包携带该 LICENSE。
- 原始影响：发布 tarball 会携带错误版权归属，企业法务/采购通常一票否决。

### P0-2（未关闭，外部）无真实发布与 provenance 证据

- 证据：`git remote -v` 为空；tag `v0.1.0` 仅本地；npm 包未发布；`release:check` 只是本地 manifest 生成；
- 影响：无法证明 `@unitseek/tallystore@0.1.0` 的来源、构建提交、tarball 完整性与供应链声明；
- 修复：配置远端、推送 `main` + `v0.1.0`；运行 release workflow dry-run 后再执行真实 publish；归档 provenance/tarball sha256/GitHub Release URL。

### P0-3（部分关闭）真实 DevTools/真机矩阵未完成

- 证据：`pnpm run smoke:dual-renderer` 明确输出真实 DevTools/真机四组记录 pending；
- 现有证据只是 Node 宿主模拟（WebView 41/41、Skyline 5/5）与示例的一次人工运行（用户已确认示例可运行）；
- 影响：无法证明 iOS/Android × WebView/Skyline 四组在真实基础库、渲染器、生命周期下的行为一致；
- 修复：按 `docs/quality/dual-renderer-smoke.md` 补录四组记录，含设备/工具版本、步骤、结果；至少覆盖 Skyline 合并、后台策略、卸载解绑、持久化恢复。

### P0-4（路径/数据已修）性能回归门禁与固定硬件基线

- 状态：路径/数据已修复；固定硬件门禁仍待。
  - `bench:save` / `bench:compare` 统一为 `bench/baseline.json`；已重锚当前 dist 35 文件 / 114,616B / 54 cases；
  - `bench:compare` 现在可执行；但本机共享环境出现 >25% 抖动（多次复测仍超差），固定硬件/受控任务尚未执行；
- 残余影响：性能预算仍只有静态体积门禁，不能以本机 compare 绿作为发布结论。

## 5. 重要风险（P1）

### P1-1（已关闭）发布 workflow 与 CI 门禁不等价

- `release.yml` 未执行 `format:check`、`check:publish`、`check:boundary`、`check:repro`、`e2e`、`smoke:dual-renderer`、`audit`、示例预构建同步校验；
- 它只运行 typecheck/build/test/coverage/size/api/privacy/SBOM/release metadata/manifest；
- 影响：CI 绿不代表 release workflow 能独立阻断边界/可复现/e2e/供应链问题；
- 修复：将 release 步骤与 CI 门禁对齐，或直接复用 CI 结果并校验同一 commit。

### P1-2（部分关闭）供应链硬化不足

- `actions/checkout@v4`、`actions/setup-node@v4`、`actions/upload-artifact@v4` 未 pin 到 commit SHA（仅 `pnpm/action-setup` 已 pin）；
- 无 Dependabot/Renovate、CodeQL、OpenSSF Scorecard、依赖审查配置；
- 低危 `deepmerge` 为 Jest 传递依赖，无运行时暴露，但应纳入定期审计；
- 修复：所有 Actions SHA pin；启用 Dependabot + CodeQL + dependency review；发布 job 加 environment/审批。

### P1-3 支持与运维证据不足

- 文档含 Issue 分级、SLA、EOL、安全 Advisories 流程；但无公开专属支持邮箱/值班人，维护者仅写 UnitSeek 团队；
- 没有实际 Release Notes、支持窗口公告、事故复盘记录；
- 修复：发布前补 Release Notes（四要素 + 支持窗口），明确安全联系人与响应责任人；建立 release/incident 模板和归档。

### P1-4 体积余量与增长风险

- 当前 raw 114,616B / 122,880B，余量 8,264B；
- 文档回补目标 92KB 尚未实现；后续任何新特性都接近预算；
- 修复：将 size:gate 纳入 release/PR 看板；对后续增强设体积预算评审；优先错误消息表/代码裁剪，保持 8KB 以上余量。

### P1-5 覆盖率例外需要治理

- 16 条例外（defensive 13 + unreachable 3）；Store branches 98.43%、with-store 96.07%、utils 99.67%；
- coverage-gap 已为 0，属于可接受但有意识豁免；
- 修复：每次发布复核例外清单；新增例外必须附行级证据/owner/到期评审；不要用例外替代回归测试。

## 6. 观察项（P2）

| 项                  | 说明                                              | 建议                                                                                  |
| ------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 状态保护默认 `warn` | 生产期非法直写默认只告警，不等于安全边界          | 企业接入建议显式设 `stateProtection.productionHandler='error'`，并把 `onError` 接监控 |
| `getState()` 裸引用 | 调用方可绕过代理直接修改状态，文档已声明          | 业务侧禁止外传裸状态；需要只读副本用 `$snapshot()`                                    |
| 持久化为明文        | wx 本地存储明文，库不加密；敏感键审计是键名启发式 | 不落盘 token/密码/完整证件；敏感值在 action 内派生脱敏                                |
| 持久化降级          | wx 存储不可用时降级内存存储，重启会丢数据         | 生产接入监控 `onError('persistence')`；关键数据服务端兜底                             |
| 指标为可选          | 默认 sampleRate=0，不接 sink 就没有生产指标       | 生产接入 `metricsPlugin` + 自有监控 sink，关注 action→host 归因                       |
| 无真机性能/内存数据 | 现有基准仅 Node；无长稳/内存剖析                  | 发布前补固定硬件与真机 P95/内存观察                                                   |
| CI 仅 Node 22       | 无 Node 20/24 或 OS 矩阵                          | 如需支持更多开发环境，补最低版本矩阵；运行时不受影响                                  |
| 无 fuzz/属性测试    | 状态代理、深合并、序列化边界复杂                  | 对 Proxy/merge/序列化补属性测试或 fuzz                                                |
| 路径补丁不在范围    | 有界路径增量更新尚未实现                          | 不要对客户承诺该能力；作为后续增强评估                                                |
| 标签/提交签名       | v0.1.0 为 annotated tag，但未签名                 | 企业供应链要求高时启用 signed tag/commit                                              |

## 7. Go / No-Go 结论

### 受控试点：Conditional Go

适用于内部业务或受控企业试点，前提：

- 仅使用原生微信小程序（WebView/Skyline），基础库满足文档最低版本；
- 持久化显式 `filter`，敏感字段不落盘；`stateProtection.productionHandler='error'`；
- 接入 `onError` 与 `metricsPlugin` sink，能观测宿主写入失败/持久化失败；
- 接受当前只有 Node 模拟 + 示例人工验证，不把它当作企业 GA 证据。

### 企业级 GA：No-Go

在以下 P0 全部关闭前不建议对外宣称生产可用或正式发布：

1. LICENSE 署名修正；
2. 真实发布链路执行（remote/tag/push/npm provenance/GitHub Release）；
3. 真实 DevTools/真机四组记录与兼容矩阵归档；
4. 固定硬件性能基线重锚，修复 `bench:compare` 路径并纳入发布门禁；
5. 发布 workflow 与 CI 门禁对齐（P1-1），Actions pin/安全扫描（P1-2）至少作为发布前条件。

## 8. 建议关闭顺序

| 顺序 | 动作                                   | 验收                                                  |
| ---- | -------------------------------------- | ----------------------------------------------------- |
| 1    | 修 LICENSE/作者/品牌一致性             | tarball LICENSE 为 UnitSeek；`grep Paleocraft` 为空   |
| 2    | 修 bench baseline 路径与数据           | `pnpm run bench:compare` 可执行；固定硬件报告归档     |
| 3    | 补真实设备矩阵                         | 四组记录通过；dual-renderer 状态从 pending 改为 pass  |
| 4    | 补 release workflow 门禁与 Actions pin | release dry-run 与 CI 同口径；供应链检查通过          |
| 5    | 推送/发布/provenance                   | npm 版本、tarball sha、provenance、Release URL 可核验 |
| 6    | 补支持窗口/Release Notes/联系人        | 企业采购材料齐全                                      |

## 9. 审查方法与限制

- 方法：仓库静态审查 + 可执行门禁 + 文档/API/类型快照 + 发布配置审查；
- 未执行：真实微信开发者工具四组矩阵、真机性能/内存、实际 npm publish、远端 CI/release workflow；
- 结论只针对当前 commit `6ebf218` / tag `v0.1.0`；后续提交需重跑门禁；
- 本报告为临时文档，未提交到 Git。

## 附录 A：关键命令与观察值

```text
pnpm run test:ci                 # 63 suites / 1,141 tests
pnpm run coverage:manifest       # 16 exceptions; coverage-gap=0
pnpm run size:gate               # 114,616B <= 122,880B
pnpm run api:report -- --check   # 58 names
pnpm run check:repro             # reproducible
pnpm run e2e                     # 46 checks
pnpm run smoke:dual-renderer     # WebView 41/41, Skyline 5/5, real pending
pnpm run bench:compare           # exit 2: missing bench/.baseline.json
pnpm audit --audit-level high    # 1 low (dev-only deepmerge)
```

## 附录 B：企业接入检查清单

- [ ] 显式 `filter` 白名单；敏感字段不落盘；
- [ ] `stateProtection.productionHandler='error'`；
- [ ] `onError` 接入监控，覆盖 persistence/mapping/hostWrite/unbind；
- [ ] `metricsPlugin` sink 接入自有监控；
- [ ] 基础库/Skyline 版本符合兼容矩阵；
- [ ] 真机四组冒烟与固定硬件基准在发布前完成；
- [ ] 接受 `getState()` 裸引用、明文存储、明文日志边界；
- [ ] 订阅数/卸载后残留、setData 失败恢复在业务侧有监控与兜底。
