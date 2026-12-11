/** TallyStore - 映射解析与校验：三类映射归一化、声明期校验、store 形参校验 */

import { isProduction } from '../core/store/utils.js'
import { TallyStoreError, ErrorCode } from '../core/errors/TallyStoreError.js'

/** 映射本地键禁止携带 setData 路径语法；原型敏感键一律拒绝 */
const RESERVED_MAPPING_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function assertMappingKey(key: PropertyKey, source: 'local' | 'store'): string {
  if (typeof key === 'symbol') {
    // symbol 键会被 String() 归一成 'Symbol(x)'，永远命不中真实状态键，静默失效比拒绝更糟
    throw new TypeError('[TallyStore] mapping does not support symbol keys (got ' + String(key) + '); use a string/number key instead')
  }
  const normalized = String(key)
  if (source === 'local' && (RESERVED_MAPPING_KEYS.has(normalized) || /[.[\]]/.test(normalized))) {
    // setData 支持 'a.b' / 'list[0]' 路径写法，本地键必须只有字段名语义
    throw new TypeError(
      '[TallyStore] mapping local key "' +
        normalized +
        '" is not allowed: use a plain field name without "." / "[" / "]" and without prototype-sensitive names',
    )
  }
  return normalized
}

/** 解析映射配置，返回统一的新键值对映射（与入参不共享引用） */
export function parseMapping(mapping: ReadonlyArray<PropertyKey> | Record<string, PropertyKey>): Record<string, string> {
  // 两个分支统一走一次归一化后返回新对象：对象分支直接返回入参会让调用方对解析结果的
  // 写入回灌用户配置，且数字/符号值未经 String 归一无法按 storeKey 查表
  const result: Record<string, string> = {}
  if (Array.isArray(mapping)) {
    for (const key of mapping) {
      const normalized = assertMappingKey(key, 'local')
      setOwnEntry(result, normalized, normalized)
    }
    return result
  }
  // Object.entries 只返回字符串键，symbol 本地键会被静默丢弃；显式拒绝，
  // 与「symbol 静默失效比直接报错更糟」的数组分支口径一致
  for (const symbolKey of Object.getOwnPropertySymbols(mapping)) {
    assertMappingKey(symbolKey, 'local')
  }
  for (const [key, value] of Object.entries(mapping)) {
    const local = assertMappingKey(key, 'local')
    setOwnEntry(result, local, assertMappingKey(value, 'store'))
  }
  return result
}

/** 以自有数据属性写入映射项：`'__proto__'` 用普通赋值会命中 Object.prototype 的 setter（映射模块内共用） */
export function setOwnEntry<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true })
}

/** 参与解析的三类映射字段（结构类型，避免耦合具体泛型） */
interface MappableOptions {
  mapState?: ReadonlyArray<PropertyKey> | Record<string, PropertyKey>
  mapGetters?: ReadonlyArray<PropertyKey> | Record<string, PropertyKey>
  mapActions?: ReadonlyArray<PropertyKey> | Record<string, PropertyKey>
}

/**
 * 装饰期校验 store 形参：单对象写法 `withPageStore({ store, ... })` 在这里响亮失败并提示两参数签名。
 * 结构性误用抛 TypeError，开发期与生产期一致（不依赖 isProduction）。
 */
export function assertStore(store: unknown, label: string): void {
  const candidate = store as { getState?: unknown; subscribe?: unknown; dispatch?: unknown } | null
  if (
    store === null ||
    typeof store !== 'object' ||
    typeof candidate?.getState !== 'function' ||
    typeof candidate?.subscribe !== 'function' ||
    typeof candidate?.dispatch !== 'function'
  ) {
    const kind = store === null ? 'null' : typeof store
    throw new TypeError(
      '[TallyStore] ' +
        label +
        ': first argument must be a Store created by createStore() (received ' +
        kind +
        '); did you mean ' +
        label +
        '(store, options)?',
    )
  }
}

/** 装饰期校验连接选项：早失败优于 onLoad/attached 里才抛 */
export function assertConnectOptions(options: unknown): void {
  // 结构性误用（非对象/数组）保持 TypeError；语义性取值非法用 INVALID_CONFIG 码
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('[TallyStore] connect options must be a plain object')
  }
  const schedule = (options as { schedule?: unknown }).schedule
  if (schedule !== undefined && schedule !== 'auto' && schedule !== 'sync' && schedule !== 'microtask') {
    throw new TallyStoreError(
      ErrorCode.INVALID_CONFIG,
      '[TallyStore] connect options.schedule must be "auto" | "sync" | "microtask", got ' + String(schedule),
      { option: 'schedule', value: String(schedule) },
    )
  }
  const maxPayloadBytes = (options as { maxPayloadBytes?: unknown }).maxPayloadBytes
  if (maxPayloadBytes !== undefined && (typeof maxPayloadBytes !== 'number' || !Number.isFinite(maxPayloadBytes) || maxPayloadBytes < 0)) {
    throw new TallyStoreError(
      ErrorCode.INVALID_CONFIG,
      '[TallyStore] connect options.maxPayloadBytes must be a non-negative finite number (0 disables the guard), got ' + String(maxPayloadBytes),
      { option: 'maxPayloadBytes', value: String(maxPayloadBytes) },
    )
  }
}

/** 三类映射表的统一形态（本地名 → store 键） */
export interface Mappings {
  stateMapping: Record<string, string>
  gettersMapping: Record<string, string>
  actionsMapping: Record<string, string>
}

/** 解析 ConnectOptions 的三类映射（未提供则为空对象） */
export function resolveMappings(options: MappableOptions): Mappings {
  return {
    stateMapping: options.mapState ? parseMapping(options.mapState) : {},
    gettersMapping: options.mapGetters ? parseMapping(options.mapGetters) : {},
    actionsMapping: options.mapActions ? parseMapping(options.mapActions) : {},
  }
}

/**
 * 只依赖错误上报通道的最小 Store 结构：多个集成 helper 需要向 store.hooks 转投
 * onError；集中一处声明，避免各文件内联结构类型与真实 HookSystem.emit 契约漂移。
 */
export interface ErrorReportingStore {
  hooks: { emit(event: 'onError', error: unknown, source?: string): void }
}

/** 映射声明校验所需的 Store 能力（结构类型，避免泛型耦合） */
interface MappableStore extends ErrorReportingStore {
  name: string
  getState(): object
  getterNames(): string[]
  actions: Record<string, unknown>
}

/**
 * 装饰期校验映射声明：mapState / mapGetters / mapActions 的 storeKey 必须存在于 Store 声明。
 *
 *  口径：开发期抛 TallyStoreError(INVALID_MAPPING) 并指出 Store 与字段名；
 * 生产期剔除非法键（跳过该映射）并经 onError 上报，不阻塞页面渲染。
 * 返回净化后的三类映射（与 resolveMappings 同形态，非法键已移除）。
 *
 * mode='silent'：只做剔除、不抛错也不上报，供装饰期「静默预净化」使用（如
 * withComponentStore 构建配置级 methods）：绑定期 connectHost 会再校验一次并统一上报，
 * 静默模式避免同一非法键被上报两次；生产期之外不使用。
 */
export function validateMappingDeclarations(store: MappableStore, options: MappableOptions, label: string, mode: 'strict' | 'silent' = 'strict'): Mappings {
  const { stateMapping, gettersMapping, actionsMapping } = resolveMappings(options)
  const stateKeys = Object.keys(store.getState() as Record<string, unknown>)
  const getterKeys = store.getterNames()
  const actionKeys = Object.keys(store.actions)

  const check = (mapping: Record<string, string>, kind: 'mapState' | 'mapGetters' | 'mapActions', available: string[]): void => {
    for (const localKey of Object.keys(mapping)) {
      const storeKey = mapping[localKey]
      if (available.includes(storeKey)) continue
      const message =
        '[' +
        label +
        '] ' +
        kind +
        ' 映射的字段 "' +
        storeKey +
        '"（本地名 "' +
        localKey +
        '"）在 store "' +
        store.name +
        '" 中不存在。' +
        '可用字段：' +
        (available.length > 0 ? available.join(', ') : '(无)')
      if (mode === 'silent') {
        // 静默预净化：只剔除，不抛出也不上报（上报由绑定期校验统一负责）
        delete mapping[localKey]
        continue
      }
      const error = new TallyStoreError(ErrorCode.INVALID_MAPPING, message, {
        storeName: store.name,
        mapping: kind,
        localKey,
        storeKey,
        available,
      })
      if (isProduction()) {
        // 生产降级：跳过该键（从映射表剔除），上报后继续
        store.hooks.emit('onError', error, 'mapping')
        delete mapping[localKey]
      } else {
        throw error
      }
    }
  }

  check(stateMapping, 'mapState', stateKeys)
  check(gettersMapping, 'mapGetters', getterKeys)
  check(actionsMapping, 'mapActions', actionKeys)
  return { stateMapping, gettersMapping, actionsMapping }
}
