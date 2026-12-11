/** TallyStore - 映射更新器：基线比对、脏键过滤、跨 mapper 合并订阅与回滚、初始值可序列化守卫 */

import type { Store, State } from '../types/store.js'
import { isProduction } from '../core/store/utils.js'
import { TallyStoreError, ErrorCode } from '../core/errors/TallyStoreError.js'
import { findUnserializablePaths } from '../core/utils/serializable.js'
import { isMapLike, isSetLike } from '../core/store/proxyCore.js'
import { estimateJsonBytes } from '../core/utils/helpers.js'
import { setOwnEntry } from './mapping.js'
import { cleanupBindings } from './host.js'

/** 基线取值失败的哨兵：与任何真实状态值都不相等（safeEqual / === 均判为「有变化」），恢复后首次成功值必定下发 */
const MISSING_BASELINE = Symbol('tallystore.missingBaseline')

/** 生成绑定到 store 的订阅函数（readOnly 透传），供 Page/Component/App 集成共用 */
export function createStoreSubscriber<S extends State>(store: Store<S>): (callback: () => void, subscribeOptions?: { readOnly?: boolean }) => () => void {
  return (callback: () => void, subscribeOptions?: { readOnly?: boolean }) => store.subscribe(callback, subscribeOptions)
}

/**
 * 创建映射更新器：把 mappings 指定的 store 值合并为一次 setter 调用。
 * changedKeys 只对 state 映射可用；缺失时对象值按「宁多勿漏」始终发送。
 * validateInitial（可选）在初始映射时逐键校验值（可序列化校验）。
 * reportInvalidRuntime（可选）在运行期组装载荷后递归校验不可序列化值：
 * 命中时该本地键从本次 setData 载荷剔除、绝不传给宿主，且不推进 prevValues（下次通知可重试）。
 * reportInitialError（可选）：基线取值抛错的键（典型是 getter 在初始状态抛错）跳过初始下发，
 * 其余键照常；错误经该回调上报（不抛，绑定不回滚）。与运行期的单键隔离同口径。
 */
export function createMapper(
  mappings: Record<string, string>,
  getValue: (storeKey: string) => unknown,
  setter: (updates: Record<string, unknown>) => void,
  changedKeys?: (storeKey: string) => boolean,
  validateInitial?: (localKey: string, value: unknown) => void,
  reportInvalidRuntime?: (localKey: string, paths: readonly string[]) => void,
  reportInitialError?: (localKey: string, error: unknown) => void,
): { update: () => void } {
  const entries = Object.entries(mappings)

  if (entries.length === 0) {
    return { update: () => {} }
  }

  // 记录上次各映射键的值用于跳过无变化的 setData；小程序 setData 开销大，
  // 与本地映射无关的 store 变化不应触发视图更新
  const prevValues: Record<string, unknown> = {}
  const baselineErrors: Array<[string, unknown]> = []
  for (const [localKey, storeKey] of entries) {
    try {
      setOwnEntry(prevValues, localKey, getValue(storeKey))
    } catch (error) {
      // 基线取值失败：该键跳过初始下发（记哨兵基线，恢复后的首次成功值必定下发），其余键照常绑定
      setOwnEntry(prevValues, localKey, MISSING_BASELINE)
      baselineErrors.push([localKey, error])
    }
  }

  const updateAll = () => {
    const updates: Record<string, unknown> = {}
    // 通过脏键过滤的候选键：[localKey, 状态原始值, 实际下发值]（undefined 已按既有口径转 null）。
    // prevValues 仍记录「状态原始值」以保持既有 undefined→null「只清一次」的基线语义
    const candidates: Array<[string, unknown, unknown]> = []
    // 单键取值失败延迟抛出：坏键先跳过，其余键照常合并进本轮 setData，
    // 批次结束后把第一个错误抛给订阅通道（StoreNotifier 经 onListenerError 上报到 onError）
    let deferredError: unknown
    let hasDeferredError = false
    // setter 成功前不推进 prevValues：setData 抛错/载荷校验剔除时这些键从未成功下发，
    // 先记成新值会让下一次无关通知把它们当「无变化」永久跳过
    const pendingPrevValues: Array<[string, unknown]> = []
    for (const [localKey, storeKey] of entries) {
      let next: unknown
      try {
        next = getValue(storeKey)
      } catch (error) {
        // 不更新 prevValues：状态恢复后的下次通知会重新交付，自愈不需要额外机制
        if (!hasDeferredError) {
          deferredError = error
          hasDeferredError = true
        }
        continue
      }
      const isObjectValue = next !== null && typeof next === 'object'
      let include: boolean
      if (isObjectValue) {
        // 对象值：引用未变且本批次该键未被标脏则跳过，避免大体量对象在无关变更时反复整包下发
        const dirty = changedKeys ? changedKeys(storeKey) : true
        include = !(next === prevValues[localKey] && !dirty)
      } else {
        include = !safeEqual(next, prevValues[localKey])
      }
      if (include) {
        // 微信 setData 不接受 undefined（报错且字段不生效）：状态值变成 undefined 时
        // 显式下发 null 才能清掉宿主旧值，否则页面/globalData 会永久停留在上一个值
        candidates.push([localKey, next, next === undefined ? null : next])
      }
    }

    //  /：setter 前对整批载荷做递归校验——命中函数 / BigInt / Symbol / Map / Set / 类实例 /
    // 循环引用的本地键剔除并上报（开发期 console.error + onError，生产期仅 onError），
    // 绝不把非法值传给宿主 setData。被剔除的键不推进 prevValues：下一次通知仍会重新尝试（可自愈）
    const invalidLocalKeys = new Set<string>()
    if (candidates.length > 0 && reportInvalidRuntime !== undefined) {
      for (const [localKey, , delivered] of candidates) {
        let paths: string[]
        try {
          paths = findUnserializablePaths(delivered, 'mapping')
        } catch {
          // 校验自身抛错（极端 Proxy / throwing getter）：按不可序列化 fail-closed 处理，路径不可判定
          paths = ['<unverifiable>']
        }
        if (paths.length === 0) continue
        invalidLocalKeys.add(localKey)
        reportInvalidRuntime(localKey, paths)
      }
    }

    const deliveredCandidates = candidates.filter(([localKey]) => !invalidLocalKeys.has(localKey))
    const changed = deliveredCandidates.length > 0
    if (changed) {
      for (const [localKey, rawNext, delivered] of deliveredCandidates) {
        setOwnEntry(updates, localKey, delivered)
        // 基线记状态原始值（undefined 仍记 undefined）：保持「undefined→null 只清一次」既有语义
        pendingPrevValues.push([localKey, rawNext])
      }
      setter(updates)
    }
    for (const [localKey, next] of pendingPrevValues) {
      setOwnEntry(prevValues, localKey, next)
    }
    if (hasDeferredError) {
      throw deferredError
    }
  }

  // 初始值：全空则不调用 setter，避免 setData({}) 走一次无意义的视图更新往返。
  // （有意取舍，不改行为）：初始 undefined 的映射键不下发 null——宿主自有 data 键已由
  // claimLocalKeys 拦截，此处下发 null 只会在挂载瞬间清掉宿主默认值；运行期 undefined→null 的
  // 清值语义针对「已有下发基线」的键，两者口径不同，故保留并在类型/文档层说明
  const initialValues: Record<string, unknown> = {}
  for (const [localKey] of entries) {
    if (prevValues[localKey] !== undefined && prevValues[localKey] !== MISSING_BASELINE) {
      // 初始映射逐键校验可序列化性（开发期抛错指出字段；生产期上报放行）
      validateInitial?.(localKey, prevValues[localKey])
      setOwnEntry(initialValues, localKey, prevValues[localKey])
    }
  }
  if (Object.keys(initialValues).length > 0) {
    setter(initialValues)
  }
  // 初始下发完成后统一上报基线失败键（不抛：绑定继续）
  if (reportInitialError !== undefined) {
    for (const [localKey, error] of baselineErrors) {
      reportInitialError(localKey, error)
    }
  }

  return { update: updateAll }
}

/**
 * 为同一宿主创建 state + getters 两个 mapper。
 * 两者共享调用方随后建立的一条订阅，避免同时配两类映射时占两份订阅额度。
 * 初始映射时逐键做可序列化校验。
 */
export function bindMapperPair<S extends State>(
  store: Store<S>,
  stateMapping: Record<string, string>,
  gettersMapping: Record<string, string>,
  setter: (updates: Record<string, unknown>) => void,
  reportInitialError?: (localKey: string, error: unknown) => void,
): Array<{ update: () => void }> {
  const mappers: Array<{ update: () => void }> = []
  const report = (error: TallyStoreError): void => {
    store.hooks.emit('onError', error, 'mapping')
  }
  //  /  运行期载荷校验的报告出口：错误码 INVALID_MAPPING + source 'mapping'，
  // 开发期额外 console.error；context 只带标识类字段（localKey / paths），不带状态明文
  const reportRuntimeInvalid = (localKey: string, paths: readonly string[], kind: string): void => {
    const error = new TallyStoreError(
      ErrorCode.INVALID_MAPPING,
      '[TallyStore] ' +
        kind +
        ' 映射字段 "' +
        localKey +
        '"（store "' +
        store.name +
        '"）的运行期值不可序列化（' +
        paths.join(', ') +
        '）：已从本次 setData 载荷剔除，绝不写入宿主；请在 action 内派生可序列化普通数据（Date/RegExp 允许）',
      { storeName: store.name, localKey, mapping: kind, paths: [...paths] },
    )
    if (!isProduction()) {
      console.error(error.message)
    }
    report(error)
  }
  // 按解析后的映射大小判定，不看选项真值：mapState: [] / {} 为真值，
  // push 一个 no-op mapper 会绕过 subscribeMappers 的空数组短路、白占一条订阅额度
  if (Object.keys(stateMapping).length > 0) {
    mappers.push(
      createMapper(
        stateMapping,
        (key) => store.state[key as keyof S],
        setter,
        (key) => store.isStateKeyDirty(key),
        (localKey, value) => assertMappedValueSerializable(store.name, localKey, 'mapState', value, report),
        (localKey, paths) => reportRuntimeInvalid(localKey, paths, 'mapState'),
        reportInitialError,
      ),
    )
  }
  if (Object.keys(gettersMapping).length > 0) {
    mappers.push(
      createMapper(
        gettersMapping,
        (key) => store.getter(key),
        setter,
        undefined,
        (localKey, value) => assertMappedValueSerializable(store.name, localKey, 'mapGetters', value, report),
        (localKey, paths) => reportRuntimeInvalid(localKey, paths, 'mapGetters'),
        reportInitialError,
      ),
    )
  }
  return mappers
}

/** subscribeMappers 的返回：退订句柄 + 手动重跑全部 mapper（回前台对齐用） */
export interface MapperSubscription {
  unsubscribe: () => void
  /** 以当前状态重跑全部 mapper（不经过通知链；错误按订阅回调同口径延迟抛出） */
  runMappers: () => void
}

/** 把多个映射更新器合并进同一条只读订阅（每个宿主实例一条）；wrapListener 可包通知外壳（ 跨 mapper 合并） */
export function subscribeMappers(
  subscribeStore: (callback: () => void, options?: { readOnly?: boolean }) => () => void,
  mappers: ReadonlyArray<{ update: () => void }>,
  wrapListener?: (run: () => void) => () => void,
): MapperSubscription {
  if (mappers.length === 0) {
    return { unsubscribe: () => {}, runMappers: () => {} }
  }
  const runMappers = (): void => {
    // 单更新器失败不得拖垮同批其余映射：先跑完全部更新器，再抛本轮第一个错误，
    // 由 StoreNotifier 的 onListenerError → onError 上报
    let deferredError: unknown
    let hasDeferredError = false
    for (const mapper of mappers) {
      try {
        mapper.update()
      } catch (error) {
        if (!hasDeferredError) {
          deferredError = error
          hasDeferredError = true
        }
      }
    }
    if (hasDeferredError) {
      throw deferredError
    }
  }
  const listener = wrapListener !== undefined ? wrapListener(runMappers) : runMappers
  return {
    unsubscribe: subscribeStore(listener, { readOnly: true }),
    runMappers,
  }
}

/**
 * 执行一次宿主绑定；中途抛错时回滚已登记的绑定并原样重抛。
 * 错误抛回框架归因，且调用方不得在失败后继续跑用户生命周期（映射尚未就绪）。
 */
export function bindWithRollback(label: string, unbinds: Array<() => void>, bind: () => void): void {
  try {
    bind()
  } catch (error) {
    cleanupBindings(unbinds)
    if (!isProduction()) {
      console.warn(`[${label}] 绑定映射失败，已回滚本次登记的订阅`, error)
    }
    throw error
  }
}

/** 原始值比较：处理 NaN 与引用相等 */
function safeEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true
  }
  return typeof a === 'number' && typeof b === 'number' && isNaN(a) && isNaN(b)
}

/** 判断初始映射值是否「直接映射不可序列化」，是则返回种类标签，否则 null（同一口径） */
export function unserializableKind(value: unknown): string | null {
  if (typeof value === 'function') return '函数'
  // bigint/symbol 不是 JSON 可序列化值（BigInt 抛错、symbol 被静默丢弃），
  // 必须在开发期 fail-fast 指出字段，而不是退化成难定位的 HOST_WRITE_ERROR
  if (typeof value === 'bigint') return 'BigInt'
  if (typeof value === 'symbol') return 'Symbol'
  if (value === null || typeof value !== 'object') return null
  if (isMapLike(value)) return 'Map'
  if (isSetLike(value)) return 'Set'
  if (Array.isArray(value)) return cycleOrNull(value)
  const proto = Object.getPrototypeOf(value)
  // 纯对象（含 Object.create(null)）可序列化；Date/RegExp 由 setData 序列化支持，放行；其余为类实例
  if (proto === Object.prototype || proto === null) return cycleOrNull(value)
  if (value instanceof Date || value instanceof RegExp) return null
  return '类实例'
}

/** 纯对象/数组的循环引用探测：estimateJsonBytes 返回 -1 即不可序列化（含子字段 BigInt） */
function cycleOrNull(value: object): string | null {
  // 循环引用探测需要一次完整 JSON.stringify + 逐码点计数。生产期不做这次整树估算，
  // 由载荷守卫与 HOST_WRITE_ERROR 兜底真正的下发失败（与 assertMappedValueSerializable
  // 文档口径一致）；开发期保留早失败收益。bigint/symbol/Map/Set 等廉价判定两期都保留。
  if (isProduction()) return null
  return estimateJsonBytes(value) === -1 ? '循环引用（或子字段含 BigInt）' : null
}

/**
 * 绑定期校验单个映射值的可序列化性（初始映射时逐键检查）。
 * 开发期抛 INVALID_MAPPING 并指出字段；生产期上报并放行（交付链路自身的
 * HOST_WRITE_ERROR / 载荷守卫会兜底真正的下发失败）。
 */
export function assertMappedValueSerializable(
  storeName: string,
  localKey: string,
  kind: string,
  value: unknown,
  report: (error: TallyStoreError) => void,
): void {
  const kindLabel = unserializableKind(value)
  if (kindLabel === null) return
  const message =
    '[TallyStore] ' +
    kind +
    ' 映射字段 "' +
    localKey +
    '"（store "' +
    storeName +
    '"）的值不可直接映射：' +
    kindLabel +
    '。请在 action 内派生普通数据后再映射（setData 不接受函数；Map/Set 需派生数组/对象）'
  const error = new TallyStoreError(ErrorCode.INVALID_MAPPING, message, { storeName, localKey, mapping: kind })
  if (isProduction()) {
    report(error)
  } else {
    throw error
  }
}
