/** TallyStore - 映射值的可序列化守卫：不可序列化种类判定、循环引用探测、绑定期校验 */

import { isProduction } from '../core/store/utils.js'
import { TallyStoreError, ErrorCode } from '../core/errors/TallyStoreError.js'
import { isMapLike, isSetLike } from '../core/store/proxyCore.js'
import { estimateJsonBytes } from '../core/utils/helpers.js'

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
