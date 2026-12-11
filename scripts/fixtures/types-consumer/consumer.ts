/**
 * 消费者视角的类型夹具：只通过包名与子路径导入「发布声明」（types/ 下的 .d.ts），
 * 验证声明产物自身可编译、公开类型面完整。tests/types/*.test-d.ts 绑定的是 src，覆盖不到这一层。
 *
 * 由 tests/contract/typesDeclarations.test.ts 拷进临时包布局（node_modules/@unitseek/tallystore）
 * 后分别以 Node16（exports）与 Node10（types + typesVersions）两种解析跑 tsc --noEmit。
 * 本文件不参与仓库自身的 typecheck（tsconfig.tests.json 只含 tests/ 与 src/）。
 */
import {
  createStore,
  defineStores,
  unbindStore,
  createRaceGuard,
  TallyStoreError,
  isTallyStoreError,
  ErrorCode,
  HookSystem,
  isSensitiveKey,
  addSensitiveKeyPatterns,
  resetSensitiveKeyPatterns,
  maskSensitiveValue,
  maskForLog,
  DEFAULT_SENSITIVE_KEY_PATTERNS,
  withPageStore,
  withComponentStore,
  withAppStore,
} from '@unitseek/tallystore'
import type {
  Store,
  State,
  Actions,
  Getters,
  StoreOptions,
  StateListener,
  StateProtectionOptions,
  SubscriptionOptions,
  NotifyOptions,
  Plugin,
  PluginHook,
  HookName,
  HookHandler,
  IHookSystem,
  ConnectOptions,
  PageConfig,
  ComponentConfig,
  AppOptions,
  PageThis,
  ComponentThis,
  AppThis,
  ExtractPageData,
  WithPageThis,
  PageOwnMethods,
  ComponentOwnMethods,
  PageReservedKeys,
  RaceGuard,
  InferActionArgs,
  InferActionReturn,
  InferGetterReturn,
  ActionNames,
  StoreModuleDeclaration,
  StoreModuleRegistry,
  TypedModuleRegistry,
  StoreModuleDeclarations,
  InferStoreMap,
} from '@unitseek/tallystore'
import { persistencePlugin, WxStorageBackend, loggerPlugin, metricsPlugin } from '@unitseek/tallystore/plugins'
import type {
  PersistenceOptions,
  StorageBackend,
  LoggerPluginOptions,
  LogSink,
  MetricsPluginOptions,
  MetricsSink,
  MetricsEvent,
  MetricsCollector,
} from '@unitseek/tallystore/plugins'
import { persistencePlugin as persistenceOnly, WxStorageBackend as WxStorageBackendOnly } from '@unitseek/tallystore/plugins/persistence'
import { loggerPlugin as loggerOnly } from '@unitseek/tallystore/plugins/logger'

// ==================== Store 工厂与推导 ====================

const store = createStore({
  name: 'types-consumer',
  state: () => ({ count: 0, label: 'a', user: { name: '' } }),
  actions: {
    inc(step: number) {
      this.setState('count', this.getState().count + step)
      return step * 2
    },
    rename(label: string) {
      this.state.label = label
      this.$patch({ user: { name: label } })
    },
  },
  getters: {
    doubled: (state) => state.count * 2,
  },
})

type ConsumerState = { count: number; label: string; user: { name: string } }
type ConsumerActions = { inc(step: number): number; rename(label: string): void }
type ConsumerGetters = { doubled: (state: ConsumerState) => number }

const incReturn: number = store.dispatch('inc', 3)
const incDirect: number = store.actions.inc(3)
const doubled: number = store.getter('doubled')
const count: number = store.getState().count
const snapshot: Readonly<ConsumerState> = store.$snapshot()
store.$restore(snapshot)
store.$reset()
const dirty: boolean = store.isStateKeyDirty('count')
const off: () => void = store.subscribe((state) => void state.count, { readOnly: true, pinned: true })
off()
const batched: number = store.batch(() => 1)
store.startBatch()
store.endBatch()
const destroyed: boolean = store.destroyed
const asInterface: Store<ConsumerState, ConsumerActions, ConsumerGetters> = store
void [incReturn, incDirect, doubled, count, dirty, batched, destroyed, asInterface]

// @ts-expect-error inc 的参数必须是 number
store.actions.inc('wrong')
// @ts-expect-error 未知 state 键被拒绝
store.setState('unknown', 1)

// ==================== 类型工具 ====================

const args: InferActionArgs<ConsumerActions, 'inc'> = [1]
const ret: InferActionReturn<ConsumerActions, 'inc'> = 2
const getterRet: InferGetterReturn<ConsumerGetters, 'doubled'> = 2
const names: ActionNames<ConsumerActions> = 'inc'
const listener: StateListener<ConsumerState> = (state) => void state.count
const protection: StateProtectionOptions = { enabled: true, deep: false, productionHandler: 'warn' }
const subscription: SubscriptionOptions = { maxSubscribers: 10, onLimit: 'throw' }
const notify: NotifyOptions = { clone: false, onlyOnChange: true, async: true }
const options: StoreOptions<ConsumerState> = {
  name: 'typed',
  state: () => ({ count: 0, label: 'a', user: { name: '' } }),
  stateProtection: protection,
  subscription,
  notify,
  snapshot: { maxBytes: 1024 },
}
const connect: ConnectOptions<ConsumerState> = { mapState: ['count'], schedule: 'auto', maxPayloadBytes: 1024, backgroundUpdates: false }
const anyState: State = { count: 0 }
const anyActions: Actions = { inc: (step: number) => step }
const anyGetters: Getters<ConsumerState> = { doubled: (state) => state.count * 2 }
void [args, ret, getterRet, names, listener, protection, subscription, notify, options, connect, anyState, anyActions, anyGetters]

// ==================== 钩子与插件契约 ====================

const hooks: IHookSystem = store.hooks
const offHook: () => void = hooks.on('afterDispatch', (actionName, actionArgs, result) => void [actionName, actionArgs, result])
const hookName: HookName = 'onError'
const hookHandler: HookHandler = () => undefined
const system = new HookSystem()
system.emit('onNotify', { listeners: 1 })
const pluginHook: PluginHook<ConsumerState> = (target) => {
  target.setState('count', 1)
  return () => undefined
}
const plugin: Plugin = { name: 'consumer-plugin', install: () => () => undefined }
const uninstall: () => void = store.use(plugin)
void [hooks, offHook, hookName, hookHandler, pluginHook, uninstall]

// ==================== 错误 ====================

const error = new TallyStoreError(ErrorCode.ACTION_NOT_FOUND, 'missing', { storeName: 'types-consumer' })
const code: string = error.code
const flagged: boolean = isTallyStoreError(error)
const errorCode: ErrorCode = ErrorCode.GETTER_NOT_FOUND
void [code, flagged, errorCode]

// ==================== 注册表 / 竞态 / 敏感键 ====================

const registry = defineStores({ counter: { factory: () => store, dependsOn: [] } })
const registryCount: number = registry.get('counter').getState().count
const registryNames: string[] = registry.names()
const registryHas: boolean = registry.has('counter')
registry.resetAll()
const guard: RaceGuard = createRaceGuard()
const seq: number = guard.begin()
const current: boolean = guard.isCurrent(seq)
const stale: number = guard.staleCount()
guard.cancel()
const sensitive: boolean = isSensitiveKey('accessToken')
addSensitiveKeyPatterns(['x-secret', /^custom/])
resetSensitiveKeyPatterns()
const masked: string = maskSensitiveValue('13812345678')
const logSafe: unknown = maskForLog({ password: 'x' })
const patterns: readonly RegExp[] = DEFAULT_SENSITIVE_KEY_PATTERNS
unbindStore({}, store)
void [registryCount, registryNames, registryHas, current, stale, sensitive, masked, logSafe, patterns]

type Declaration = StoreModuleDeclaration<ConsumerState, ConsumerActions, ConsumerGetters>
type Declarations = StoreModuleDeclarations
type RegistryMap = InferStoreMap<{ counter: Declaration }>
type TypedRegistry = TypedModuleRegistry<{ counter: Declaration }>
const plainRegistry: StoreModuleRegistry = registry
void [0 as unknown as Declaration, 0 as unknown as Declarations, 0 as unknown as RegistryMap, 0 as unknown as TypedRegistry, plainRegistry]

// ==================== Page / Component / App ====================

const page = withPageStore(store, { mapState: { total: 'count' }, mapGetters: ['doubled'], mapActions: { add: 'inc' } })({
  data: { local: 1 },
  onLoad() {
    const total: number = this.data.total
    // 已知限制：集成函数的 G 无法从 store 实参推断（getter<K extends keyof G> 不是可推断位），映射 getter 退化为 unknown
    const doubledValue: unknown = this.data.doubled
    const added: number = this.add(2)
    this.setData({ local: 2 })
    void [total, doubledValue, added]
  },
  onUnload() {},
})

const component = withComponentStore(store, { mapState: ['count'], mapActions: ['inc'] })({
  data: {},
  lifetimes: {
    attached() {
      const value: number = this.data.count
      void value
    },
    detached() {},
  },
})

const componentWithMethods = withComponentStore(store, { mapActions: { bump: 'inc' } })({
  data: {},
  methods: {
    own(): number {
      return 1
    },
    tap(): void {
      const bumped: number = this.bump(1)
      void bumped
    },
  },
})

const app = withAppStore(store, { mapState: ['count'], mapGetters: ['doubled'] })({
  globalData: { userInfo: { name: 'n' } },
  onLaunch() {
    const value: number = this.globalData.count
    const doubledValue: unknown = this.globalData.doubled
    const userName: string = this.globalData.userInfo.name
    void [value, doubledValue, userName]
  },
})
void [page, component, componentWithMethods, app]

type PageData = ExtractPageData<ConsumerState, { mapState: ['count'] }, ConsumerGetters>
const pageData: PageData = { count: 1 }
type PageThisType = PageThis<ConsumerState, ConsumerActions, ConsumerGetters, { mapState: ['count'] }>
type ComponentThisType = ComponentThis<ConsumerState, ConsumerActions, ConsumerGetters, { mapState: ['count'] }>
type AppThisType = AppThis<ConsumerState, ConsumerActions, ConsumerGetters, { mapState: ['count'] }, { globalData: { userInfo: { name: string } } }>
type PageConfigType = PageConfig<ConsumerState, { mapState: ['count'] }>
type ComponentConfigType = ComponentConfig<ConsumerState, ConsumerActions, ConsumerGetters, { mapState: ['count'] }>
type AppOptionsType = AppOptions
type OwnMethods = PageOwnMethods<{ greet(): string }>
type ComponentMethods = ComponentOwnMethods<{ methods: { greet(): string } }>
type Wrapped = WithPageThis<{ greet(): string }, { data: object }>
const reserved: PageReservedKeys = 'onLoad'
void [
  pageData,
  0 as unknown as PageThisType,
  0 as unknown as ComponentThisType,
  0 as unknown as AppThisType,
  0 as unknown as PageConfigType,
  0 as unknown as ComponentConfigType,
  0 as unknown as AppOptionsType,
  0 as unknown as OwnMethods,
  0 as unknown as ComponentMethods,
  0 as unknown as Wrapped,
  reserved,
]

// ==================== 插件入口 ====================

const backend: StorageBackend = new WxStorageBackend()
const custom: StorageBackend = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }
const persistenceOptions: PersistenceOptions<ConsumerState> = {
  key: (storeName) => 'k_' + storeName,
  storage: backend,
  filter: (state) => ({ count: state.count }),
  validate: (state) => typeof state === 'object' && state !== null,
  restore: true,
  debounce: 100,
  clearOnUninstall: false,
  schemaVersion: 2,
  migrations: { 2: (data) => ({ ...data }) },
}
const persist = persistencePlugin({ key: 'k', filter: false })
const persistFromSubpath = persistenceOnly({ key: 'k', filter: (state) => state })
const backendFromSubpath = new WxStorageBackendOnly()
const sink: LogSink = { log: () => undefined, error: () => undefined }
const loggerOptions: LoggerPluginOptions = { sink }
const logger = loggerPlugin(loggerOptions)
const loggerFromSubpath = loggerOnly({})
const metricsSink: MetricsSink = { report: (event: MetricsEvent) => void event.notifications }
const metricsOptions: MetricsPluginOptions = { sink: metricsSink, sampleRate: 0.5 }
const metrics = metricsPlugin(metricsOptions)
const collector: MetricsCollector | undefined = metrics.collector
store.use(persist)
store.use(logger)
store.use(metrics)
void [custom, persistenceOptions, persist, persistFromSubpath, backendFromSubpath, logger, loggerFromSubpath, metricsOptions, collector]

export {}
