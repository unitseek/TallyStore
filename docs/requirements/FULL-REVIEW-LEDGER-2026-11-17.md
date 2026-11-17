# TallyStore 全量源码评审 + 文档对齐台账（2026-11-17）

> **状态：首批 4 行已执行、镜像已同步、已提交 `24c9e21`（未推送）；其余 88 行待拍板。**
> §1–§7 是只读评审的产出（不代表已批准的改动）；**§8 是已落地的执行记录**。
> 已执行：`S2-01` `S6-03` `S9-01` `S8-03`（用户「首批修复源码」）＋ `examples:sync` 镜像同步（用户选项 A）
> ＋ 单提交落盘（用户「提交全部改动，不推送」）。CI 镜像门禁提交后实测 **exit 0**（§8.5）。
> 其余行仍需按行号点单；**F-1…F-9 全部未裁决**。
> **未做**：推送、`CHANGELOG` 的 `### Fixed` 登记、`docs/README.md` 索引登记（均等你点单）。
>
> 用户选定档位：**台账 + 文档 + 源码 + 门禁加固**（改动上限，非跳过台账的许可）。
> 源码范围：`src/` + `tests/` + `scripts/` + `bench/examples/CI`。
> 文档范围：33 份 tracked md + JSON 声明载体 + `wiki/` 生成物 + `../governance` 跨仓规范（**只读参照，不改**）。

## 本文内容

- [0. 评审方式与证据分级](#0-评审方式与证据分级)
- [1. 门禁基线实测](#1-门禁基线实测)
- [2. 头号跨切片发现 X-1：全仓文本损伤](#2-头号跨切片发现-x-1全仓文本损伤)
- [3. 分片台账](#3-分片台账)
- [4. 待裁决分叉](#4-待裁决分叉)
- [5. 我自己的误判与撤回](#5-我自己的误判与撤回)
- [6. 覆盖对账与未覆盖面](#6-覆盖对账与未覆盖面)
- [7. 下一步](#7-下一步)
- [8. 首批执行记录](#8-首批执行记录2026-11-17)

---

## 0. 评审方式与证据分级

- **只读**：全程未创建 / 修改任何仓库文件（本台账除外）。`git status --porcelain` 在基线前后均为 0 行。
- 7 个分片并行评审（S1–S7），主会话承担 S8 文档对齐片，并新增 S9 门禁 vendored / 发布态片。
- 判定归 agent；OCR 仅用于确定性选文件与规则解析（delegate 模式，未调用其自带 LLM）。
- **证据分级**：
  - `实测` = 本轮跑过命令 / 读过字节，可复现；
  - `分片实测` = 分片 agent 报告其实测，主会话**未**复核；
  - `推断` = 有机制依据但未观测到现象。
- 主会话**亲自复核**的条目在下表以 **✔复核** 标注。未标注者按 `分片实测` 采信，动工前需再验。

---

## 1. 门禁基线实测

| 门禁                       | 命令                                                        | 退出码 | 实测计数                                                                                                                                                                                                      |
| -------------------------- | ----------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 源码类型检查               | `pnpm run typecheck`                                        | 0      | —                                                                                                                                                                                                             |
| 测试类型检查               | `pnpm run typecheck:tests`                                  | 0      | —                                                                                                                                                                                                             |
| 单元 / 行为测试            | `pnpm test`                                                 | 0      | 63 suites / 1141 tests                                                                                                                                                                                        |
| 覆盖率                     | `jest --ci --coverage`（**test:ci 口径**，见下方更正）      | 0      | stmts 99.84 / branches 99.08 / funcs 99.81 / lines 99.87                                                                                                                                                      |
| 核心覆盖清单               | `coverage:manifest`                                         | 0      | coreModules 7：pass=2 / exception=5；登记例外 **16** 条、matched **17** 条（connect.ts 一条 statements 同时匹配 lines）；`lineVerified` **17/17 true、0 false**；coverageGapDebt=[]；ok=true；gitHead=9f17150 |
| 格式检查                   | `pnpm run format:check`                                     | **1**  | 4 份 md 不合规（见 S9-07）                                                                                                                                                                                    |
| 体积                       | `size` / `size:gate`                                        | 0      | dist raw 114,616 B / 35 文件；预算 120 KB                                                                                                                                                                     |
| 宿主模拟 e2e               | `pnpm run e2e`                                              | 0      | 46 项                                                                                                                                                                                                         |
| 双渲染器冒烟               | `smoke:dual-renderer`                                       | 0      | WebView 41/41、Skyline 5/5                                                                                                                                                                                    |
| 分包边界                   | `check:boundary`                                            | 0      | 正向 11 / 反向 1                                                                                                                                                                                              |
| 发布面                     | `check:publish`                                             | 0      | 4/4 入口                                                                                                                                                                                                      |
| 可复现构建                 | `check:repro`                                               | 0      | 35 文件 sha256 全等                                                                                                                                                                                           |
| 隐私接口                   | `check:privacy`                                             | 0      | 白名单 4 成员 / 扫 src 37 文件                                                                                                                                                                                |
| 模块文档（AGENTS.md 命令） | `node ../governance/tools/check-module-docs.mjs --module .` | **0**  | **9 条假缺失**（见 S9-01）✔复核                                                                                                                                                                               |
| 模块文档（vendored 副本）  | `node scripts/check-module-docs.mjs`                        | **1**  | ENOENT 崩溃（见 S9-02）✔复核                                                                                                                                                                                  |

**基线命令更正（自报）**：原表把覆盖率命令记为 `pnpm run test:coverage`，**有误**。
产物证据表明实际 reporter 集含 `json`：`coverage-final.json`（21:36:44.670）与 `coverage-summary.json`（21:36:44.661）**同秒生成**，
且 manifest 为 **17/17 `lineVerified:true`**（降级路径会全标 false）。
而 `test:coverage = jest --coverage` 走 `jest.config.js:45` 的 reporters，**不含 json**，产不出 coverage-final.json。
故基线等价于 **`test:ci`** 口径。**这不影响基线数值的有效性**（未走降级），但暴露了 S6-03 的陷阱：
**照 AGENTS.md:29 推荐的命令跑，核心覆盖门禁会静默降级**。

**环境边界**：本机 `node --version` = **v26.10.0**（会话上下文曾写 v24.22.1，已纠正）；CI 用 node 22。
所有门禁均为**本地实测**；GitHub 侧 CI 对 3 个新 workflow **尚未发生**（见 S9-06）。

---

## 2. 头号跨切片发现 X-1：全仓文本损伤

**这是本轮最大的一项，横跨全部 8 个分片，且不是零散错字。**

### 2.1 实测计数 ✔复核（v5 合并口径，取代 v4）

| 量                                | 值       | 口径                                                                                                                                                                |
| --------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 扫描文件数                        | 213      | `git ls-files` 过滤 md/ts/tsx/mjs/cjs/js/json/yml/wxml/wxss/wxs，排除 `miniprogram_npm/`、`dist-weapp/`、`coverage/`、`types/`、`wiki/`（生成物镜像，避免重复计数） |
| 可判定损伤行数                    | **140**  | **11 类**精确形态，新增形态 31 处逐条人工复核，**0 误报**                                                                                                           |
| 涉及文件数                        | **69**   | —                                                                                                                                                                   |
| PRD 整列为空的表格列              | **2**    | `:162`「映射需求」13 行、`:879`「关联需求」16 行                                                                                                                    |
| 被切断的可追溯链                  | **29**   | 13 + 16 个空单元格                                                                                                                                                  |
| 全仓 `FR-<数字>` 存活数           | **0**    | 根提交 5e3212f 起每个提交均为 0                                                                                                                                     |
| 对照：`FR-DECISIONS` 存活         | 3 处     | 非数字后缀，未被删                                                                                                                                                  |
| 对照：`AS-xx` / `AC-xx` / `G0-G4` | 全部存活 | 未被删                                                                                                                                                              |

按目录分布（行）：`tests` 90 / `scripts` 19 / `src` 14 / `docs` 7 / `.github` 3 / 根 3 / `examples` 3 / `bench` 1。

形态分布（可重叠）：F 用例标题首空格 53、B 左括号后空格 37、G 文件头注释首双空格 18、**K 注释符+双空格+斜杠 15**、**H 块注释行首双空格接中文 11**、A 中文间双空格 6、D 虚词+空格+的 4、E 注释空标签 3、**J 斜杠+数字残迹 3**、**I 左括号后紧跟冒号 3**、C 右括号前空格 1。

> **口径更正（自报）**：v4 只覆盖 A–G 七类，得 122 行 / 62 文件，是**下界**。
> S6 分片在 scripts 独立查出 19 处而 v4 只有 11 行，差额暴露 v4 漏掉 H/I/J/K 四类形态。
> v5 合并后 scripts 恰为 **19**，与 S6 独立收敛。明细见 `ts-corrupt-census5.txt`（140 行含 file:line）。
> **140 仍是「11 类可判定形态」的下界，不宣称穷尽**；动工时按清单逐条回填，不批量正则替换。

### 2.2 根因（强推断，四重证据）

被删成分统一为 **`FR-` + 三位零填充数字的需求 ID**：

1. 全仓 `FR-[0-9]+` 出现 **0** 次，而 `FR-DECISIONS`（非数字）存活 → 删除模式专吃数字后缀；
2. PRD 两张表的「关联需求 / 映射需求」列 **29 格全空**，正是 FR ID 应在的位置；
3. **11 个测试文件头留下 `/** / AS-xx：…`的完整残迹**（raceGuard/backgroundPolicy/lifecycleLeak/mappingValidation/payloadGuard/metrics/persistenceSchema/sensitiveData/directDispatchParity/identityReset/checkPackageBoundary/checkPrivacyApi），直接证明原形是`/\*\* FR-xxx / AS-xx：…`——`AS` 侧完好、`FR` 侧被吃；
4. **3 处留下区间尾号**：`build-weapp.mjs:13` 的 `，/017）`、`publish-entries.mjs:77` 的 `；/024）`、`benchLib.test.ts:257` 的 `，/009）` → 原形是 `FR-016/017` 这类**区间简写**，删掉前半个 ID 后剩下 `/017`。这同时给出了**编号格式：三位零填充**。

其余残迹形态与「删掉一个 ID」完全吻合：
`describe(' /：持久化必须显式声明 filter'`、`（ 载荷守卫 /  配额告警共用）`（两个 FR 引用故两个洞）、`#：版本化文档 + 示例一致性`、`（：文档入口必须完整）`。

**损伤早于本仓全部历史**：根提交 `5e3212f` 的 `src/core/utils/helpers.ts:98` 已带双缺口。
→ **git 历史内无法恢复原文**；`a6a285d`（注释中译）不是元凶。

### 2.3 影响面（超出「文档错字」）

- **测试用例标题**被削（53 处），报告里可读性与追溯性受损；
- **3 处进入用户可见输出或 CI 归档物，不是纯注释**：
  - `scripts/check-docs-version.mjs:125` 的**报错串** `（：文档入口必须完整）`；
  - `scripts/core-coverage-exceptions.json:2` 的 **`$schema`**（随 CI 归档）；
  - `scripts/dual-renderer-smoke.mjs:96` 写入归档 JSON 的 **notes**；
- **PRD 需求↔验收↔测试的可追溯链全断**（29 格），`AC-03`（PRD:920）声称「AS-01—AS-16 均有用例」但无法回溯到需求；
- **CI 注释标签**被削（`ci.yml:56/68`、`release.yml:3`），步骤与需求的对应关系丢失。

### 2.4 建议动作

见 **分叉 F-1**。§2.2 第 3/4 条给出的 `AS-xx` 配对与 `/0NN` 尾号是**可用于重建的实证锚点**，
即便拿不到外部正本，也能据此恢复部分真实编号（而非凭空重编）。

---

## 3. 分片台账

列格式固定：`编号 | 文件:行 | 类别 | 严重度 | 判定 | 证据 | 建议动作 | 动工门槛`。
每片 ≤12 行。编号跨片连续唯一，实施期新发现另起 `N-xx` 段，不与本台账混号。

### S1 · src/core/store（13 文件，全文读 + 6 组 dist 内存探针）

| 编号  | 文件:行                                 | 类别            | 严重度 | 判定                                                                                                                                                                                                                                                                                                                          | 证据                         | 建议动作                                                                                     | 动工门槛                                                                                                            |
| ----- | --------------------------------------- | --------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| S1-01 | src/core/store/StateProxy.ts:110-154    | bug             | high   | 写保护只有 set/deleteProperty/defineProperty 三个陷阱；`Object.setPrototypeOf(state,…)`、`preventExtensions(state.child)`、`getOwnPropertyDescriptor(state,'child').value.x=99` 全部静默直改裸状态（基线 `st.n=2` 正常抛错）                                                                                                  | 分片实测                     | 补 setPrototypeOf/preventExtensions/gOPD 陷阱，dev 抛错与生产三档同口径                      | 须满足 Proxy 不变量（目标不可扩展时 setPrototypeOf 必须返回 false）；stateProtectionProduction 需补 3 陷阱×3 档用例 |
| S1-02 | src/core/store/dirtyTracking.ts:147-204 | bug             | high   | 脏跟踪代理同缺三陷阱，与文件头「把任意写入归因」矛盾；action 内 gOPD 改裸值后 `isStateKeyDirty('child')=false`，onlyOnChange 下 0 通知，集成层按脏键过滤 → 视图永久失同步                                                                                                                                                     | 分片实测                     | 与 S1-01 同批补陷阱并上报；或明确写入未追踪豁免文档                                          | 同根因宜同批；别名归因与 collection 代理（218-354）既有用例须保持绿                                                 |
| S1-03 | src/core/store/Store.ts:857-860         | bug             | high   | onMutate 只 bumpMutation+markDirty、不调度通知；异步 action `await` 后 `this.state` 写 2 次只得 2 次通知（同步段+settle），尾随永不 settle 的 Promise 时首个 await 后写入 **0 通知**。GUIDE.md:99 / API.md:213 / PERFORMANCE.md:42 / core-semantics §2 **四处**均承诺「await 之后每次写入各自立即通知」，仅 setState 形态符合 | 分片实测                     | 二选一：onMutate 在非 dispatch/非 batch 时调度通知（对齐文档），或修订四处文档为 settle 口径 | **见分叉 F-2**；无测试钉住脏写逐次即时性，但 ActionManager.ts:187-188 注释把 settle 写成设计意图                    |
| S1-04 | src/core/store/ActionManager.ts:122-134 | bug             | medium | execute 无 destroyed 守卫，Options 形状上也无该信号；destroy 后 `store.actions.viaDirtyWrite()` 静默改状态（hooks 已清、无上报），而 dispatch 抛错、setState 形态 action 抛 ACTION_EXECUTION_ERROR → 违反 PRD:344「所有写入形态行为一致」                                                                                     | 分片实测                     | Options 增 isDestroyed 回调，execute 与 dispatch 同口径抛错                                  | 无测试钉住 destroy 后直接调用；Options 不在包出口，不触 api:report                                                  |
| S1-05 | src/core/store/StoreNotifier.ts:232-236 | bug             | low    | 同步模式重入写入立即嵌套通知、无深度护栏；监听器内无条件 setState 递归 1222 层后 RangeError 被逐层捕获、仅上报 1 次，终值取决于栈深（跨设备不确定）                                                                                                                                                                           | 分片实测                     | 加重入深度上限（超限转 onError）或把通知期重入推迟到微任务                                   | StoreNotifier.test.ts:350-351 钉住「重入脏键提升到下一轮」，护栏不得破坏                                            |
| S1-06 | src/core/store/StoreNotifier.ts:291-298 | performance     | low    | \_dispatch 在调用任何监听器前把全部可写注册的深拷贝一次性物化：峰值内存 = 可写注册数 × 整棵状态（上限 50 份同时存活）                                                                                                                                                                                                         | 分片实测                     | 克隆移入调用循环按需执行，峰值降到约 2 份                                                    | 「可写注册各拿独立副本」隔离语义须保持；notify.clone 与只读共享分支需回归                                           |
| S1-07 | src/core/store/registry.ts:64           | bug             | low    | captureOrigin 只排除 `/src/core/`、`\src\core\`，该过滤原样进 dist；模拟生产 V8 栈取到压缩库自身帧、模拟 iOS JSC 栈得 `(unknown origin)` → 生产重名 onError 的诊断价值归零                                                                                                                                                    | 分片实测（真机栈格式为推断） | 排除规则扩展到 dist-weapp/core/ 与打包后路径                                                 | registryOrigin.test.ts 只覆盖无栈兜底，新用例不得破坏                                                               |
| S1-08 | src/core/store/Store.ts:600-629         | maintainability | low    | destroy 未释放 \_state（108）与 \_initialStateSource（111）；destroy 后 getState() 仍返回活状态树，与 :599「释放所有资源」注释不符                                                                                                                                                                                            | 分片实测                     | 置空状态引用，或改注释并文档化销毁后读语义                                                   | 无测试钉住 destroy 后 getState 可读；置空会改变行为，需先定语义                                                     |
| S1-09 | src/core/store/Store.ts:396-399         | contract        | low    | $replaceState 用 isObject（放行类实例），实测接受 `new Foo()`，但文案称 "must be a plain object"、注释称「与 $patch 同口径」——$patch/$restore 都拒绝类实例根；且 clone 对类实例保留原引用 → 与调用方共享活对象                                                                                                                | 分片实测                     | 三入口根类型口径统一，或显式允许并改文案                                                     | identityReset/snapshotValidation 钉住数组/Map/Set 拒绝口径；类实例行为变更需评审                                    |
| S1-10 | src/core/store/StoreNotifier.ts:92      | contract        | low    | onLimit 仅 `?? 'evict-oldest'` 无校验，传 `'bogus'` 静默按驱逐处理；与 productionHandler 的构造期 fail-fast（StateProxy.ts:66-74）口径不一致                                                                                                                                                                                  | 分片实测                     | 构造期校验枚举，非法抛 INVALID_CONFIG                                                        | 订阅上限驱逐 wiring 用例须保持绿                                                                                    |
| S1-11 | src/core/store/registry.ts:296          | contract        | low    | 公开 `Store` 接口 `$reset(): void` **无参**（types/store.ts:169），而类声明与 API.md:192 都有 `reason?`；插件作者按文档传 reason 无法过类型检查，registry 被迫 as 断言（294-295 注释自认）                                                                                                                                    | 分片实测                     | 接口补 `reason?` 并移除断言，同步 API 表面快照                                               | 注释称「types/store.ts 保持不变」为有意取舍；接口变更进 api:report 门禁                                             |
| S1-12 | src/core/store/Store.ts:467             | style           | low    | $restore 拒绝文案嵌套三元，违反规则组「禁止嵌套三元」；StoreNotifier.ts:171-174 已把同类文案拆平并留注释，仓内口径不一                                                                                                                                                                                                        | 分片实测                     | 拆平为 if/else                                                                               | snapshotValidation 对 message 子串的断言须兼容                                                                      |

### S2 · src/core 其余（hooks/errors/security/utils/async，10 文件）

| 编号  | 文件:行                                                                           | 类别     | 严重度   | 判定                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 证据                                                                                                   | 建议动作                                                                                                                                                      | 动工门槛                                                                                       |
| ----- | --------------------------------------------------------------------------------- | -------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| S2-01 | src/core/errors/TallyStoreError.ts:74；根因 scripts/build-weapp.mjs:60-67         | bug      | **high** | **产物与测试语义分裂**：`readonly cause?: unknown` 无初值声明，ts-jest 读 tsconfig（target ES2020 → 赋值语义）擦除声明；build-weapp 的 esbuild `transform` **未传 tsconfigRaw** → define 语义，产物 `s(this,"cause")` 建成**自有可枚举 undefined**。实测 dist：未传 cause 时 `Object.keys`=`["code","context","cause","name"]`、`hasOwnProperty('cause')`=true、enumerable=true；传了 cause 反而正常（defineProperty 覆盖）。源码 :33/:82-83 承诺恰相反，1141 测试结构性测不到 | **✔复核**（主会话独立跑出同样结果，并读到产物里的 `s(this,"code");s(this,"context");s(this,"cause")`） | transform 补 `tsconfigRaw:{compilerOptions:{useDefineForClassFields:false}}` 与 ts-jest 对齐（或字段加 `declare`）；增**针对 dist 产物**的 cause 不可枚举断言 | 需确认 esbuild/tsc 字段语义对齐策略；产物级测试纳入 CI                                         |
| S2-02 | src/core/security/sensitiveKeys.ts:16,24；联动 src/plugins/persistence.ts:520-529 | bug      | medium   | 子串启发式把正常业务键判为敏感：`isMobile`/`mobileWidth`/`earphoneVolume`/`ipAddress`/`addressBook`/`tokenCount`/`tokenizer` 全 HIT；persistence 对任一命中**整包拒绝落盘** → 白名单含 `isMobile` 时每次保存被拒、写盘静默停止                                                                                                                                                                                                                                                 | 分片实测                                                                                               | 收紧高误报模式，或区分「凭证硬命中」与「PII 软命中」分级处置；文档登记误报面                                                                                  | 改内置清单需安全评审（SECURITY.md:104）；确认分级是否破坏 fail-closed                          |
| S2-03 | src/core/security/sensitiveKeys.ts:18,20,26                                       | security | medium   | 护栏覆盖缺口：`authorization`/`accessKeyId`/`email`/`cookie`/`jwt`/`sessionId` 及分隔符变体 `pass_word`/`pass-word`/`api-key`/`id-card`/`bank-card`/`card-no`/`private-key` 全 MISS → 常见命名的 Bearer/AK 明文落 wx 存储，与 SECURITY.md:104 宣称不符                                                                                                                                                                                                                         | 分片实测                                                                                               | 补常见键；多词模式归一化分隔符 `[-_\s]?`；同步 SECURITY.md 清单                                                                                               | 需安全评审；确认新增模式误报面（如 email 子串）。全角 Unicode 对抗绕过属威胁模型排除项，不计入 |
| S2-04 | src/core/index.ts:9                                                               | contract | medium   | 文档承诺的公开 `ErrorCode` **const 对象未从包入口导出**：只 `export type`。实测 `require('./dist-weapp/index.js').ErrorCode` = **undefined**；而 API.md:46 明写「const 对象 + 联合类型」、:295 列入 stable。按文档 import 后取 `.ACTION_NOT_FOUND` 运行期抛 TypeError                                                                                                                                                                                                          | **✔复核**（dist 模块内 `const I={...}` 确实存在，只是 index 未 re-export 值）                          | **见分叉 F-3**                                                                                                                                                | 与 S5-08 同源：契约测试 :27 钉住了现状                                                         |
| S2-05 | src/core/utils/clone.ts:142-144,173                                               | bug      | medium   | clone 不容忍访问器/抛错读取：①数组下标为访问器描述符时 `{...descriptor, value}` 混用 → `TypeError: Cannot both specify accessors and a value`；②纯对象 throwing getter 时 :173 裸读直接上抛，而兄弟模块 serializable.ts:58 有 try/catch。clone 用于构造/通知/$reset 且调用点均未包 try/catch                                                                                                                                                                                   | 分片实测                                                                                               | 访问器下标按「读值后写数据属性」或降级保留原引用；纯对象读取包 try/catch 与 serializable 同口径                                                               | 需确认访问器下标状态的预期克隆语义                                                             |
| S2-06 | src/core/hooks/HookSystem.ts:65,74                                                | contract | medium   | 错误隔离只覆盖同步抛错：HookHandler 类型允许 async，emit 不处理返回的 thenable。实测注册 `async()=>{throw}` 后 emit 正常返回、onError **未触发**、进程级 unhandledRejection fires → 插件 async hook 失败对库错误通道不可见                                                                                                                                                                                                                                                     | 分片实测                                                                                               | emit 探测 thenable 并 `.catch` 转投 onError，或文档明确「hook 必须同步」并在类型层禁止 Promise                                                                | 需确认是否扩隔离到异步（影响 emit 热路径与 HookHandler 契约）                                  |
| S2-07 | src/core/utils/clone.ts:49；src/core/utils/serializable.ts:76                     | bug      | low      | 递归无深度上限：5000 层纯对象链两者均抛 RangeError（2000 层 OK）；审计侧 collectSensitivePaths 已改迭代防溢出，clone/serializable 未同步                                                                                                                                                                                                                                                                                                                                       | 分片实测                                                                                               | 改显式工作栈迭代或设深度上限 fail-closed                                                                                                                      | 需病态深载荷才触发；确认是否值得付迭代改造成本                                                 |
| S2-08 | src/core/security/sensitiveKeys.ts:331（宣称 :254-257/327-330）                   | bug      | low      | 落盘审计对数组**非下标自有键**过度命中：`arr=[1,2]; arr.token='x'` 审计返回 `["token"]`，但 `JSON.stringify(arr)`=`[1,2]` → 拒绝一个本不会泄漏该键的载荷。方向 fail-closed（安全），但偏离「镜像 JSON.stringify」宣称                                                                                                                                                                                                                                                          | 分片实测                                                                                               | 数组分支只按规范下标键判定，或修正注释承认保守过拦截                                                                                                          | 需确认保留保守过拦截还是严格镜像 JSON                                                          |

### S3 · src/integrations（5 文件，全文读 + dist 探针 + 例外清单逐条核对）

**例外清单核对结论**：16 条中属本片 14 条，行号与 `coverage/coverage-final.json` **全部一致**；**12 条成立、2 条名不副实**（S3-01/S3-03）。

| 编号  | 文件:行                                                                                                                     | 类别            | 严重度   | 判定                                                                                                                                                                                                                                                                        | 证据                                                 | 建议动作                                                     | 动工门槛                                                                                              |
| ----- | --------------------------------------------------------------------------------------------------------------------------- | --------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| S3-01 | src/integrations/visibility.ts:164-167；tests/unit/integrations/visibility.test.ts:206-239                                  | test            | **high** | 豁免理由与覆盖证据**方向相反**：清单称「merged 有值仅同步重入、宿主不提供、防御性」，但 counts=[1,0]，唯一命中 consequent 的用例正是 mock 内同步重入；未覆盖的 else 才是真机 setData 失败无重入的**常态路径**。dist 探针证实该 else 可被普通失败触发且行为正确              | 分片实测                                             | 改判 coverage-gap 并补「非重入保留批失败」用例；修正理由文案 | 现有重入合并用例锁的是合法防御行为，保留；新用例不得依赖 mock 重入；真机失败形态仍 pending            |
| S3-02 | src/integrations/with-store.ts:481-492,497-514,255-260                                                                      | bug             | medium   | Component attached 中 connectHost 抛错时 applyComponentActions 不执行，框架已提升到实例的注入闭包无人清理；detached 里两个 restore 均因无记录早退 → **幽灵 action 在 detached 后仍存活并 dispatch 到 store**（探针：detached 后 `inst.inc()` 使 count 0→1）                 | 分片实测（按库自身文档的框架提升模型模拟，真机未验） | attached 对 connectHost 失败包 try/catch，先清理再重抛       | host-smoke 与单测均只覆盖成功路径；需新增失败路径回归；真机 hoisting 待验                             |
| S3-03 | src/integrations/connect.ts:218-225（223）                                                                                  | test            | medium   | `byStore.size===0` 的 else counts=[11,0]：11 次失败清理全是单 Store 宿主。叠加装饰器（:35 明确支持）下第二个 Store 绑定失败必然命中该 else。探针复现行为正确，纯属未测；豁免标 defensive 且理由文案错位（描述的是 disconnectHost 语义）                                     | 分片实测                                             | 改判 coverage-gap；补「多 Store 叠加、后者绑定失败」用例     | 行为已正确，仅补测不改码；与 S3-01 同批归档 manifest                                                  |
| S3-04 | src/integrations/visibility.ts:103-142,158-169                                                                              | performance     | low      | 对象值 getter 场景回前台对齐遇持续失败：realign 经保留批路径已下发失败并上报，onReveal 兜底又对**同一批**立即重发再上报 → 单次 onShow 产生 2 次相同 payload 的 setData + 2 条 onError。有界、无数据丢失                                                                     | 分片实测                                             | 兜底前判断 realign 是否已尝试交付该批                        | visibility.test.ts:75-107 钉住 noop-realign「上报一次」口径，须保留                                   |
| S3-05 | src/integrations/utils.ts:95-116；with-store.ts:145,519；with-app-store.ts:125                                              | contract        | low      | assertConnectOptions 校验 schedule/maxPayloadBytes 却**漏 backgroundUpdates**；三入口用 `!== false` 判定。传字符串 `'false'` 时门控静默生效（后台写入被缓存），与用户意图相反且无告警                                                                                       | 分片实测                                             | 增 backgroundUpdates 布尔校验，非 boolean 抛 INVALID_CONFIG  | 现有用例均传布尔/省略，预计无破坏；属校验收紧                                                         |
| S3-06 | src/integrations/utils.ts:370-383,468,480；connect.ts:394                                                                   | performance     | low      | 运行期 findUnserializablePaths 整树递归对每个候选对象值、每轮通知执行，**无生产门控**；叠加 estimateJsonBytes 全量 stringify + 宿主自身序列化 = 热路径三重遍历。初始校验的 cycleOrNull 有生产门控（:238），运行期没有；`maxPayloadBytes:0` 只关估算不关扫描，opt-out 不对称 | 分片实测（成本量级未实测）                           | 评估生产期降级或提供开关；先用 bench 量化                    | fail-closed「绝不传非法值给宿主」是文档承诺，payloadRuntime 锁钉剔除行为；改门控=改交付保证，须先评审 |
| S3-07 | src/integrations/connect.ts:101-113（对照 114-117）                                                                         | contract        | low      | 跨 Store 同本地键一律判冲突、不区分类别；同 Store 却明确允许 mapActions 与 data 共存。A 的 action 'foo' 与 B 的 state 'foo' 命名空间不同、无实际覆盖仍被拒，且文案「后写者会覆盖先写者的下发」对 action-vs-data 不成立                                                      | **推断**                                             | 跨 Store 检查复用 sharesDataPayload 判定，或至少修正文案     | 冲突用例锁钉现有拒绝行为；放宽属语义变更，需确认是否有意保守                                          |
| S3-08 | src/integrations/connect.ts:385,453；src/core/store/Store.ts:206                                                            | documentation   | low      | 注释称同步模式 mapper 异常经监听器通道上报 source `'notify'`、「与监听器异常通道同口径」，但 Store.ts:206 的 onListenerError **不带 source**（探针实测 undefined）；connect.ts:477 显式 emit 才带 'notify'                                                                  | 分片实测                                             | 修正注释，或给 onListenerError 补 source（后者属行为变更）   | 若改 source 需核对 hookSystem/metrics 消费方与既有断言                                                |
| S3-09 | src/integrations/with-store.ts:470-474                                                                                      | contract        | low      | 注释断言「基础库 3.15.0+ 只支持 lifetimes 写法」是平台事实，但 PRD:241 明确「官方不设统一最低版本…发布前须按逐 API 版本表复核」；实现只包装 lifetimes，顶层 attached/detached 静默不绑定也不告警                                                                            | **推断**                                             | 注释改为「本库要求」口径；可选增装饰期诊断                   | 平台事实须按官方逐 API 版本表复核后才能定论                                                           |
| S3-10 | src/integrations/connect.ts:91,98                                                                                           | style           | low      | 两处嵌套三元（kind→mapping 选择），违反规则组「禁止嵌套三元」                                                                                                                                                                                                               | 分片实测                                             | 抽查找表或辅助函数                                           | claimLocalKeys 用例须全绿；纯重构                                                                     |
| S3-11 | utils.ts:366,437；connect.ts:362,375,384,420,433；visibility.ts:122；with-store.ts:118,143,437,517；with-app-store.ts:70,82 | maintainability | low      | 14+ 处注释含被剥离的引用残迹，系统性分布于本片全部 5 文件                                                                                                                                                                                                                   | 分片实测                                             | 归入 **X-1** 统一处置                                        | 与 S9-07（md 表格列宽）**不同源**，不重复计                                                           |

### S4 · src/plugins + src/types（9 文件，dist 探针 + 只读 tsc 类型探针）

| 编号  | 文件:行                                                                 | 类别     | 严重度 | 判定                                                                                                                                                                                                                                  | 证据                            | 建议动作                                                                     | 动工门槛                                                                                                                                                                       |
| ----- | ----------------------------------------------------------------------- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S4-01 | src/types/plugins.ts:33；src/plugins/persistence.ts:135-147,90-94,86-87 | contract | medium | `filter?` 类型可选但运行时强制：`persistencePlugin({key})`、`persistencePlugin()`、以及导出类型宣称支持的 `store.use(persistencePlugin)` 全部**类型通过却运行时失败**。实测 dev 三路径均抛 INVALID_CONFIG；prod 不抛、零 storage 调用 | 分片实测                        | 类型层把 filter 编码为必填（或判别联合），并明确裸 Plugin 安装形态是否受支持 | 收紧为必填是**破坏性类型变更**，且无法修复裸 Plugin.install（options=undefined）；需先决定该形态去留；plugin-options.test-d.ts 未对「省略 filter」做负向断言，改动须显式补断言 |
| S4-02 | src/plugins/persistence.ts:417；src/types/plugins.ts:33,30-31           | contract | medium | filter 类型宣称完整 `S`，恢复路径却以持久化子集调用 `filterFn(restoredData as S)`。实测 filter 解引用未持久化嵌套字段（`st.user.name`，子集仅 `{count:5}`）→ TypeError → 恢复被跳过、状态停留默认值                                   | 分片实测                        | 让类型如实表达「恢复入参是 Partial\<S\>」（重载/区分保存与恢复回调）         | TSDoc 已警告属已知限制；单一 `(state:S)` 签名无法同时健全表达保存(全量)与恢复(子集)，健全化是破坏性类型变更                                                                    |
| S4-03 | src/types/store.ts:66,79,139；tests/types/api-types.test-d.ts:266-283   | contract | medium | action 返回表达式引用 `this` 时整张 actions 表推断退化为宽类型。实测 `tsc --noEmit -p tsconfig.tests.json` 退出 0，其中 `const degradedReturn: string = returningStore.actions.inc(1)`（inc 运行时返回 number）**编译通过**           | 分片实测                        | 修复 ThisType/循环推断退化                                                   | **测试已把缺陷写成预期**（:266-283「退化绊线」显式固化，并注明修复后须改写为严格 `@ts-expect-error`）；不得直接翻转断言。与 S5-07 同源                                         |
| S4-04 | src/plugins/logger.ts:90,94,87-88,17-19                                 | security | low    | 脱敏只按键名生效：`dispatch('login','myPassword123')` 开发期日志**明文打印密码两次**；`maskForLog({password:…})` 正确遮蔽。仅开发期（prod logger 为 no-op）                                                                           | 分片实测                        | 维持「敏感实参传对象并命名敏感键」指引；如需更强护栏评估可选开关             | 已在 logger.ts:87-88 与 SECURITY.md 记为已知限制；按值脱敏会误杀正常参数，暴露面仅开发期控制台                                                                                 |
| S4-05 | src/types/plugins.ts:50；src/plugins/persistence.ts:64-66,296-304       | contract | low    | `schemaVersion?: number` 不约束有限/非负/整数，运行时亦不校验。实测 `NaN` 落盘为 `{"$tallyV":null,…}`，下次恢复判「信封损坏」跳过 → **数据不可恢复**                                                                                  | 分片实测（浮点/负数后果为推断） | 安装期校验为有限非负整数，非法即 INVALID_CONFIG                              | 属新拒绝行为，须同步 TSDoc 与选项类型口径                                                                                                                                      |
| S4-06 | src/plugins/metrics.ts:304,302,280-282                                  | contract | low    | 导出类型宣称 `collector?` 可读，但直接安装形态把 collector 设到**丢弃的内层 plugin** 上。实测工厂形态 collector 有定义（snapshot 11 键）；`store.use(metricsPlugin)` 后 `metricsPlugin.collector === undefined`                       | 分片实测                        | 直接安装形态复用同一对象，或文档明确 collector 仅工厂形态可得                | 文档用法为工厂形态；直接形态默认无 sink/sampleRate=0，collector 是其唯一有用产出却不可达                                                                                       |

### S5 · tests 守卫体系（63 文件 / 1105 个 it 块，AST 扫描 + 作用域计数）

**机器筛法**：8 类信号全量扫描（空洞守卫作用域 / AST 无断言 / AST 条件断言 / skip-only / 弱断言 / 静默 if-return / 概率用例 / 16 条覆盖率例外逐条对源码）。
**未发现作用域为 0 的守卫**。筛掉约 120 处弱断言与 7 处条件断言误报。

| 编号  | 文件:行                                                                                                            | 类别     | 严重度   | 判定                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 证据                                                                                                                               | 建议动作                                                                                                                            | 动工门槛                                                   |
| ----- | ------------------------------------------------------------------------------------------------------------------ | -------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| S5-01 | tests/unit/tools/supplyChain.test.ts:361-365                                                                       | test     | **high** | 该用例在 jest 进程内跑 check-reproducible.mjs，**两次原地重建 dist-weapp**（build-weapp.mjs:50 先 `rm(outDir,{recursive,force})` 再写）。同期其它 worker 可并行跑 4 个读 dist 的套件（contract/distWeapp:19 经 loadDist:38 cpSync、tools/loadDist:50、utils/contractLoadDist:28、benchLib:107）。`test:ci --maxWorkers=2`、`pnpm test` 更多 worker，**无跨文件锁** → 删除窗口内 cpSync 抛 ENOENT，契约套件偶发红；tools/loadDist 则经 distGone 逃逸**静默绿** | **✔复核机制**（主会话确认 :361-365 调用点、build-weapp.mjs:50 的 rm、package.json:38 的 maxWorkers=2）；**触发为推断**，未观测到红 | check-reproducible 改在临时目录构建比对，或把该用例移出并行 jest（独立串行步骤）                                                    | 改 scripts 或测试调度，需批准                              |
| S5-02 | scripts/core-coverage-exceptions.json:84,100,108                                                                   | test     | medium   | with-store.ts 94/213/400 三条 defensive 豁免理由称「单测进程恒为开发环境/不可达」，但同文件有 **7 个 NODE_ENV=production 块**（:554,601,650,996,1039,1079,1116），且开发期用例已命中同三条路径（:775,835,915/950）→ 是**可补缺口**而非不可达。coverage-manifest.mjs:109-126 只校验登记形状、**不校验理由真伪**                                                                                                                                                | 分片实测                                                                                                                           | 按既有 production 模式补 3 个变体用例后删除豁免；或改 kind 为 coverage-gap 登记债务                                                 | 改测试 + 豁免清单（门禁配置），需批准。与 S3-01/S3-03 同批 |
| S5-03 | tests/unit/tools/loadDist.test.ts:30,37,48,55；releaseMetadata.test.ts:84-86；utils/contractLoadDist.test.ts:18-20 | test     | medium   | **静默通过逃逸共 6 处**：`if(distGone()) return` 等形态在报告里显示 PASSED，覆盖损失不可见（与 describe.skip 不同）。CI Build→Test 缓解「产物缺失」，但不缓解 S5-01 的执行中删除与本地未构建运行                                                                                                                                                                                                                                                              | 分片实测                                                                                                                           | 改显式 skip（带原因）或前置断言产物存在（缺则红）                                                                                   | 仅改测试，低风险                                           |
| S5-04 | tests/unit/docs.test.ts:150-152                                                                                    | test     | low      | 用例名声称「每行含恢复建议」，实际断言仅 `row.includes('\|')`——**任何 markdown 表格行恒真**。恢复建议列被清空时守卫仍绿。当前 8/8 行建议列非空（实测），即守卫从未验证其名称承诺的那一半                                                                                                                                                                                                                                                                      | 分片实测                                                                                                                           | 断言第 4 列 trim 后非空                                                                                                             | 仅改测试                                                   |
| S5-05 | tests/unit/store/registry.test.ts:90-98                                                                            | test     | low      | 全仓 1105 个 it 块中**唯一无 expect** 的用例（AST 实测），仅靠「不抛即过」；用例名声称「注册表条目按实例身份比对」，该语义实际由相邻 :100-114 验证 → 名实不符                                                                                                                                                                                                                                                                                                 | 分片实测                                                                                                                           | 补显式断言或改名                                                                                                                    | 仅改测试                                                   |
| S5-06 | scripts/check-docs-examples.mjs:124                                                                                | test     | low      | EXAMPLE_SOURCES 硬编码 3 文件，但 examples 实际有 **4 个**文件 import 库：`packageA/pages/cart/cart.js:10` 在作用域外。当前其唯一导入 '.' 已被其它文件覆盖 → 无现行漏检；今后新增 subpath 导入将绕过门禁                                                                                                                                                                                                                                                      | 分片实测                                                                                                                           | **归并至 S6-09**（同源，严重度以 S6-09 的 medium 为准，不重复计）；S6-09 另查出命名空间导入不识别、运行时路径与 publishEntries 分叉 | 改门禁脚本，需批准                                         |
| S5-07 | tests/types/api-types.test-d.ts:281                                                                                | contract | low      | 「退化绊线」把已知类型缺陷写成预期（与 S4-03 同源）；文件头与 :267-283 明示有意钉住 + 修复后改写计划                                                                                                                                                                                                                                                                                                                                                          | 分片实测                                                                                                                           | 保留绊线；修复推导后按注释改写为严格负向断言                                                                                        | 缺陷在 src 类型层，**测试无错**；类型系统改动独立 PR       |
| S5-08 | tests/contract/distWeapp.test.ts:26-27                                                                             | contract | low      | `expect(index.ErrorCode).toBeUndefined()` **钉住一个未决 API 决策**（:26 注释自认「复核是否需要作为运行时值导出」，且该注释本身是 X-1 损伤行）。与 S2-04 同源                                                                                                                                                                                                                                                                                                 | **✔复核**（主会话读到 :27 断言原文）                                                                                               | **见分叉 F-3**                                                                                                                      | 先裁决再保留/翻转断言                                      |
| S5-09 | tests/unit/docs.test.ts:15-37                                                                                      | test     | low      | 链接/锚点/banned-token 守卫作用域为硬编码 **21 份** md；仓库 33 份 tracked md 中 **12 份在外**。docs-lint.mjs:106 跳过全部锚点且 IGN 排除 `.agents` → 净 **9 份 md 的锚点无任何守卫**。实测 12 份未覆盖文件 banned token 命中 0，当前无漏检                                                                                                                                                                                                                   | 分片实测                                                                                                                           | DOC_FILES 改由 `git ls-files` 派生（减豁免），或 docs-lint 补锚点校验                                                               | 改测试/脚本，需批准                                        |

### S6 · scripts 门禁工具链（21 mjs + 5 json，全部读完，0 skipped）

**只读命令**：`node scripts/docs-lint.mjs`、`node scripts/check-module-docs.mjs`、纯计算 `node -e`、`git log/ls-files/diff`、`grep/find/wc`。未运行任何写文件脚本，未跑 test/jest。

**真有效的门禁（判据明确，不虚报）**：例外清单 16/16 行级命中且 0 陈旧、tarball 双向差集、size/api 快照缺基线即 fail-closed、CI 边界反向探针、隐私扫描 **37/37** 全覆盖（== src 全部 .ts）。

**docs-lint 作用域实测**：扫描 30 / 版本库 33，差集恰 3、多余 0 —— 未覆盖的是 `.agents/skills/tallystore/{SKILL.md,references/core-semantics.md,references/plugins-semantics.md}`（`docs-lint.mjs:26` 的 IGN 含 `.agents` 与 `skills`，`:39` 整棵剪枝）。
**诚实定级**：该缺口**当前无实际损害**——这 3 份逐条套用 docs-lint 全部规则得 0 error / 0 死链；`package.json:47` 的 format glob 含 `.agents/**/*.md`；`tests/unit/docs.test.ts:34-36` 的 DOC_FILES 含这 3 份且校验链接**与锚点**。残留独有缺口仅 BOM / 单 H1 / 标题跳级 / 表格列数 → low。

| 编号  | 文件:行                                                                                                                                                                  | 类别            | 严重度   | 判定                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 证据                                                                                                                                                                                                                | 建议动作                                                                                                                                                                                                | 动工门槛                                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| S6-01 | scripts/sync-wiki.mjs:18-23,33,86；.github/workflows/wiki-sync.yml:24,43-44                                                                                              | bug             | **high** | ROOT_PUBLIC 是上游小写文件名白名单，isPublic 另认 `guides/`/`reference/`/`architecture/` 前缀；TallyStore docs 全大写且无这三目录 → 唯一合格页是 `requirements/PRD.md`。实测 wiki/ 仅 2 文件（Home.md 161B 只含一条 PRD 链接、requirements-PRD.md 65919B），**用户文档 0 篇**。`:86` 打印 "generated N public pages" **无最小页数断言**，exit 0；workflow 在 develop/main 每次 docs 变更**删光 wiki 仓 \*.md** 后推送到公开 `.wiki.git` → 静默丢内容 + **把内部 PRD 全文公开**。**归并 S9-04**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 分片实测 + **✔复核**（wiki 产物与白名单主会话独立验过）；公开推送后果为推断                                                                                                                                         | 白名单按本仓 docs 实际清单驱动（或从 module-docs.config 派生）；加 `publicPages.length >= N` 与「PRD 不得进公开镜像」断言，不足即 exit 1                                                                | **需先确认 PRD 是否允许公开**；改白名单属契约变更                                                 |
| S6-02 | AGENTS.md:17,18；scripts/docs-lint.mjs:111-113；.github/workflows/docs-check.yml:27                                                                                      | bug             | **high** | 两条相对链接指向 `../governance/docs/standards/{code-documentation,documentation}.md`，**越出仓根但本机存在**。docs-lint 只做 `path.resolve` + `fs.existsSync`，**无 ROOT 包含判定** → 本地 PASS（实测 30 文件 216 链接 0 错）。独立 checkout / CI 无同级 governance → 2 条死链 ERROR → exit 1，**每个 PR 的 docs-check 必红**。本地绿是假绿                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | **✔复核**（主会话读到 :111-113 无越界判定 + AGENTS.md:17-18 原文）；CI 结果为推断（未实跑）                                                                                                                         | 链接改仓内可达副本或外链 URL；docs-lint 增「解析结果必须位于 ROOT 内」判定                                                                                                                              | 需决定 governance 标准是外链还是 vendored 副本；**governance 本身只读不改**                       |
| S6-03 | scripts/coverage-manifest.mjs:132-133,174-187,161,165；jest.config.js:45；package.json:37-38；AGENTS.md:29                                                               | test            | **high** | `jest.config.js:45` coverageReporters = `['text-summary','text','json-summary']`，**无 `'json'`**；`test:coverage = jest --coverage`（**正是 AGENTS.md:29 推荐的命令**）→ 不产 coverage-final.json → `finalFresh=false` → `:184-187` 降级：只要该 file+metric 注册过 ≥1 条例外即**全部 matched**（`lineVerified:false`）且**不 push problem**，exit 0。**一条登记可豁免该文件该指标的全部未覆盖行**。只有 `test:ci`（:38 显式追加 `--coverageReporters=json`）才产 final。另 `:161` 缺失指标默认 pct:100、`:165` 仅 total>0 才判缺口；CORE_MODULES 硬编码 **7** 文件，29 个受测文件中 **22** 个不受核心 100% 约束（src/core 受测 19 个仅 3 个入列）；`:109-126` 只校验形状/枚举/reason+owner 非空/去重，**不校验 kind 理由真伪、不校验归属、不校验陈旧**                                                                                                                                                                                                                                                                                                                        | **✔复核**（reporters 与两条 script 原文、finalFresh 判据、降级分支代码均主会话读过）；**当前基线未降级**：manifest 实测 **17/17 `lineVerified:true`、0 false**，coverage-final.json 与 summary 同秒生成（21:36:44） | reporters 补 `'json'`，或 coverage:manifest 前置断言 finalFresh；`finalFresh=false` 时 **exit 1 而非降级**；CORE_MODULES 按目录派生 + 显式豁免；加陈旧/归属校验                                         | 改 reporters 影响 test:ci 产物与耗时；核心清单扩围会立即暴露新缺口，须与补测同批。**与 F-7 联动** |
| S6-04 | scripts/check-release-metadata.mjs:59,91-98,100-108；.github/workflows/release.yml:127-133,178；docs/RELEASE-NOTES-TEMPLATE.md:3                                         | contract        | **high** | notes 缺省时 `:59` 回落到仓内模板；`:104` 只断言 `^##\s*<四要素>` 标题存在，而模板（33 行）本就含全部四个标题 → **对默认输入恒真**，从不校验实际发布内容。release.yml:178 `cp` 模板后仅追加产物摘要，**占位符原样作为 GitHub Release 正文发布**，违反模板 :3 自己的「复制并填写」指令。tag 侧：`:91-98` 的 `--tag` 仅与 `'v'+version` 做**字符串比较**，全文件无 child_process，**从不校验 git tag 是否存在/指向 HEAD** → `--require-tag`（release.yml:132）可被未打标签的提交满足；无 tag 且无 --require-tag 时 push warning 后 **exit 0 并打印「通过」**（dry_run 默认 true 走此路）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 分片实测（代码分支 + 模板内容 + workflow）；发布后果为推断                                                                                                                                                          | notes 校验加「占位符/空小节不得残留」与版本绑定；tag 改 `git rev-parse` 实证存在且指向发布 commit；dry-run 输出改「跳过（未校验）」而非「通过」                                                         | 触及发布流程与 release.yml，需 Release Owner 批准。**与 F-6 联动**                                |
| S6-05 | scripts/check-package-boundary.mjs:58,69-72,325；scripts/check-docs-examples.mjs:110；.github/workflows/ci.yml:95-105；scripts/fixtures/boundary-violation/README.md:4-5 | bug             | medium   | **零作用域静默通过**：`:69-72` subpackageRoots 为空即打印「未配置分包，检查通过」exit 0。`:58` 只剥尾部斜杠，故 app.json 写 `"root":"./packageA"` 时前缀永不匹配 → 门禁全空转仍 exit 0。check-docs-examples 只断言 `pages.length>0`（:110），**无 subpackages 数量下限**，`:98` 对畸形分包条目静默 continue。CI 反向探针用 fixture 自带 app.json，仍 exit 1，且**只断言退出码不校验报出的违规路径** → 探针通过、CI 全绿而真实工程边界门禁已失效。fixture README:4-5 称「examples 未配置分包」，实测 app.json:3-8 已配 packageA/pages/cart/cart → **陈述陈旧**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 分片实测（代码分支 + app.json + README）；`./` 前缀绕过为推断（未制造失败）                                                                                                                                         | roots 规范化去 `./`；零分包时对「声明为分包示例」的工程 exit 1；探针加断言 stdout 含指定违规对；同步 fixture README                                                                                     | 改判定会让「无分包工程」从通过变失败，需先确认调用方语义                                          |
| S6-06 | scripts/check-privacy-api.mjs:19-22,443-463,469,482,356-359；src/plugins/WxStorageBackend.ts:7-11,71-88                                                                  | security        | medium   | **扫描完整性无问题**（37/37、动态白名单唯一条目正当、目录/文件读错误 fail-closed、`WxStorageApi` 类型只声明 3 个 storage 方法构成第二层）。但**别名传播有未声明缺口**：`:469` 正则 RHS `([^;\n]+)` 吞到行尾，`const w = wx, v = w` 捕获成 `wx, v = w`，`:443-463` 无分支匹配含逗号表达式 → 别名链断，`v.getLocation()` 不被识别；`let w; w = wx`（无声明符）、`const c = { ...wx }`（:482 要求声明符后紧跟 `{`）同样逃逸；`globalThis['w'+'x']` 拼接键绕过计算访问判定。`:356-359` 的 `privacy-api-allow` 只要出现在本行/上一行**任意位置（含字符串与注释内）**即抑制，且**不要求理由**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 分片实测（37/37 + 白名单正当性）；绕过形态为推断（静态读正则，未制造失败）                                                                                                                                          | 别名 RHS 按逗号切分取首段；补赋值型别名与对象展开；allow 注释要求 `理由:` 且限定独立注释行；:19-22 文档补齐已知逃逸形态                                                                                 | 属安全门禁收紧，可能新增误报，需 Privacy Owner 评审                                               |
| S6-07 | scripts/api-report.mjs:76,84,95,140,162；scripts/api-snapshot.json                                                                                                       | contract        | medium   | 快照只取运行时可枚举自有键与 `Store.prototype` 自有名，实测 **58** 项（`.`17 / `./plugins`4 / persistence2 / logger1 / prototype34），**类型导出 0 项**；而公开 `export type` 共 **44** 个，其中 **18** 个在 tests/ 全树无任何引用 → 删改这些类型导出**不会被任何门禁发现**。prototype 34 项含 **11** 个 `_` 前缀内部方法（`docs.test.ts:126` 反而过滤 `_`），快照把内部实现细节纳入公开契约。**写入面是安全的**：默认只打印（:162），仅 `--save` 写（:95），缺快照/损坏/版本不符均 fail-closed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 分片实测（58/0/44/18/11 全部重算核对）                                                                                                                                                                              | 快照纳入类型导出面（`tsc --emitDeclarationOnly` 或 api-extractor 提取 .d.ts 公开名）；prototype 过滤 `_` 前缀；为 18 个无引用类型补 test-d 用例                                                         | 扩快照会立即产生 diff，须与类型测试补齐同批。**与 F-3 联动**（ErrorCode 若导出值会改快照）        |
| S6-08 | scripts/dual-renderer-smoke.mjs:55-92,135-138；examples/miniprogram/e2e/host-smoke.mjs:33,40,274,300；docs/quality/dual-renderer-smoke.md:13-20                          | test            | medium   | `:138` `ok = status===0 && checks.every(c=>c.status==='pass')`，**checks 为空数组时 every 恒真 → 0/0 判通过**，无最小用例数断言。`:135-136` 靠 `label.startsWith('Skyline')` 切分两组，同样无数量下限；host-smoke 末尾汇总行不可被 parseChecks 解析，若 PASS/FAIL 标签格式变更则 checks 退化为空而门禁仍绿。`:55-92` combinations 硬编码 `status:'pending'`，**从不读真实执行记录**；实测文档表格 4 行中 3 行「待执行」、1 行「通过（手工）2026-10-28」，补录目标是文档而非 JSON，**G3 是纯人工闸门，无脚本强制**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 分片实测（代码 + 文档表格）；0/0 通过为推断（未制造失败）                                                                                                                                                           | 加 `checks.length >= 期望组合数` 与 skyline/webview 各自下限；combinations 从真实结果回填；G3 未满足时 exit 1                                                                                           | 真机结果无法在只读评审中取得，需先有可复现的执行记录来源。**与 S7-05 联动**                       |
| S6-09 | scripts/check-docs-examples.mjs:124-126,136-139,164；scripts/publish-entries.mjs:52-62                                                                                   | test            | medium   | EXAMPLE_SOURCES 硬编码 **3** 文件，实测 examples 有 **4** 个文件 import 本库（`packageA/pages/cart/cart.js:10` 在作用域外）→ 分包页用法与文档一致性完全不受检。`:125-126` 只匹配解构式 require/import，**命名空间导入与默认导入不识别**。`:136-139` toRuntimeFile 按导出 **key** 约定推导运行时路径，与 publish-entries 的 runtimeTargetOf **单一真源分叉**。`:164` `importedSubpaths.size===0` 直接返回，无入口覆盖下限。**归并 S5-06**（S5-06 已指出当前无现行漏检，因唯一导入 '.' 已被其它文件覆盖）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 分片实测（4 vs 3）；命名空间/路径分叉后果为推断                                                                                                                                                                     | 清单改为扫描 examples 下全部导入本库的文件；导入匹配补命名空间/默认式；运行时路径改调 publishEntries；加入口覆盖下限                                                                                    | 扩清单会暴露分包页现有不一致，需与示例修正同批                                                    |
| S6-10 | scripts/check-reproducible.mjs:18,106；scripts/release-manifest.mjs:62,259,343,349-367；scripts/sbom.mjs:165,193-227                                                     | contract        | medium   | 三个发布可追溯性门禁**作用域窄于自述**。① check-reproducible `:18` 硬编码 `dist-weapp`（未用 `publishEntries().distDir`，而 build-weapp:15 用了），只哈希 dist **不含 types/**；`:106` 无文件数下限，**两侧同为 0 文件时判「可复现」**。② release-manifest `:62` previous 默认等于 out，`.release/` **未被跟踪**（git ls-files 计数 0）且 `:259` 自写 `*` 自忽略 → **CI 永远没有上一版清单**，`:349` licenseChanges 恒为 `{added:全部, removed:[], changed:[]}`，且该字段**只报告不阻断**；tarball 双向差集（:292-299）是真会咬的部分。③ sbom:165 与 release-manifest:343 的「运行时依赖必须为零」**只数 `pkg.dependencies`**，optional/peer 不计；components 仅取直接 devDependencies 且全标 `scope:'excluded'`，**传递依赖许可证明确不扫**                                                                                                                                                                                                                                                                                                                                    | 分片实测（硬编码路径 + .release 未跟踪 + 依赖枚举）；空产物/CI 无基线后果为推断                                                                                                                                     | distDir 改调 publishEntries 并纳入 types/，加文件数下限；license 基线改从已发布 npm 包或上一 tag 取，变更即阻断；零依赖断言覆盖 optional/peer                                                           | 改 license 基线来源需 Release Owner 确认。**与 F-6 联动**                                         |
| S6-11 | scripts/size.mjs:28,30-31,192；scripts/size-baseline.json:2                                                                                                              | maintainability | low      | `:192` 增长判定为 `delta > 2048 && ratio > 0.03`（**AND**）→ 相对基线 114625B，任何 ≤3%（≈3438B）的增长无论绝对值多大都放行，硬预算 122880B 之前存在约 **3.4KB 免检带**；持续小幅膨胀可长期不被察觉。**基线重锚无守卫**：size-baseline.json 仅 1 次提交（5e3212f），无版本绑定，`.github/` 下**无 CODEOWNERS** → 任何人改基线即可消解增长告警。types/ 字节只报告不入预算。当前产物 114616B，delta −9，增长分支未触发。**fail-closed 部分有效**：基线缺失/损坏/非正数即失败，--budget 下未解析 require 即失败                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 分片实测（阈值/基线值/产物值/提交数/CODEOWNERS 缺失）；累积膨胀后果为推断                                                                                                                                           | AND 改 OR（或双阈值分别告警）；基线加版本字段与 CODEOWNERS 保护；types/ 纳入预算                                                                                                                        | 收紧阈值可能立即使当前产物变红，需先量测再定阈值                                                  |
| S6-12 | scripts/docs-lint.mjs:26,88,92,107-108,119-120,138,146,156,167；docs/README.md:5；scripts/check-module-docs.mjs:68-70,116,122                                            | documentation   | low      | **文档门禁自述与作用域不符**。① docs-lint 恒真/空作用域分支：`:107-108` 剥掉 `#` 后只查文件存在 → **锚点从不校验**（12 份含锚点链接的文件不受检，docs.test.ts 反而校验）；`:119-120` flushTable 只与首行比列数，**单行表 slice(1) 为空 → 恒真**；`:88` `prev && lvl>prev+1` 使首个标题级别不受检；`:92` 要求行首尾均为 `\|` 否则整行不入表；**无分隔行校验**（以上四项当前命中数均为 0）。`:138` 索引未登记、`:146` PRD 缺失均只 warn，而 docs-check.yml:27 **不带 --strict**，`:167` 使全部 WARN 永不阻断；`:156` AC 正则要求 ≥5 个**未勾选**框，**全部勾选后该规则反而失效**。② `docs/README.md:5` 称「docs-lint 对缺失 wiki 文档记 WARN」——**无此规则**，wiki 只是被 IGN 剪枝。③ vendored check-module-docs 多处空转：`:68-69` ledger 指向不存在的 TOOL_ROOT/docs/libraries/README.md → ledgerIssues **恒返回 []**；`:70` 残留 `'Gantry'` 别名；`:116` NOTICE 要求 Apache（本仓 MIT，因 NOTICE 缺失+exempt 而不触发）；config 的 `layout` 键**从未被读取**；L1 下 L2/L3 分支全 inert。**③ 的「PASS」断言已被主会话证伪，见下方纠正**；模块归属问题以 **S9-01/02/03/05** 为准 | 分片实测（各恒真分支当前命中数、README 原文、diff 无差异）；**PASS 断言错误**                                                                                                                                       | docs-lint 补锚点校验与分隔行/单行表判定；CI 加 --strict 或把索引/PRD 升为 err；AC 规则改「≥5 个 AC 项（不限勾选态）」；修正 docs/README.md:5；module-docs 删 Gantry/layout 死键、ledger 缺失时显式 skip | 加 --strict 会把现有 WARN 变红，须先清零；vendored 文件改动须走上游同步流程                       |

#### S6 报告的一处误判（主会话纠正，留痕）

S6-12 ③ 声称 `node scripts/check-module-docs.mjs --module . --strict` 实测输出 `module-docs: PASS | modules 1 | findings 0`、exit 0。
**主会话复测：exit 1，ENOENT 崩溃**（无参与 `--module . --strict` 两种调用均 exit 1）：

```
Error: ENOENT: no such file or directory, open 'D:\WorkSpace\UnitSeek\TallyStore\tools\module-docs.config.json'
    at file:///D:/WorkSpace/UnitSeek/TallyStore/scripts/check-module-docs.mjs:18:30
```

S6 关于「vendored 与 governance **逐字节相同**（diff 无差异）」的部分**是对的**，主会话已复核。
两者并不矛盾，反而解释了机制：`TOOL_ROOT = dirname(script)/..` 是**相对脚本自身位置**解析的——
vendored 副本的 TOOL_ROOT = 仓库根 → `tools/module-docs.config.json` 不存在 → 崩溃；
governance 原件的 TOOL_ROOT = governance → 该路径存在 → 通过。
**同一份代码，仅因所在目录不同就一个崩溃一个通过**，这强化了 S9-05「vendored 副本是纯冗余且必然崩溃，应废弃」的结论。
S6 很可能把 governance 那次调用的输出误记到了 vendored 名下。台账采用主会话复测值。

### S7 · bench / examples / CI（6+46 脚本 / 5 workflow / 35 镜像）

**镜像一致性实测**：`dist-weapp` 与 `miniprogram_npm` 逐文件 sha256 → **35/35 全等、0 差异、0 单边文件**；`.gitignore` 不忽略 miniprogram_npm → CI 的 `git diff + git status` 双校验**无 gitignore 盲点**。
**SHA pin 实测**：18 个 uses，**14 个 pin 到 40 位 SHA、4 个浮动 @v4**。
**remote 核实（纠正任务前提）**：origin **存在**且可达，但 develop/main **均停在 5e3212f**，本地 HEAD 领先 **23** 个提交、落后 0；`docs-check.yml / module-docs.yml / wiki-sync.yml` 都在这 23 个**未推送**提交里。

| 编号  | 文件:行                                                                                  | 类别            | 严重度 | 判定                                                                                                                                                                                                                                             | 证据                        | 建议动作                                              | 动工门槛                  |
| ----- | ---------------------------------------------------------------------------------------- | --------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- | ----------------------------------------------------- | ------------------------- |
| S7-01 | .github/workflows/module-docs.yml:23-24；wiki-sync.yml:20-21                             | security        | medium | 4/18 个 uses 浮动 `@v4` 未 pin SHA，且 checkout 无 `persist-credentials:false`；wiki-sync 持 contents:write 并以 token push wiki。「已 pin SHA」声明对这 2 个 workflow 不成立                                                                    | 分片实测                    | pin 到 40 位 SHA + persist-credentials:false          | 低                        |
| S7-02 | .github/（无 dependabot/renovate/codeql/dependency-review）；ci.yml:111；release.yml:123 | security        | medium | 全仓无 Dependabot/Renovate/CodeQL/dependency-review；唯一依赖安检是 `pnpm audit --audit-level high`（忽略 moderate/low，无 --prod）                                                                                                              | 分片实测                    | 增 dependabot.yml + CodeQL + PR dependency-review     | 低                        |
| S7-03 | .github/workflows/release.yml:20-22,28-34,208-212                                        | security        | medium | release job 无 GitHub environment/审批；workflow_dispatch 可在任意 ref 触发；dry_run 也授 contents:write+id-token:write；发布仅靠 npm 侧 stage 2FA 兜底                                                                                          | 分片实测                    | 加 environment 保护 + job 级最小权限                  | 中                        |
| S7-04 | bench/baseline.json(meta.probeStart/End)；bench/RUNBOOK.md:11,68-71                      | performance     | medium | 基线探针 start 455215 / end 304923 ns/op（**同一次运行内 33% 漂移** > 25% 容差），采于共享 win32 笔记本；RUNBOOK 要求的固定硬件重锚未完成；bench 不进任何自动门禁 → 性能阻断纯人工、无执行记录                                                   | 分片实测(meta) + 推断(掩盖) | 按 RUNBOOK 固定硬件重锚并归档 report.json             | 中                        |
| S7-05 | examples/miniprogram/e2e/automator.mjs:64-83；package.json:79-87；ci.yml:75-77           | test            | medium | 真机/DevTools **未验**：miniprogram-automator 不在 devDeps → `e2e:devtools` SKIP 且 exit 0；automator 仅覆盖 index +1/-1；Node 冒烟自写完整 package.json，**绕过镜像真实 `{"type":"commonjs"}` 的 require 解析**；release 以 host 模拟充当验收 5 | 分片实测 + 推断             | automator 入 devDeps、扩覆盖、发布前强制真机 artifact | 中                        |
| S7-06 | .github/workflows/docs-check.yml:4-5                                                     | maintainability | medium | push 仅 `branches:[main]`，与 S9-08 同类；主开发分支 develop 直推不跑 docs-lint（module-docs/wiki-sync 的 push 含 develop）。该 workflow 尚未推送，缺口为潜伏态                                                                                  | 分片实测                    | push branches 增 develop                              | 低                        |
| S7-07 | .github/workflows/release.yml:96-97（对照 ci.yml:95-105）                                | contract        | low    | release 边界门禁只做正向扫描，缺 CI 的**反向 fixture 防空转探针**；release 可任意 ref dispatch 而不要求 CI 已验证检查器。P1-1 其余门禁核实已等价                                                                                                 | 分片实测                    | release 镜像 fixture 探针                             | 低                        |
| S7-08 | .github/ISSUE_TEMPLATE/bug_report.yml:10,92；feature_request.yml:11,49                   | documentation   | low    | 链接指向 `skills/tallystore`，该目录已在提交 9ee5cea 删除并迁至 `.agents/skills`；当前 remote main 仍有旧目录故暂可解析，**23 个未推送提交落地 main 后将 404**                                                                                   | 分片实测                    | 链接改 `.agents/skills/tallystore`                    | 低                        |
| S7-09 | bench/RUNBOOK.md:73-74                                                                   | documentation   | low    | 声称「入库基线尚未包含 Skyline 合并 case」，但 baseline.json 的 integrations 已含 `page: skyline same-tick setState x2 -> 1 setData`（54 cases 之一）→ 陈述过时                                                                                  | 分片实测                    | 删除/更新该注记                                       | 低                        |
| S7-10 | bench/README.md:165（对照 run.mjs:37-38）                                                | documentation   | low    | 指示「新增 suite 时同步更新 SUITE_FILES 与 ALL_SUITES」，但 SUITE_FILES 已由 ALL_SUITES **单一来源派生**，只需改 ALL_SUITES                                                                                                                      | 分片实测                    | 更正说明                                              | 低                        |
| S7-11 | bench ×3 / examples ×4 / release.yml:3                                                   | style           | low    | X-1 同类残迹本片新增 **8 处明确 + 2 处疑似**（疑似：index.wxml:36、RUNBOOK.md:73 的 prose 异常空格）                                                                                                                                             | 分片实测                    | 归入 **X-1** 统一处置                                 | 疑似 2 处需人工判定后再动 |
| S7-12 | .github/workflows/wiki-sync.yml:3-10                                                     | maintainability | low    | push 触发 + contents:write 但**无 concurrency 组**；连续推送会并发 clone/push wiki，第二次 non-fast-forward 被拒 → job 红                                                                                                                        | 分片实测 + 推断             | 加 concurrency 组                                     | 低                        |

### S8 · 文档对齐（主会话承担）

**先说结论：大量声明经核对属实，不虚报漂移。** 已验证为**正确**的有：
13 个钩子（`HookArgsMap` 键集实测 13）、8 个 ErrorCode、`src/plugins.ts` 4 个运行时符号、
分层方向 `types ← core ← {integrations, plugins}`（core→integrations 仅出现在 `core/index.ts` 装配导出，types 层只有 `import type`，integrations 不碰 plugins）、
四档生产判定顺序、`__DEV__` 优先级、**API.md 默认值表 20 余项逐条对上**
（`enabled/deep ?? true`、`productionHandler ?? 'warn'`、`notify.* ?? false`、`maxSubscribers ?? 50`、`onLimit ?? 'evict-oldest'`、`schedule ?? 'auto'`、`sink ?? console`、`sampleRate ?? 0`、`restore ?? true`、`clearOnUninstall ?? false`、`debounce ?? 0`、`key=tallystore_${store.name}`、`maxPayloadBytes ?? 1048576`、`backgroundUpdates` 经 `!== false` 即 true、快照 `min(?? 1MB, 状态×2)`）、
版本号载体一致（package.json 与 docs/versions/current.json 均 0.1.0；26 处「可疑版本」全是基础库/Node/夹具版本，非库版本漂移）、
文档内命令与路径 **0 处失效**（33 份 md 全量探针）。

| 编号  | 文件:行                                                                               | 类别          | 严重度   | 判定                                                                                                                                                                                                                                                                                                                                                                                              | 证据                        | 建议动作                                                                                                | 动工门槛                                                                                |
| ----- | ------------------------------------------------------------------------------------- | ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| S8-01 | docs/ARCHITECTURE.md:113-114                                                          | documentation | medium   | **文本结构损坏**：一个句子被削成 markdown 列表项——`…必须走 persistencePlugin 的 schemaVersion` 后空行接 `- migrations。快照由调用方…`，渲染成断裂列表                                                                                                                                                                                                                                             | ✔复核                       | 还原为连续句子（与 API.md:193 同段落对照可恢复语义）                                                    | 属 X-1 同批，但**结构**损坏需单独还原，不只是补 ID                                      |
| S8-02 | docs/ARCHITECTURE.md:129                                                              | documentation | medium   | 小标题 `**为什么插件实现放在 plugins/、入口放在 plugins/？**` 两个路径**完全相同**，自相矛盾                                                                                                                                                                                                                                                                                                      | ✔复核                       | 按 :42-45 的实际口径改为「实现在 `plugins/`、聚合入口在 `plugins.ts`」                                  | 需确认原意（推断为 `plugins.ts`）                                                       |
| S8-03 | docs/ARCHITECTURE.md:151                                                              | documentation | **high** | 「覆盖率阈值 98%（**核心模块实测 100%**：lines/statements/functions/branches），CI 阈值 98%」——**可证伪且为假**：核心覆盖清单实测 pass=2 / exception=5 / exceptions=16。同行还写着「不在文档固化易漂移数字」，且 98% 重复两次                                                                                                                                                                     | ✔复核（基线 manifest 实测） | 删除「实测 100%」断言，改为指向 manifest；去掉重复的 98%                                                | 与 S5-02/S3-01/S3-03 联动：豁免理由失真正是「100%」的来源                               |
| S8-04 | docs/ARCHITECTURE.md:161-164                                                          | documentation | medium   | CI 流水线描述**顺序错 + 漏项**：文中把体积门禁排在发布面断言之后，实际在测试之前；且漏掉示例同步、docs/examples 一致性、核心覆盖清单、双渲染器冒烟、分包边界、artifact 上传                                                                                                                                                                                                                       | ✔复核（逐行读 ci.yml）      | 按 ci.yml 实际步骤顺序重写                                                                              | 纯文档                                                                                  |
| S8-05 | docs/ARCHITECTURE.md:147 vs docs/PERFORMANCE.md:144-145、docs/requirements/PRD.md:542 | documentation | medium   | **政策自相矛盾**：ARCHITECTURE 声明「文档不写实测字节数」，PERFORMANCE 却写「当前 raw 93.3KB / gzip 38.5KB」，PRD:542 写「当前锚定：raw 约 114.6KB」且**未标版本与测量日期**——而标注要求正是该句自己提出的                                                                                                                                                                                        | ✔复核                       | **见分叉 F-4**                                                                                          | 需先裁定政策口径，再决定改政策还是改数字                                                |
| S8-06 | docs/COMPATIBILITY.md:120-121 vs src/core/store/utils.ts:58                           | documentation | low      | 文档绝对禁止「不要写裸 `typeof`」，而库自身在 :58 刻意写裸 `typeof __DEV__`（有 try/catch + 注释说明打包器文本替换需要裸标识符）                                                                                                                                                                                                                                                                  | ✔复核                       | 文档补例外口径：「探测**未声明**全局用 globalThis+try/catch；构建期注入标志必须裸标识符并包 try/catch」 | 纯文档；**不是代码缺陷**（我最初的怀疑已被 utils.ts:40-77 证伪）                        |
| S8-07 | docs/API.md:46,295 vs :25-28                                                          | documentation | medium   | 文档**自相矛盾**：:46 称 ErrorCode 是「const 对象 + 联合类型」、:295 列入 stable，但 :25-28 的入口一览里没有它；运行时实测 undefined                                                                                                                                                                                                                                                              | ✔复核                       | 归入 **分叉 F-3** 统一裁决                                                                              | 与 S2-04/S5-08 同源，不重复计严重度                                                     |
| S8-08 | docs/API.md:199-201                                                                   | documentation | low      | `use(plugin)` 条目尾部**重复子句**：「开发期告警；生产期经 onError 上报（不静默），仍返回等效卸载函数；**开发期告警并返回一个等效的卸载函数**」——末句与前文重复，疑为合并残留                                                                                                                                                                                                                     | ✔复核                       | 删除重复末句                                                                                            | 纯文档                                                                                  |
| S8-09 | docs/API.md:348；src/types/plugin.ts:94                                               | documentation | low      | 两处都写告警消息含「**最大字段**」（单数），实际 `PAYLOAD_WARN_TOP_FIELDS = 3`，消息 `slice(0,3)` 列**前 3 个**字段                                                                                                                                                                                                                                                                               | ✔复核                       | 改为「最大的 3 个字段」                                                                                 | 纯文档                                                                                  |
| S8-10 | src/core/utils/helpers.ts:98 vs src/plugins/persistence.ts:33-37                      | documentation | medium   | **注释与实现不符**：helpers 声称 estimateJsonBytes 由「载荷守卫 / **配额告警**共用」，但配额告警走 persistence 自己的 `utf8BytesOf`（:37），persistence 只从 helpers 导入 `isPlainObject`；:35 注释还自认「抽取共享 helper…**不在本批 write scope**」。真实共用方是**载荷守卫与 $snapshot 体积校验**。同一套 UTF-8 折算因此有**两份实现**（索引循环 vs for...of），两处注释对热路径取舍的说法相反 | ✔复核                       | 修正 helpers:98 的共用方；评估是否抽共享 helper（消除双实现漂移）                                       | 抽 helper 属源码改动，需批准；仅改注释则低风险                                          |
| S8-11 | src/plugins/persistence.ts:22-23                                                      | documentation | low      | 注释称配额阈值「接近（**≈88%**）」，实际 `900*1000 / 1048576 = **85.8%**`；同仓 `DEFAULT_MAX_PAYLOAD_BYTES`/`SNAPSHOT_DEFAULT_MAX_BYTES` 都用 1024×1024，口径不一致（88% 隐含 1MB=1,024,000）                                                                                                                                                                                                     | ✔复核（算术）               | 改为 ≈86%，或统一 MB 口径后重算                                                                         | 纯注释；若统一口径则涉及常量语义                                                        |
| S8-12 | docs/requirements/ENTERPRISE-READINESS-REVIEW-2026-10-28.md                           | documentation | medium   | 前评审文档**三处自相矛盾**：①自称「临时审查文档，未纳入 Git 提交」但**实为 tracked**；②声称「全仓无 Paleocraft 引用」而自身含 4 处；③附录 A 仍写 `bench:compare # exit 2: missing .baseline.json`，而 §1.1 已称路径修好。另：头部 `main/cd9b91d/tag v0.1.0` 与 §9 的 `6ebf218` **均为不可达孤儿提交**；P0-2「无 remote/push/npm publish」已全部过时                                               | ✔复核                       | 按「历史记录」定位重写头部状态声明，或标注为历史快照并加过时说明                                        | **见分叉 F-5**：历史报告的数字（114,616B 等）与当前实测**完全一致**，属可保留的历史计数 |

### S9 · 门禁 vendored 残留 / 发布态（主会话新增片）

| 编号  | 文件:行                                                                                                          | 类别            | 严重度   | 判定                                                                                                                                                                                                                                                                                                                                                                                                                                       | 证据                               | 建议动作                                                                                                                                        | 动工门槛                                              |
| ----- | ---------------------------------------------------------------------------------------------------------------- | --------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| S9-01 | AGENTS.md 常用命令表；根因 ../governance/tools/check-module-docs.mjs:8,13,88,122                                 | bug             | **high** | AGENTS.md 记载的 `--module .` 被解析成 **UnitSeek 工作区根**（`WORKSPACE = dirname(governance)` = `D:/WorkSpace/UnitSeek`），于是模块名认成「UnitSeek」、9 份文件在错误目录里找 → **9 条假缺失**，且 **exit 0 从不阻断**。实测 9 份文件全部存在（10585/2512/4251/1065/65919/3154/6373/10082/2450 B）。**门禁同时空转与误报**                                                                                                               | **✔复核**（含 4 种调用对照实测）   | AGENTS.md 命令改 `--module TallyStore`。**实测 D（带 --config）与 E（不带）均 PASS / findings 0**；试法 A（只补 --config、仍用 `.`）**无效**    | 改 AGENTS.md 一行；governance **只读不改**            |
| S9-02 | scripts/check-module-docs.mjs:18                                                                                 | bug             | medium   | vendored 副本从 `tools/module-docs.config.json` 读配置，实际在 `scripts/` → **ENOENT 崩溃，exit 1**。git log 有 `e4052c0 ci: fix module docs config lookup`，说明修过但没修到 vendored 副本                                                                                                                                                                                                                                                | ✔复核                              | 配置路径改 `scripts/`，或废弃 vendored 副本统一走 governance                                                                                    | 需先裁定保留哪一份（见 S9-05）                        |
| S9-03 | scripts/check-module-docs.mjs:39                                                                                 | bug             | medium   | 硬性要求 **6 份本项目不存在的外来文档**：`docs/guides/getting-started.md`、`docs/reference/configuration.md`、`docs/architecture/architecture.md`、`docs/releasing.md`、`docs/guides/faq.md`、`docs/guides/migrations.md`                                                                                                                                                                                                                  | ✔复核                              | 换成 TallyStore 实际文档基线                                                                                                                    | 与 S9-02 同批                                         |
| S9-04 | scripts/sync-wiki.mjs:18-23                                                                                      | bug             | medium   | `ROOT_PUBLIC` 是**另一个项目**的文件名清单（`non-spring.md`/`kotlin.md`/`spi.md`/`id-selection.md`/`cli.md`…，governance 配置里紧邻的 `unitseek-spring-boot-starter` 佐证来源）；TallyStore 实际文档是大写 `API.md`/`ARCHITECTURE.md`，`Set.has` 大小写敏感全不匹配 → `isPublic` 只放行 `requirements/PRD.md`，**wiki 只镜像 1 份**（实测 wiki 仅 Home.md 161B + requirements-PRD.md 65919B，后者与源文件逐字节相同）。docs/ 实有 17 份 md | ✔复核                              | **归并至 S6-01**（同源，严重度以 S6-01 的 high 为准，不重复计）；S6-01 另查出无最小页数断言、workflow 删光 wiki 后推送、**内部 PRD 全文被公开** | 改门禁脚本，需批准；改后 wiki 页数会从 2 增至十余页   |
| S9-05 | scripts/module-docs.config.json vs ../governance/tools/module-docs.config.json:148                               | maintainability | low      | 同一 TallyStore 条目存**两份**（内容当前逐字段一致：L1/MIT/ts/layout ts/三 require false/同 exempt）→ 无单一真相，将来必漂移。另：本仓 `defaults.license = "Apache-2.0"` 在 MIT 仓里，但**实测不咬**（governance 有显式 TallyStore 条目，走不到 defaults）                                                                                                                                                                                 | ✔复核                              | 裁定单一真相归属；本仓 defaults 改 MIT 或删                                                                                                     | governance 只读；若以 governance 为准，本仓副本应废弃 |
| S9-06 | .release/release-manifest.json；package.json repository.url；git remote                                          | contract        | **high** | **发布态漂移六项**：①npm 上**已发布**（前评审「未 publish」已过时）；②本地 tarball 与线上 artifact **sha1 不符**；③manifest `gitHead=cd9b91d…` 是**不可达孤儿**（`merge-base --is-ancestor` 证否）；④本地领先 remote **23 个提交**未推送；⑤残留 `0.0.0-smoke` 阶段产物；⑥`repository.url` 用大写 `TallyStore`，实际 remote 与已发布包均为小写                                                                                              | ✔复核（①③④⑥ 实测；② 来自基线比对） | **见分叉 F-6**：发布态属不可逆动作，必须逐项拆开确认                                                                                            | **不得捆绑执行** push/merge/tag/publish               |
| S9-07 | AGENTS.md、docs/README.md、docs/requirements/ENTERPRISE-READINESS-REVIEW-2026-10-28.md、docs/requirements/PRD.md | style           | medium   | `format:check` 在**干净工作树**上 exit 1，4 份 md 不合规。逐字节 diff 定位根因为 **markdown 表格列宽 padding**，非行尾（本仓 `.prettierrc.json` 是 `endOfLine: "lf"` + `.gitattributes * text=auto eol=lf`）                                                                                                                                                                                                                               | ✔复核                              | `prettier --write` 这 4 份                                                                                                                      | 属写操作，需批准；与 X-1 **不同源**                   |
| S9-08 | .github/workflows/ci.yml（on.push.branches）                                                                     | bug             | medium   | push 仅 `branches:[main]`，主开发分支 **develop 直推不跑 CI**；PR 才跑。与 S7-06（docs-check）同类                                                                                                                                                                                                                                                                                                                                         | ✔复核                              | push branches 增 develop                                                                                                                        | 改 CI，需批准                                         |
| S9-09 | src/core/errors/TallyStoreError.ts:26-41                                                                         | documentation   | low      | **悬空 TSDoc**：:26-36 是类不变量文档块，紧接 :37-41 第二个文档块，然后 :42 是 `function serializeCause` → 不变量文档**附着到了 serializeCause**，而 :71 的 `export class TallyStoreError` **没有附着文档**                                                                                                                                                                                                                                | ✔复核                              | 把类不变量块移到 class 声明正上方                                                                                                               | 纯注释移动；与 S2-01 同文件，宜同批                   |
| S9-10 | jest.config.js:12；scripts/check-reproducible.mjs:3；.github/workflows/ci.yml:56,68 等                           | style           | low      | X-1 损伤在**配置与门禁载体**上的落点（jest 转译模式取舍注释、可复现构建验收标签、CI 步骤标签）                                                                                                                                                                                                                                                                                                                                             | ✔复核                              | 归入 **X-1** 统一处置                                                                                                                           | —                                                     |

---

## 4. 待裁决分叉

每条给出推荐与理由。**未选的不补做。**

### F-1 · 文本损伤的恢复口径（X-1，140 行 / 69 文件 / 29 空格）

| 选项          | 做法                                                                                                                                                                               | 代价         | 风险                                                         |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------ |
| **A（推荐）** | 你提供外部正本（UnitSeek 主仓或拆分前来源），按 140 行清单**逐条回填原 ID**                                                                                                        | 需你给素材   | 最低：恢复真实追溯链                                         |
| B             | 我按上下文 + **§2.2 的实证锚点**重建：11 处 `/**  / AS-xx` 可确定该测试对应的 AS 编号，3 处 `/017`、`/024`、`/009` 尾号可确定部分真实 FR 号（三位零填充），据此反推 PRD 的 FR 体系 | 我可独立完成 | 中：只能恢复**部分**真实编号，其余需新编，仍可能与原体系不符 |
| C             | 只清除残留空格/斜杠，**不补内容**                                                                                                                                                  | 最小改动     | 高：永久丢失 29 条需求↔验收追溯链                            |

**推荐 A**，理由：损伤早于本仓全部历史，git 内无正本；`FR-DECISIONS` 存活证明原体系确有 FR 编号，凭空重编会与既有引用（如 `coverage-manifest.mjs:235`）冲突。
若拿不到正本，退 **B**——v5 普查新挖出的 `AS-xx` 配对与 `/0NN` 尾号使 B 从「纯重编」升级为「部分实证恢复」，可行性比 v4 时高。但需你确认「重建 FR 编号体系」这一口径。

**无论选哪个，3 处非注释落点必须优先修**（进入用户可见输出 / CI 归档物）：
`check-docs-version.mjs:125` 报错串、`core-coverage-exceptions.json:2` 的 `$schema`、`dual-renderer-smoke.mjs:96` 的归档 notes。

### F-2 · 异步 action 中 `this.state` 写入的通知语义（S1-03）

- **A（改码对齐文档）**：onMutate 在非 dispatch/非 batch 时调度通知 → 四处文档不变，行为变为「await 后逐次立即通知」。
- **B（改文档对齐实现）**：把 GUIDE:99 / API:213 / PERFORMANCE:42 / core-semantics §2 四处改为「同步段末 + settle 补发」口径。

**推荐 A**：四处文档一致承诺逐次通知，且 `setState` 形态已经是逐次（实测 4 次）——同一 action 内两种写法语义不同本身就是缺陷；PRD:344 要求「所有写入形态行为一致」。
**但**：ActionManager.ts:187-188 注释把 settle 口径写成设计意图，改码需评审 `onlyOnChange` 去重交互。**这条是语义基线裁决，不是单纯 bug 修复。**

### F-3 · `ErrorCode` 是否作为运行时值导出（S2-04 / S5-08 / S8-07）

- **A（推荐，导出值）**：`core/index.ts` 增 `export { ErrorCode }`，翻转 `distWeapp.test.ts:27`，同步 `api-snapshot.json` + CHANGELOG 分级；API.md:46/:295 保持不变，:25-28 入口一览补上。
- **B（保持 type-only）**：改 API.md:46 为「仅联合类型，码为字符串字面量」、:295 调整表述，保留测试断言，并结掉 :26 的悬案注释。

**推荐 A，有决定性理由**：`ErrorCode` const **已经在 dist 模块里被实例化**（`core/errors/TallyStoreError.js` 内 `const I={...}`，且该模块已被主入口 require），导出它**几乎零额外字节**；而 B 会迫使消费者硬编码字符串来比对 `err.code`，与 API.md:250「错误码是稳定契约」相悖。

### F-4 · 「文档不写实测字节数」政策（S8-05）

- **A（推荐，收紧政策表述）**：ARCHITECTURE:147 改为「**易漂移的实测值不写死在正文，需标注版本与测量日期或指向命令**」，然后给 PERFORMANCE:144-145 与 PRD:542 补版本/日期标注。
- **B（严格执行原政策）**：删掉 PERFORMANCE 与 PRD 里的所有实测字节数，只留 `pnpm run size` 指引。

**推荐 A**：原政策的意图是防漂移（同页 :151 就写着「不在文档固化易漂移数字」），而 PRD:542 自己已经提出了「标注版本与测量日期」这个更精确的口径——A 是把两处统一到 PRD 的口径，B 会丢掉有用的量级参考。

### F-5 · 前评审文档的定位（S8-12）

- **A（推荐）**：保留为**历史快照**，头部加「本报告为 2026-10-28 的历史快照，其中发布态结论已被 2026-11-17 评审推翻，见本台账」，并删掉「未纳入 Git 提交」这句假声明、修掉 Paleocraft 自相矛盾与附录 A 过时命令。
- **B**：整份重写为当前状态。

**推荐 A**：它的**数字与当前实测完全一致**（114,616B / 63 suites / 1141 tests / 99.84 等逐项吻合），属可保留的历史计数；重写会丢掉「当时为什么判 No-Go」的决策留痕。

### F-6 · 发布态漂移的处置（S9-06）

**这是不可逆动作，必须逐项拆开选，不捆绑。** 各项独立：

1. 修 `package.json` 的 `repository.url` 大小写（本地可逆）
2. 重生成 `.release/release-manifest.json` 使其指向可达提交（本地可逆，但会改 tarball 记录）
3. 清理 `0.0.0-smoke` 残留（需先确认是谁的在制品）
4. **push 23 个提交到 origin**（影响共享状态）
5. **合并到 main**（影响共享状态）
6. **打 tag**（影响共享状态）
7. **npm publish**（不可逆）

**推荐**：本轮只做 1–3（本地可逆），4–7 **一律不动**，等你单独逐项授权。
理由：本地 tarball 与线上 artifact sha1 不符，说明「线上发布的到底是什么」尚未查清；在查清前 push/tag/publish 会把不对称固化。

### F-7 · 覆盖率门禁与豁免清单的处置（S3-01 / S3-03 / S5-02 / S6-03）

- **A（推荐）**：三件一起做——
  1. 把 5 条名不副实的豁免（visibility:165、connect:223、with-store:94/213/400）**改判 coverage-gap 并补测试**，补完后删除豁免；
  2. **堵降级路径**：`jest.config.js:45` reporters 补 `'json'`，且 `coverage-manifest.mjs` 在 `finalFresh=false` 时 **exit 1 而非静默降级**（否则一条登记可豁免整文件整指标）；
  3. 给 manifest 增加「理由真伪 / 归属 / 陈旧」的可执行校验，并把 CORE_MODULES 从硬编码 7 文件改为按目录派生 + 显式豁免。
- **B**：只改 kind 为 coverage-gap 登记债务，不补测试、不堵降级。

**推荐 A**：这 5 条正是 ARCHITECTURE:151「核心模块实测 100%」假声明的来源；只改 kind 会让「100%」继续站不住。
而 S6-03 的降级路径更严重——**它让「行级校验」这个门禁在 AGENTS.md 推荐的命令下根本不执行**，
当前 29 个受测文件里 22 个本就不受核心 100% 约束，叠加降级等于核心覆盖率保证大面积失效。
**注意顺序**：第 3 步扩围会立即暴露新缺口，必须与补测同批，否则 CI 直接红。

### F-8 · vendored 门禁脚本的归属（S9-02 / S9-03 / S9-04 / S9-05）

- **A（推荐）**：以 **governance 为单一真相**，废弃本仓 vendored 的 `check-module-docs.mjs` 与 `module-docs.config.json`，AGENTS.md 命令改 `--module TallyStore`（实测 PASS）；`sync-wiki.mjs` 因是 TallyStore 专用，**必须本地适配** ROOT_PUBLIC。
- **B**：以本仓为真相，修好 vendored 副本的配置路径与文档基线，governance 侧不再调用。

**推荐 A**：governance 配置已有正确的 TallyStore 条目且实测 PASS，本仓副本**必然崩溃**。
v5 复核给出了决定性机制：两份脚本**逐字节相同**，但 `TOOL_ROOT = dirname(script)/..` 相对自身位置解析——
vendored 落在仓库根故 `tools/` 不存在，governance 落在 governance 故存在。
**这不是「配置漂移」而是「同一份代码放错目录」**，修配置路径只是让它变成第二份会漂移的真相；废弃才是根治。
但 `sync-wiki.mjs` 是 TallyStore 专用，无论选哪个都必须本地适配（见 F-9）。

### F-9 · 公开面与跨仓链接（S6-01 / S6-02）

两个独立子问题，**都涉及「什么内容离开本仓」**，需你定口径：

**9a · PRD 是否允许进公开 wiki？**
现状：`sync-wiki.mjs` 的白名单是外来项目残留，导致**唯一被镜像的恰好是内部 PRD 全文（65919B）**，
而 17 份用户文档一篇都没进；workflow 还会先删光 wiki 仓再推送到公开 `.wiki.git`。

- **A（推荐）**：PRD **移出**公开镜像，白名单改为本仓实际用户文档（API/GUIDE/ARCHITECTURE/…），并加最小页数断言。
- **B**：PRD 允许公开，则只需补白名单 + 最小页数断言。

**推荐 A**：PRD 含内部需求编号、验收口径与发布决策留痕，默认不应公开；且「只公开 PRD、不公开用户文档」显然不是设计意图。
**但这是你的信息暴露面决策，我不替你定。**

**9b · governance 标准链接怎么改？**
现状：`AGENTS.md:17,18` 指向 `../governance/docs/standards/*.md`，**越出仓根**。
本机有同级 governance 故 docs-lint PASS；独立 checkout / CI 无该目录 → 死链 → **每个 PR 的 docs-check 必红**。

- **A（推荐）**：改为**外链 URL**（governance 仓的公开地址），并给 docs-lint 加「解析结果必须位于 ROOT 内，否则视为外链需显式标记」判定。
- **B**：在本仓 vendored 一份标准副本，链接改仓内相对路径。
- **C**：只给 docs-lint 加越界判定并**豁免这两条**（记为已知跨仓依赖）。

**推荐 A**：governance 是**只读参照**（你的既定约束），vendored 副本会立刻产生第二份真相——这正是 S9-05 的教训。
外链保留单一真相，且 CI 不再依赖本机目录布局。**需要你提供 governance 的公开 URL**（我不猜 URL）。

---

## 5. 我自己的误判与撤回

按「当场自报留痕」要求，记录本轮我自己犯的判定错误：

| #   | 我的错误                                                                                                                                                 | 纠正依据                                                                                                                                                                                                                | 处置                                                                                                                                                                                                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 损伤普查 v2 放宽正则，得出 **2657 行 / 163 文件**                                                                                                        | 「中文后空格接英文」把 `见 API.md` 这类正常中英混排全算进去；「字面量首空格」把 `` `state` 接受 `` 的闭合反引号算进去                                                                                                   | **作废该数**，未作为发现上报                                                                                                                                                                                                                                                       |
| 2   | 损伤普查 v3 仍过宽，得出 **333 行 / 97 文件**                                                                                                            | 抽样发现「块注释首双空格」是 JSDoc 正常缩进续行、「用例标题首空格」是 `join('  ')` 等正常缩进串、「md粗体后双空格」是 prettier 表格列对齐                                                                               | **作废该数**；v4 收紧到 7 类可判定形态，得 **122 行 / 62 文件**，并逐类抽样复核（**v4 后被 v5 取代，见 #9；122 是下界不是终值**）                                                                                                                                                  |
| 3   | 怀疑 coverage 证据过期（目录 mtime 2026-10-28）                                                                                                          | `coverage-final.json` / `core-manifest.json` **文件** mtime 实为 2026-11-17 21:36/21:38（基线跑出）                                                                                                                     | **撤回**；S3/S5 的覆盖率证据新鲜有效                                                                                                                                                                                                                                               |
| 4   | 怀疑 `a6a285d`（注释中译）引入文本损伤                                                                                                                   | 根提交 5e3212f 的 helpers.ts:98 已带双缺口，且每个提交 `FR-<数字>` 均为 0                                                                                                                                               | **撤回**；损伤早于本仓全部历史                                                                                                                                                                                                                                                     |
| 5   | 怀疑 `module-docs.config.json` 的 Apache-2.0 默认值与 MIT 冲突会生效                                                                                     | governance 配置 :148 有显式 TallyStore 条目（MIT），走不到 defaults；试法 E 实测 PASS                                                                                                                                   | **撤回**；改列为 S9-05 的「无单一真相」问题                                                                                                                                                                                                                                        |
| 6   | 怀疑 README:131 的四档生产判定与 :135 的 typeof 警告矛盾                                                                                                 | utils.ts:40-77 有 try/catch + 明确注释（打包器文本替换需裸标识符）                                                                                                                                                      | **未作为发现上报**；改列为 S8-06 的文档口径缺例外                                                                                                                                                                                                                                  |
| 7   | 用 `cmd \| head; echo "exit=$?"` 取退出码                                                                                                                | 取到的是 `head` 的退出码，不是 node 的                                                                                                                                                                                  | 重测：governance checker **exit 0**、vendored **exit 1**，台账用重测值                                                                                                                                                                                                             |
| 8   | 曾把 cd9b91d/6ebf218 说成「可能不存在」                                                                                                                  | `git cat-file -t` 返回 commit                                                                                                                                                                                           | 改口径为「对象仍存在，但不在 HEAD 可达历史里」，再用 `merge-base --is-ancestor` 证明不可达                                                                                                                                                                                         |
| 9   | **损伤普查 v4 漏了 4 类形态**，把 122 行 / 62 文件当成全量上报                                                                                           | S6 在 scripts 独立查出 19 处而 v4 只有 11 行；补 H/I/J/K 四类后 v5 得 **140 行 / 69 文件**，scripts 恰为 19，两路收敛；31 处新增逐条复核 0 误报                                                                         | **更正头条数字为 140/69**，并明确标注「11 类可判定形态的下界，不宣称穷尽」。这是同一类错误的第三次（v2 过宽、v3 过宽、v4 过窄），已记入长期教训                                                                                                                                    |
| 10  | **基线表把覆盖率命令记为 `test:coverage`**                                                                                                               | 产物证据：coverage-final.json 与 summary 同秒生成、manifest 17/17 `lineVerified:true`；而 `test:coverage` 的 reporters 不含 json，产不出 final                                                                          | 更正为 **test:ci 口径**并说明依据。**基线数值本身有效**（未走降级），但由此发现 S6-03 的静默降级陷阱                                                                                                                                                                               |
| 11  | 差点把「登记例外 16 条」自我纠错成 17 条                                                                                                                 | manifest 的 `exceptions` 是 **matched 条目**（17），登记数组长度是 **16**；差额来自 connect.ts 一条 statements 同时匹配 lines 指标                                                                                      | 两个数都写进基线表并标明口径，避免后续混淆。**原基线的 16 是对的，未误报**                                                                                                                                                                                                         |
| 12  | **§7.1 严重度计数凭手算**：先写「high（10）」实列 13，改后又写「medium（30）」实列 36，还凑了个「独立条目 79」的算式                                     | 写脚本机械解析本台账表格行：总 **92** 行、high **13** / medium **37** / low **42**（13+37+42=92 ✓）、无重号、每片 ≤12                                                                                                   | 全部换成机械统计值并附校验式。**这是「验收要实际计数」要求的直接违反，当场自报**；教训：任何汇总数都必须由脚本从载体重算，不得手算                                                                                                                                                 |
| 13  | **把自己的编辑当成 prettier 失败的根因**：看到 `format:check` 报 `scripts/build-weapp.mjs` 就断言「是我的编辑引入的，必须修」                            | prettier 的差异定位在 **line 101**（既有的 console.log 串接需折行），我的编辑只在 **67-68 行**；`git show HEAD:scripts/build-weapp.mjs` 单独跑 prettier 同样 warn                                                       | **当场更正**。真正的问题是 `format:check` 的 glob 根本不含 `scripts/**`，该文件在 HEAD 就不合规且从不被检出——升格为新发现 **N-01**（§8.3）。教训：归因前先把差异行号与自己的改动行号对齐                                                                                           |
| 14  | **基线表覆盖率四维标签错位**：写成 `lines 99.84 / stmts 99.08 / funcs 99.81 / branches 99.87`                                                            | jest 实际输出为 Statements **99.84** / Branches **99.08** / Functions **99.81** / Lines **99.87**                                                                                                                       | 已改为 `stmts 99.84 / branches 99.08 / funcs 99.81 / lines 99.87`。**数值本身无误，只是标签错配**；教训：抄多维指标必须逐列对名，不能按记忆顺序排                                                                                                                                  |
| 15  | **镜像 cause 探针传错参数位**：写成 `new TallyStoreError('m', code, {k:1})`，打出「传 cause 时 hasOwn=false、cause=undefined」，看上去像修复在镜像里失效 | 源码 :76 的签名是 `(code, message, context?, cause?)`——我把 cause 传进了 **context** 位。改为 `(code,'m',{ctx:1},{root:2})` 后三方对照全部符合预期                                                                      | **未据此上报任何缺陷**，当场声明怀疑探针并重读源码签名后重测。教训：写运行时探针前必须先核对构造函数签名，不能凭「message 在前」的惯例假设。（另：Node 在 Windows 把 `/tmp` 解析为 `C:\tmp`，与 Git Bash 的 temp 不同，首次 HEAD 对照因此 MODULE_NOT_FOUND，已改用绝对 temp 路径） |
| 16  | **把两条 `ls` 的输出看串**，一度以为 `miniprogram_npm/` 下除 `@unitseek` 外还有个游离的 `tallystore` 目录                                                | 那两行分别来自 `ls miniprogram_npm/`（→ `@unitseek`）与 `ls miniprogram_npm/@unitseek/`（→ `tallystore`）。`ls -la` 复核：该层只有 `@unitseek` 一项                                                                     | **未据此上报「意外状态」**，在同一轮内复核后向用户明说看串了。教训：多条命令的输出连排时，先按命令分段再读，不要把跨命令的行当成同一目录的并列条目                                                                                                                                 |
| 17  | **dirtyTracking 新用例里把两个 Reflect 调用顺序写反**：先 `preventExtensions` 再 `setPrototypeOf`，却断言换原型成功并上报                                | 目标已不可扩展时 Proxy 不变量**要求** `setPrototypeOf` 返回 false——实现是对的，用例是错的。全量跑出 **2 failed / 1167 passed**                                                                                          | 调换顺序并加「顺序不可颠倒」注释，另补一条独立的不变量锁。**未据此改实现**；教训：写不变量相关用例前先确认前置状态是否已让该操作合法失败                                                                                                                                           |
| 18  | **Map + Proxy 夹具缺品牌绑定**：`new Proxy(new Map(), { preventExtensions: () => false })` 直接当状态用                                                  | `instanceof Map` 通过但内部槽不认 Proxy 接收者，`indexInitialOwners`（dirtyTracking.ts:105）的 `for...of` 抛 `TypeError: Method Map.prototype.entries called on incompatible receiver`。全量 **1 failed / 1184 passed** | 先读 `isMapLike`（proxyCore.ts:28-30）确认判据是 `instanceof`，再在 node 里实测「get 陷阱把方法 bind 回真目标」可行，据此修夹具并留注释。**实现正确、夹具错**，未据此上报缺陷                                                                                                      |
| 19  | **清理隔离用例差点写成恒真断言**：初稿断言 `errors.some(e => e.message.includes('生命周期清理失败'))` 为 false                                           | 「生命周期清理失败」是 `console.warn` 的文案，不是 `onError` 的载荷；该断言无论实现对错都成立                                                                                                                           | 跑之前查 `onError` 签名（types/plugin.ts:39 为 `[error, source?]`），改为筛 `source === 'unbind'` 并断言恰 1 条 `TypeError`。属「测试假绿」类自查，未落成用例                                                                                                                      |
| 20  | **N-03 探针两处写法错**：① `mapGetters: ['x']` 指向不存在的 getter（该 store 的是 `doubled`）；② 把 `withPageStore(s, o)` 的返回值当页面配置用           | ① 声明校验在装饰期就抛错，落不进我要观察的 try；② 它返回的是**装饰器**，`pageB` 为 undefined，`.onLoad.call` 报 `Cannot read properties of undefined`                                                                   | 两处都在得出结论前改正（`{ x: 'doubled' }`、`withPageStore(s,o)({ data:{} })`），改正后才跑出 N-03 的证据。教训同 #15：探针先核对 API 形状                                                                                                                                         |

---

## 6. 覆盖对账与未覆盖面

### 已覆盖

| 分片 | 范围                                                       | 状态                                                                              |
| ---- | ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| S1   | src/core/store 13 文件                                     | 全文读 + 6 组 dist 探针                                                           |
| S2   | src/core 其余 10 文件                                      | 全文读 + 探针                                                                     |
| S3   | src/integrations 5 文件                                    | 全文读 + dist 探针 + 14 条例外逐条核对                                            |
| S4   | src/plugins + src/types 9 文件                             | dist 探针 + 只读 tsc 类型探针                                                     |
| S5   | tests 63 文件 / 1105 it 块                                 | 8 类机器筛全量 + 全文读 20 + 区间读 14                                            |
| S6   | scripts 21 mjs + 5 json                                    | **全部读完，0 skipped**；docs-lint 实跑、module-docs 实跑（结论经主会话复测纠正） |
| S7   | bench 6 + examples 46 脚本 + 5 workflow + 35 镜像 + 4 模板 | 全文读；镜像走 sha256 比对而非逐行                                                |
| S8   | 33 份 tracked md + JSON 载体 + wiki                        | 命令/路径全量探针 + 重点文档全文读                                                |
| S9   | 门禁 vendored + 发布态                                     | 4 种调用对照实测                                                                  |

### 明确未覆盖 / 证据边界

- **S5 未逐行读的 29 个行为套件**：8 类机器筛全过、无可疑信号，预算内不逐行读（清单见 S5 分片报告）。
- **真机 / DevTools 全部未验**：所有 e2e 与双渲染器冒烟均为 **Node 宿主模拟**。`miniprogram-automator` 不在 devDeps，`e2e:devtools` SKIP 且 exit 0（S7-05）。
- **GitHub 侧 CI 未发生**：3 个新 workflow 在未推送的 23 个提交里；「CI 绿」对它们是无依据断言。
- **推断项**：S1-07 真机栈格式、S3-06 成本量级、S3-07/S3-09 平台语义、S5-01 触发频率、S4-05 浮点/负数后果、S7-04 掩盖效应、S7-12 并发拒绝。
- **`../governance` 只读**：未做任何修改；S9-01 的修复落在 AGENTS.md 调用侧。
- **本台账自身**：已随 `24c9e21` 提交（新增文件）。实测 prettier 合规、`docs-lint` errors 0、9 个内部锚点全可解析；
  `format:check` 仍只报原有 4 份 md（零新增）。唯一残留是 `docs/README.md` 索引未登记（WARN，非 `--strict` 不阻断）。

---

## 7. 下一步

### 7.1 台账计数（机械统计本文件表格行，非手算）

**总计 92 行**，编号无重复，每片均 ≤12 行：

| 分片 | S1  | S2  | S3  | S4  | S5  | S6  | S7  | S8  | S9  | 合计   |
| ---- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ------ |
| 行数 | 12  | 8   | 11  | 6   | 9   | 12  | 12  | 12  | 10  | **92** |

| 严重度   | 行数   | 明细                                                                                                                                                                      |
| -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **high** | **13** | S1-01、S1-02、S1-03、S2-01、S3-01、S5-01、S6-01、S6-02、S6-03、S6-04、S8-03、S9-01、S9-06                                                                                 |
| medium   | 37     | S1-04、S2-02…S2-06、S3-02、S3-03、S4-01…S4-03、S5-02、S5-03、S6-05…S6-10、S7-01…S7-06、S8-01、S8-02、S8-04、S8-05、S8-07、S8-10、S8-12、S9-02、S9-03、S9-04、S9-07、S9-08 |
| low      | 42     | 其余（S1-05…S1-12、S2-07、S2-08、S3-04…S3-11、S4-04…S4-06、S5-04…S5-09、S6-11、S6-12、S7-07…S7-12、S8-06、S8-08、S8-09、S8-11、S9-05、S9-09、S9-10）                      |

校验：13 + 37 + 42 = **92** ✓

**其中 7 行是归并/交叉引用，不是独立发现**：S5-06→S6-09、S9-04→S6-01、S8-07 与 S5-08→S2-04（同一 ErrorCode 决策的文档面与测试面）、S3-11 / S7-11 / S9-10→X-1。
**独立可执行条目 = 85**。

**X-1 文本损伤**横跨全部 9 片、**140 行 / 69 文件**，单列头条，不重复计入各片严重度。

### 7.2 建议首批（**已于 2026-11-17 全部执行，见 §8**）

**互不依赖、纯本地可逆、且能立刻止住「假绿」的四条**：

1. **S9-01** — AGENTS.md 一个词 `.` → `TallyStore`，实测 PASS / findings 0，消除 9 条假缺失；
2. **S6-03** — reporters 补 `'json'` + `finalFresh=false` 时 exit 1，让核心覆盖门禁真的执行；
3. **S2-01** — build-weapp 补 `tsconfigRaw`，消除产物与测试的类字段语义分裂（**已实测产物缺陷**）；
4. **S8-03** — 删掉 ARCHITECTURE:151 的「核心模块实测 100%」假声明。

这四条都不触碰公开面、不触碰发布态、不需要外部素材。**F-1（文本损伤）与 F-6（发布态）建议单独排期**，前者需你给正本或授权重编，后者是不可逆动作。

### 7.3 执行约定

1. **你按行号点单**（如 `S1-01 S1-02 S2-01 S9-01`），并对 **F-1…F-9** 给出裁决。
2. 我按选定行执行，遵守：
   - 改测试锁前先判是否双跑 / 是否钉住旧缺陷（S4-03/S5-07/S5-08 已标注）；
   - 版本号一次同改全部载体；
   - 清扫过时文档时分三类：**当前陈述必须改 / 更正说明里的引用要保留 / CHANGELOG 历史计数要保留**；
   - 每片 ≤12 条、边做边记账，实施期新发现另起 `N-xx` 段；
   - 不可逆动作（push/merge/tag/publish）**逐项单独确认**；
   - `../governance` **只读**，任何修复落在本仓调用侧。
3. 全部改动完成后重跑基线门禁链，给出**实际计数**的前后对照（含 `lineVerified` 真假分布、损伤行数归零验证）。
4. **本台账自身已随 `24c9e21` 提交**，prettier 合规、`docs-lint` errors 0、内部锚点全可解析（实测见 §6 与 §8.2）。

---

## 8. 首批执行记录（2026-11-17）

**授权来源**：用户「首批修复源码」→ 执行 §7.2 的 4 行；用户「跑 examples:sync 更新镜像」→ 执行 §8.4 的选项 A；
用户「提交全部改动，不推送」→ 单提交 `24c9e21`（§8.5）。
**状态：4 行已执行并验证，镜像已同步，已提交、未推送；该提交落地时工作树干净**（第二批 6 行 src 修复见 §9，已随 `859fb3f` 提交）。
该提交含 **13 个文件**（5 份源码/配置/文档 + 7 份镜像 + 本台账），652 增 24 删。
**未触碰**：`src/` 任何文件、发布态（无 commit / tag / push / publish）、公开 API 面、`../governance`。

### 8.1 已执行行与改动

| 行号      | 文件:行                                        | 改动                                                                                                        | 验证证据（全部实测）                                                                                                                                                                                                                        |
| --------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S2-01** | scripts/build-weapp.mjs:67-68                  | transform 增 `tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } }` + 一行 WHY 注释         | 重建后 dist 探针：**未传 cause** → `hasOwn('cause')=false`、无自有属性、不进 `Object.keys`/展开/`toJSON`；**传 cause** → 自有且 `enumerable:false, writable:true, configurable:true`；`code`/`context` 仍可枚举。与源码 :33/:82-83 承诺一致 |
| **S6-03** | jest.config.js:45                              | coverageReporters 增 `'json'`                                                                               | **删除** coverage-final.json 后跑 AGENTS.md 推荐的 `test:coverage` → 产物被重新生成（582,954 B，与 summary 同秒）。修复前该命令产不出它                                                                                                     |
| **S6-03** | scripts/coverage-manifest.mjs:6,15,132-137,171 | `finalFresh=false` 时 `fail()` 退出 1；移除随之不可达的 `lines===null` 降级分支；头部文档「可选」改「必需」 | **负向实跑**：移走 final → **exit 1** 并输出明确原因；恢复 → exit 0。正向：`lineVerified` **17/17 true、0 false**，`policy.lineLevelVerified=true`                                                                                          |
| **S9-01** | AGENTS.md:31                                   | `--module .` → `--module TallyStore`                                                                        | 实跑 **`module-docs: PASS \| modules 1 \| findings 0`，exit 0**（修复前：WARN 9 条假缺失、模块名误认 UnitSeek、exit 0）                                                                                                                     |
| **S8-03** | docs/ARCHITECTURE.md:151-153                   | 删除「核心模块实测 100%」假声明与重复的「CI 阈值 98%」，改为指向 `coverage/core-manifest.json`              | 1141 个测试全绿（含 docs.test.ts 的快照边界断言）；prettier 对该文件 PASS                                                                                                                                                                   |

### 8.2 门禁前后对照（全部本地实测）

| 门禁                       | 修复前                                                                   | 修复后                                                                                                | 结论                        |
| -------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | --------------------------- |
| `typecheck`                | exit 0                                                                   | exit 0                                                                                                | 不变                        |
| `typecheck:tests`          | exit 0                                                                   | exit 0                                                                                                | 不变                        |
| `test:ci`                  | 63 suites / 1141 tests 全绿                                              | 63 suites / 1141 tests 全绿，16.0s                                                                    | **零回归**                  |
| 覆盖率四维                 | stmts 99.84 / bran 99.08 / func 99.81 / line 99.87                       | 完全相同                                                                                              | 不变                        |
| `coverage:manifest`        | exit 0；17/17 `lineVerified:true`；**但 `test:coverage` 路径会静默降级** | exit 0；17/17 true；totals 7/pass2/excp5/exceptions16/gap0 **与基线逐项相同**；缺 final 时 **exit 1** | **降级路径已堵死**          |
| 模块文档（AGENTS.md 命令） | **WARN 9 条假缺失，exit 0**                                              | **PASS，findings 0，exit 0**                                                                          | **假绿消除**                |
| `format:check`             | exit 1，4 份 md                                                          | exit 1，**同一批 4 份**                                                                               | **零新增失败**（详见 N-01） |
| `size:gate`                | raw 114,616 B ≤ 122,880 B                                                | raw **112,375 B** ≤ 122,880 B                                                                         | 通过，**减 2,241 B**        |
| `e2e`（宿主模拟）          | 46 项                                                                    | 46 项                                                                                                 | 不变                        |
| `check:repro`              | 35 文件 sha256 全等                                                      | 35 文件 sha256 全等                                                                                   | 可复现性保持                |
| `api:report --check`       | 58 个名字一致                                                            | 58 个名字一致                                                                                         | 公开 API 面未变             |
| `docs-lint`（本台账入扫）  | 30 文件 / 216 链接 / errors 0                                            | **31 文件 / 69 表格 / 216 链接 / errors 0**，exit 0；本台账 9 个内部锚点全部可解析                    | 台账自身合规                |

**台账自身的机械复核**（脚本重算，非手算；**以下为首批当时的值**，第二批后的现值见 §9.2）：§3 仍为 **92 行**、high **13** / medium **37** / low **42**（和 = 92 ✓）、无重号、每片 ≤12；
§5 自报 **16** 条；已执行 **4** 行 → 待拍板 **88** 行；N 段 **1** 行。§8 的执行记录表**不计入** §3 的 92 行（统计脚本按 §3 区间切分，避免行号重复计数）。

**一条新增 WARN（不阻断，未处理）**：`docs-lint` 报 `docs/README.md: 未登记 docs/requirements/FULL-REVIEW-LEDGER-2026-11-17.md`。
`docs-check.yml:27` 不带 `--strict`（S6-12），故 WARN 不致红。**补登记属文档改动，不在首批 4 行内，未执行**——是否把本台账登入文档索引，等你点单。

### 8.3 实施期新发现（N 段，不与原台账混号）

N 段是**跨批次的统一登记处**：N-01 出自首批（§8），N-02…N-04 出自第二批（§9）。

| 编号     | 文件:行                                                                                   | 类别 | 严重度 | 判定                                                                                                                                                                                                                                                                                                                                                                          | 证据                                                                                                                                                                                                     | 建议动作                                                                                                                      | 动工门槛                                                                                          |
| -------- | ----------------------------------------------------------------------------------------- | ---- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **N-01** | package.json 的 `format` / `format:check` glob                                            | test | medium | **格式门禁作用域漏掉整个 `scripts/`（21 个 mjs）与根级 js 配置（jest.config.js 等）**。glob 只含 `src/**/*.ts`、`tests/**/*.ts`、`bench/**/*.{mjs,md}`、`examples/**/*.{js,mjs,md,json}`、`*.md`、`docs/**/*.md`、`.agents/**/*.md`。实测 `scripts/build-weapp.mjs` 在 **HEAD 版本就已不合 prettier**（line 101 的 console.log 串接需折行），但因不在 glob 内而**从不被检出** | **✔实测**（`git show HEAD:scripts/build-weapp.mjs` 单独跑 prettier → warn；完整 `format:check` 不报它）                                                                                                  | glob 增 `"scripts/**/*.mjs"` 与根级 `*.js`/`*.mjs`；随后对既有不合规文件做一次性格式化                                        | **未执行**（不在首批）。扩 glob 会立即暴露既有不合规文件，须与一次性格式化同批                    |
| **N-02** | scripts/core-coverage-exceptions.json（行号匹配机制）；触发点 src/core/store/Store.ts:246 | test | medium | **例外清单按行号钉死**：任何在其上方插入代码的改动都会让已登记例外失配，`coverage:manifest` 立刻把它报成「未登记缺口」。本批为 S1-04 接线在 Store.ts:246 插入 1 行，登记的 431/433 漂到 **432/434**，门禁 exit 1。这是门禁**正确工作**，不是门禁缺陷；缺陷在「行号是脆弱主键」                                                                                                | **✔实测**（manifest 报 Store.ts 432/434 未登记；读代码确认 432/434 与登记的 431/433 是同一段 `$snapshot` 三元，理由文案逐字对应）                                                                        | 短期：改码与例外行号同批修（本批已做）。长期：例外改「代码指纹 + 行号」双判据，行号漂移时按指纹跟随并提示复核                 | **行号已修**（431/433 → 432/434，理由文案里的行号同步改）；指纹化属门禁改造，**未执行**，需你点单 |
| **N-03** | src/integrations/connect.ts:363（对照 try 起点 489、catch 525-531）                       | bug  | medium | **`claimLocalKeys` 在 connectHost 的 try 之外**：它开发期抛 INVALID_MAPPING 时，catch 里的 `releaseLocalKeys`/`clearFailedBinding` 根本不执行 → 抛错前已登记的 mapState 本地键**留在占用表里**，同一宿主上**另一个 store** 之后映射同名键被误判冲突，直到失败方解绑才恢复。与 S3-02 同文件不同函数，互不依赖                                                                  | **✔实测**（dist 探针 + `NODE_ENV=development`：B 的 mapState/mapGetters 同键冲突抛错后，C 映射同键报「已被另一个 store 的映射占用」且 `data.x=undefined`；B `onUnload` 后 C 重试**不抛错**、`data.x=0`） | 把 `claimLocalKeys` 纳入同一 try，或在 skip 的抛错路径前先释放本次已登记的键；补「失败绑定不得留下本地键占用」的跨 store 回归 | **未执行**（不在批准的 6 行内）。新发现的 bug 行，需你点单                                        |
| **N-04** | src/core/store/registry.ts:67-75                                                          | bug  | low    | `captureOrigin` 仍只解析 V8 的 `at ` 帧：非 V8 栈（iOS JSC 等）整条过滤后为空 → 回落 `(unknown origin)`。S1-07 只扩了**路径特征**，**没有**扩栈格式解析——原行钉定的动作就是「排除规则扩展到 dist-weapp/core/ 与打包后路径」，故此项超出授权范围                                                                                                                               | **推断**（真机栈格式未实测；S1-07 原行「iOS JSC 栈得 unknown origin」同样是模拟栈推断，本仓无真机栈样本）                                                                                                | 先取真机/开发者工具的实际 stack 文本，再决定是否加格式适配；或改为「取第一条含文件路径形态的行」而不硬编码 `at `              | **未执行**。需真机素材，属外部依赖；不得凭推断改解析器                                            |

> **N-01 的连带澄清**：我最初看到 prettier 报 `build-weapp.mjs` 时断言「是我的编辑引入的」——**错**。
> 差异定位在 line 101，而我的编辑只在 67-68 行；HEAD 版同样不合规。已当场更正并记入 §5 #13。

### 8.4 下游影响已处理：35 份 tracked 镜像已同步（用户批准选项 A）

S2-01 改变了产物字节，**7 个文件**与 `examples/miniprogram/miniprogram_npm/@unitseek/tallystore/` 不再一致：

```
core/errors/TallyStoreError.js   core/hooks/HookSystem.js      core/store/ActionManager.js
core/store/BatchManager.js       core/store/StateProxy.js      core/store/Store.js
core/store/StoreNotifier.js
```

**同步前实测**：35 文件中 28 个 sha256 相同、7 个不同、0 个单边缺失；dist 112,375 B vs 镜像 114,616 B。
这 7 个正是含类字段声明的模块，与 `useDefineForClassFields` 的作用面完全吻合。

**执行前置核查（全部实测）**：镜像目录 `git status --porcelain` 为空（无未提交改动，`rmSync` 可经 git 还原）；
`miniprogram_npm/` 下只有 `@unitseek/tallystore` 一个包，35 份全 tracked；`sync-lib.mjs:36` 有路径越界守卫、
`:49-55` 走 staging + 原子 rename；`dist-weapp` mtime 晚于 `build-weapp.mjs` 的编辑时间。

**已执行**：`pnpm run build:weapp`（刷新 dist）→ `pnpm run examples:sync` → **exit 0，「已复制 35 个文件 / 109.7 KB」**。

| 校验项             | 实测结果                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------- |
| dist ↔ 镜像 sha256 | **35/35 相同、0 不同、0 单边缺失**；两侧均 112,375 B                                      |
| 镜像 git 改动      | **恰 7 份 `M`，0 份新增、0 份删除**；tracked 文件数仍 35                                  |
| staging 残留       | 无 `.tmp` 目录                                                                            |
| 幂等性             | 二次 `examples:sync` 后 `git diff` 的 hash-object **完全相同**（`03777b4f…`），零新增改动 |
| 复跑门禁后再核     | `check:repro` 会重建 dist；重建后镜像仍 **35/35 相同**                                    |

**缺陷修复在镜像字节上的直接证据**（三方对照探针，`new TallyStoreError(code, message, context?, cause?)`）：

| 载体                      | 未传 cause 时 `hasOwn('cause')` | 未传 cause 时 `Object.keys`             | 传 cause 时 descriptor                               |
| ------------------------- | ------------------------------- | --------------------------------------- | ---------------------------------------------------- |
| **HEAD 版镜像（缺陷态）** | **true**                        | **`["code","context","cause","name"]`** | `enumerable:false, writable:true, configurable:true` |
| 修复后镜像                | false                           | `["name","code","context"]`             | 同上                                                 |
| 当前 dist                 | false                           | `["name","code","context"]`             | 同上                                                 |

即：缺陷态把 `cause: undefined` 混进了可枚举键与对象展开；修复后镜像与 dist 行为一致，
`cause`/`context`/`code` 值保真，`toJSON()` 传 cause 时含、未传时不含。
**此前该缺陷只在 dist 上证实，现已在 tracked 镜像字节上同样证实。**

**同步后复跑门禁**：`e2e` **46/46**、`size:gate` **raw 112,375 B ≤ 122,880 B**、`check:repro` **35/35 sha256 全等**，均 exit 0。
（`e2e` 与 `smoke:dual-renderer` 都加载 `dist-weapp` 而非镜像，故镜像同步不影响二者结论。）

### 8.5 已提交（用户批准「提交全部改动，不推送」）

`ci.yml:52-54` 的判据是「checkout 提交 → build → `examples:sync` → `git diff --exit-code`」，
即**要求 committed 镜像 == 由 committed 源码构建出的产物**。同步只让工作树自洽，
提交前实测该门禁 **exit 1**；提交后按 CI 原序列复跑，**两步均 exit 0**（见下表）。

**提交粒度：单个提交。** 决定性理由——源码与镜像若拆成两个提交，中间那个提交的镜像
必然与由该提交源码构建出的产物不一致，`ci.yml:53` 在该中间态必红。单提交保证每个提交都自洽。

**提交前核查（实测）**：无 `.husky` 目录、`core.hooksPath` 未设置、`.git/hooks` 无启用项、
`package.json` 无 husky/lint-staged/simple-git-hooks 配置 → **无 pre-commit 钩子**，
故那 4 份既有不合规 md 不会阻断提交（也**未使用 `--no-verify`**）。
按显式路径暂存（镜像用 `git add -u` 只收 tracked 修改），暂存集**恰 13 份 = 12 M + 1 A**，无未暂存残留。

| 项           | 实测结果                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 提交         | **`24c9e21`** on `develop`，`fix: align dist class-field semantics with tsc`，13 files / **652 增 24 删**                                                       |
| 提交后工作树 | `git status --porcelain` **为空**                                                                                                                               |
| CI 序列复跑  | `build:weapp` exit 0 → `examples:sync` exit 0 → **`git diff --exit-code` exit 0**（ci.yml:53）→ **`test -z "$(git status --porcelain …)"` exit 0**（ci.yml:54） |
| 复跑后工作树 | 仍**为空**；dist ↔ 镜像 **35/35 sha256 相同**                                                                                                                   |
| 推送         | **未推送**。`git status -sb` = `## develop...origin/develop [ahead 24]`——其中 **23 个是本次之前就未推送的提交**，本次只新增 1 个                                |

**本节自身的两次修订**：提交前本节标题为「仍未闭合的一项：CI 镜像门禁需提交后才绿」、
正文写「我没有提交……等你点单」；提交后这些陈述即刻失真，故按「当前陈述必须改」原则改写为本节，
并以第二个 docs-only 提交落盘（不影响产物与镜像，CI 镜像门禁仍绿）。

**仍未做（不在授权内）**：`CHANGELOG.md:7` 的 `## [Unreleased]` 目前只有 `### Added`，
**未登记本次 cause 缺陷修复**。补 `### Fixed` 条目属新增文档改动，等你点单。
`docs/README.md` 索引仍未登记本台账（docs-lint WARN，非 `--strict` 故不阻断）。

---

## 9. 第二批执行记录：6 行无分叉 src bug（记账 2026-11-18）

**授权来源**：用户「代码bug修复」→ 选定「6 行无分叉 src bug」= **S1-01、S1-02、S1-04、S1-05、S1-07、S3-02**。
**状态：6 行已修复并验证，dist 已重建、镜像已同步；已随单提交 `859fb3f` 落盘、未推送，工作树干净**（提交核查见 §9.6）。
改动面 **23 份文件**（机械点数 `git status --porcelain`）= 7 src + 8 tests + 1 例外清单 + 7 镜像。
**未触碰**：12 行有分叉/待裁决的 bug、公开 API 面（`api:report` 仍 **58** 个名字）、`../governance`、发布态、`scripts/size-baseline.json`。
每行都走「根因复验 → 失败用例 → 最小修复 → 验证」，**没有**顺手重构、没有 bundled 改动。

### 9.1 已执行行与改动

「修复前失败」= 把本批新用例放进 **HEAD（`4753cf0`）的隔离 worktree**（src 保持 HEAD、只换测试文件）实跑得到的失败数，
不是回忆值；worktree 与 node_modules junction 用完即拆，主工作树全程 23 份改动未变。

| 行号      | 文件:行                                                                       | 改动                                                                                                                                                                                                                             | 新增用例 / 修复前失败                                      | 修复后验证（实测）                                                                                                                                                                                                            |
| --------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S1-01** | src/core/store/StateProxy.ts:114-187,286-291,313-319,376,424                  | `_makeWriteTraps` 由 3 陷阱扩到 6，补 setPrototypeOf / preventExtensions / getOwnPropertyDescriptor；新增 `_readShallowChild` 让浅保护 get 与 gOPD 共用包装口径；4 个调用点各传与自身 get 策略一致的 wrapOwnValue                | stateProxy 13 + 生产三档 2×3 = **19 / 16 失败**            | 三陷阱开发期抛错、生产 error/warn/silent 三档同口径；Proxy 不变量满足（不可扩展目标换原型返回 false 而非 TypeError）；描述符保留访问器与全部属性标志、锁定值原样返回                                                          |
| **S1-02** | src/core/store/dirtyTracking.ts:204-222,373-389                               | `createObjectProxy` 与 `createCollectionProxy` **两条路径**同补三陷阱，`if (success)` 才上报；gOPD 对无描述符 / 访问器 / 锁定值早退                                                                                              | dirtyTracking 10 + Store.edge 1 = **11 / 8 失败**          | 经描述符 / 原型 / 可扩展性的写入均标脏并通知（此前完全逃逸）；未落地时不虚假归因；别名归因与 collection 既有用例保持绿                                                                                                        |
| **S1-04** | src/core/store/ActionManager.ts:23,47,71,129-131；src/core/store/Store.ts:246 | Options 增**必填** `isDestroyed: () => boolean`；execute **最前面**（ACTION_NOT_FOUND 之前）加守卫，文案与 Store.dispatch:500 逐字一致；Store 侧接线 1 行                                                                        | ActionManager 1 + Store.edge 1 = **2 / 2 失败**            | destroy 后 `store.actions.x()` 与 dispatch 同口径抛错且不落地写入；Options 不在包出口，`api:report` 仍 58                                                                                                                     |
| **S1-05** | src/core/store/StoreNotifier.ts:11,78,271-298                                 | `MAX_NOTIFY_DEPTH = 8` + `_notifyDepth`；notifyNow 在 destroyed 检查后加深度护栏（开发期 console.error + `_reportListenerError` 后 return）；`_dispatch` 前后 try/finally 增减深度                                               | StoreNotifier 2（dev+prod）+ Store.edge 1 = **3 / 3 失败** | 监听器内无条件 setState 停在确定值（**8** 次）并只上报 1 次，不再递归到 RangeError；「重入脏键提升到下一轮」既有锁保持绿                                                                                                      |
| **S1-07** | src/core/store/registry.ts:58-75                                              | 路径特征由 2 个扩到 **6** 个（`/src/core/`、`/dist-weapp/`、`/@unitseek/tallystore/` 各含两种分隔符），提为 `LIBRARY_FRAME_MARKERS` 常量并写明 WHY                                                                               | registryOrigin 5 = **5 / 4 失败**                          | 合成栈实测：微信构建 npm 路径、npm + dist-weapp 的 Windows 路径、仓库 dist 直连栈都指向业务调用帧；整条库帧回落 `(unknown origin)`；**业务路径含 src 目录不被误排除**（故意不放宽到 `/src/`，并加回归锁钉住这个取舍）         |
| **S3-02** | src/integrations/with-store.ts:476-501                                        | attached 里**只**把 connectHost 包进 try；失败时经 `runLifecycleCleanup` 依次 `restoreComponentActions` + `removeRejectedInjectedMethods(instance, {}, …)` 再原样重抛；成功路径按 connectHost 返回的**实际生效**映射合并 methods | with-store 4 = **4 / 4 失败**                              | 顶层提升闭包与 methods 预填充闭包在 attached 失败后就地清理、detached 后无幽灵 action；重入失败按原值回放；清理自身抛错经 `onError('unbind')` 隔离上报恰 1 条且原始异常仍重抛；「用户 attached 抛错时绑定已建立」既有锁保持绿 |

**合计新增 44 条用例、修复前失败 37 条**（19+11+2+3+5+4 = 44；16+8+2+3+4+4 = 37）。
差额 **7 条修复前就绿**，逐条核过，都是**不变量锁 / 口径锁 / 覆盖闭合**而非缺陷复现：
stateProxy 3（不可扩展换原型返回 false、描述符保留标志与锁定值、浅保护嵌套纯对象仍是原始引用）、
dirtyTracking 3（描述符标志与锁定值不上报、集合描述符原样返回、preventExtensions 未落地不上报）、
registryOrigin 1（业务 src 目录不被误排除）。
其中 dirtyTracking 那 2 条覆盖闭合用例在 HEAD 绿是因为**陷阱根本不存在**，修复后才真正锁住新陷阱的负路径——口径写清，不冒充缺陷复现。

### 9.2 门禁前后对照（全部本地实测；「前」= 首批提交后的 HEAD `4753cf0`）

| 门禁                                                 | 修复前                                             | 修复后                                                                                                                                             | 结论                                                                                  |
| ---------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `typecheck` / `typecheck:tests`                      | exit 0 / exit 0                                    | exit 0 / exit 0                                                                                                                                    | 不变                                                                                  |
| `test:ci`                                            | 63 suites / **1141** tests 全绿                    | **63 suites / 1185 tests 全绿**，16.6s                                                                                                             | **+44 用例，零回归**                                                                  |
| 覆盖率四维                                           | stmts 99.84 / bran 99.08 / func 99.81 / line 99.87 | stmts **99.85**（3350/3355）/ bran **99.10**（1996/2014）/ func 99.81（554/555）/ line 99.87（3151/3155）                                          | **四维全部 ≥ 基线**                                                                   |
| `coverage:manifest`                                  | exit 0；7/2/5/0；例外 16；gap 0                    | exit 0；modules **7** / pass **2** / excp **5** / fail **0** / 例外 **16**（未增）/ gap **0**；`lineVerified` **17/17 true**、`coverageGapDebt=[]` | 中途曾 exit 1，处置见 §9.3                                                            |
| `api:report --check`                                 | 58 个名字                                          | **58 个名字**                                                                                                                                      | 公开 API 面未变                                                                       |
| `format:check`                                       | exit 1，4 份 md                                    | exit 1，**同一批 4 份**（AGENTS.md、docs/README.md、ENTERPRISE-READINESS-REVIEW-2026-10-28.md、PRD.md）                                            | **零新增失败**；本台账 prettier 合规（N-01 未动）                                     |
| `size:gate`                                          | raw **112,375 B** ≤ 122,880 B                      | raw **114,521 B** ≤ 122,880 B；35 文件 / gzip 47.0 KB                                                                                              | 通过，**+2,146 B**；**基线文件未改**                                                  |
| `build:weapp` / `build`                              | exit 0                                             | exit 0；37 源模块 → 34 js                                                                                                                          | 不变                                                                                  |
| `e2e`                                                | 46 项                                              | **46/46**                                                                                                                                          | 不变                                                                                  |
| `smoke:dual-renderer`                                | WebView 41/41、Skyline 5/5                         | WebView **41/41**、Skyline **5/5**                                                                                                                 | 模拟通过；**真机仍 pending**                                                          |
| `check:repro`                                        | 35 文件 sha256 全等                                | 两次构建 **35/35 sha256 全等**                                                                                                                     | 可复现性保持                                                                          |
| `check:publish` / `check:boundary` / `check:privacy` | exit 0                                             | exit 0                                                                                                                                             | 不变                                                                                  |
| `release:metadata`                                   | exit 0（dry-run）                                  | exit 0（dry-run，**无 `--tag`**）                                                                                                                  | 未触发布态                                                                            |
| `docs-lint`                                          | 31 文件 / 74 表格 / 216 链接 / errors 0 / warn 1   | **31 文件 / 77 表格 / 216 链接 / errors 0 / warn 1**                                                                                               | 唯一 WARN 仍是「台账未登记索引」；表格数为本批新增表（含 §9.6）与 §5 碎片合并后的净值 |
| `check-docs-version` / `check-docs-examples`         | exit 0                                             | exit 0（version=0.1.0；3 页面四件套、2 库导入、1 分包）                                                                                            | 不变                                                                                  |
| 模块文档（AGENTS.md 命令）                           | PASS / findings 0                                  | **PASS / modules 1 / findings 0**                                                                                                                  | 首批修复保持                                                                          |
| CI 镜像门禁（`ci.yml:52-54`）                        | exit 0（已提交态）                                 | 提交前 **exit 1**（预期）→ 提交后按 CI 原序列复跑 **两步均 exit 0**                                                                                | 见 §9.4 / §9.6                                                                        |

**台账自身的机械复核**（脚本从本文件重算，非手算）：§3 仍 **92 行**、high **13** / medium **37** / low **42**（和 = 92 ✓）、无重号、每片 ≤12；
类别分布 bug 20 / contract 20 / documentation 18 / test 13 / maintainability 6 / security 6 / style 5 / performance 4（和 = 92 ✓）。
§5 自报 **20** 条（编号 1…20 连续）；N 段 **4** 条（N-01…N-04）。
已执行 **10** 行（首批 4 + 本批 6，由 §8.1/§9.1 表首列机械提取并回查 §3 存在性，全部命中）→ **待拍板 82 行**。
其中 **bug 类 20 行：已执行 8、未执行 12**（12 行明细见 §9.5）。
执行记录表不计入 §3 的 92 行（脚本按 §3 区间切分）。

**顺带修掉一处台账自身的渲染缺陷**：§5 的第 15、16 行原先被空行与表头隔开，
在 CommonMark 里会退化成带竖线的普通段落而不是表格行。本批把 §5 合并为**一张连续表**并补齐 17…20 行。

### 9.3 覆盖率回归：先红后绿，可达路径补真用例而不加豁免

6 行修完后 `test:ci` 覆盖率**下降**：stmts 99.84 → **99.82**、branches 99.08 → **98.85**，`coverage:manifest` **exit 1**，报 3 处未登记缺口。
逐条定位（全部实测，不靠猜）：

| 缺口                                                          | 真实性质                                                           | 处置                                                               |
| ------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Store.ts **432 / 434**                                        | 已登记例外 431/433 的**行号漂移**——我在 :246 插了 1 行接线（N-02） | 只修例外行号与理由文案里的行号，**不新增豁免**                     |
| StoreNotifier.ts **280**                                      | 新护栏的**生产分支**，单测进程默认开发期，属真实未测               | 补 1 条生产模式用例（`NODE_ENV=production` + `jest.resetModules`） |
| dirtyTracking stmt **385** + branches 212p1/380p1/385p0/388p0 | 新陷阱的负路径（描述符原样返回 / preventExtensions 未落地）        | 补 2 条用例（对象与集合两条路径）                                  |

**结果**：stmts **99.85**（3350/3355）、branches **99.10**（1996/2014）、funcs **99.81**（554/555）、lines **99.87**（3151/3155），
四维**全部 ≥ 基线**；`coverage:manifest` fail=0、登记例外仍 **16** 条（未增）、coverage-gap 待补 **0**；dirtyTracking 回到 **100% / 100%**。

**中间态如实记账**：第一次补测后全量 **1 failed / 1184 passed**——是我的 Map+Proxy 夹具错（§5 #18），不是实现错；
修夹具后 **63 suites / 1185 tests 全绿**。用例数算式：1141 + 44 = **1185** ✓。

### 9.4 下游影响：dist 重建 + 35 份镜像同步

| 校验项             | 实测结果                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `build:weapp`      | exit 0；37 源模块 → **34 js**（3 个纯类型模块跳过）+ package.json，111.8 KB                                                          |
| 改动对应关系       | **7 份镜像改动与 7 份 src 改动一一对应**：ActionManager / StateProxy / Store / StoreNotifier / dirtyTracking / registry / with-store |
| dist ↔ 镜像 sha256 | **35/35 相同、0 不同、0 单边缺失**；两侧均 **114,521 B**，与 `size:gate` 读数逐字节一致                                              |
| `examples:sync`    | exit 0，35 文件 / 111.8 KB；**幂等**：二次运行后仍是同一批 7 份 `M`，零新增改动                                                      |
| CI 镜像门禁        | **当前 exit 1**（`git diff --exit-code` 与 `git status --porcelain` 均非空）——**提交前的预期态**，见下                               |

`ci.yml:52-54` 要求 **committed 镜像 == 由 committed 源码构建出的产物**。src 改动未提交时该门禁必红（提交前实测 exit 1）；
与首批同构，须 **src + 镜像同一个提交**才绿（粒度理由见 §8.5，不重复论证）。
**我没有为了让它变绿而提前提交**：先在未提交态如实记 exit 1，用户点单「提交这批改动，不推送」后才提交，复跑转绿（§9.6）。

### 9.5 未做（不在授权内）

- **12 行有分叉/待裁决的 bug 未动**：S1-03、S2-02、S2-05、S2-07、S2-08、S6-01、S6-02、S6-05、S9-02、S9-03、S9-04、S9-08；
- **N-02 的指纹化改造 / N-03 / N-04 未执行**（N-03 是本批实测出来的新 bug，超出批准范围，只登记不动手）；
- **F-1…F-9 未裁决**；非 bug 行未动；
- **`CHANGELOG.md` 仍未登记**：首批 cause 缺陷与本批 6 行都没进 `### Fixed`。属新增文档改动，等你点单；
- **`docs/README.md` 索引仍未登记本台账**（docs-lint WARN，`docs-check.yml:27` 不带 `--strict` 故不阻断）；
- **`scripts/size-baseline.json` 未改**：raw 112,375 → **114,521 B（+2,146 B）**，仍 ≤ 122,880 B 上限、门禁通过。
  改基线等于放宽门禁，须单独裁决，**我没有顺手更新它**；
- **真机 / 开发者工具验证仍 pending**：`smoke:dual-renderer` 是宿主模拟（WebView **41/41**、Skyline **5/5**），
  S3-02 的框架提升模型、S1-07 的真机栈格式都还没有真机证据；
- **已提交 `859fb3f`、未推送**（§9.6）；推送、合 main、tag、发布**都未做**，属不可逆动作，须逐项单独确认。

### 9.6 已提交（用户批准「提交这批改动，不推送」）

**提交粒度：单个提交**，理由同 §8.5——src 与镜像拆开会让中间那个提交的镜像与由该提交源码构建的产物不一致，`ci.yml:53` 必红。

**提交前核查（实测）**：`core.hooksPath` 未设置、无 `.husky` 目录、`.git/hooks` 无非 sample 项 → **无 pre-commit 钩子**，
那 4 份既有不合规 md 不阻断提交（**未使用 `--no-verify`**）。按显式路径暂存（镜像用 `git add -u` 只收 tracked 修改），
暂存集**恰 24 份全为 `M`**，无新增/删除、无未暂存残留、无未跟踪文件。

| 项           | 实测结果                                                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 提交         | **`859fb3f`** on `develop`，`fix: close proxy write escapes and unbind leak paths`，24 files / **1002 增 73 删**                                                   |
| 提交后工作树 | `git status --porcelain` **为空**                                                                                                                                  |
| CI 序列复跑  | `build:weapp` exit 0 → `examples:sync` exit 0 → **`git diff --exit-code` exit 0**（ci.yml:53）→ **`test -z "$(git status --porcelain …)"` exit 0**（ci.yml:54）    |
| 复跑后工作树 | 仍**为空**                                                                                                                                                         |
| 推送         | **未推送**。`git status -sb` = `## develop...origin/develop [ahead 26]`——其中 **25 个是本次之前就未推送的提交**，本次只新增 1 个（本节落盘的 docs-only 提交再 +1） |

**本节自身的修订**：提交前 §9 的状态行、§9.2 与 §9.4 的门禁行、§9.5 末条都写「未提交」，
提交后即刻失真，故按「当前陈述必须改」原则改写，并以第二个 docs-only 提交落盘（不影响产物与镜像，CI 镜像门禁仍绿）。
