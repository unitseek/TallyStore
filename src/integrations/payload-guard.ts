/** TallyStore - setData 载荷守卫：单次字节预算估算与告警 */

import { estimateJsonBytes } from '../core/utils/helpers.js'

/** 微信 setData 单次数据上限（1024KB，官方口径；发布前按平台事实清单复核） */
export const DEFAULT_MAX_PAYLOAD_BYTES = 1024 * 1024

/** 告警消息里列出的最大字段个数 */
const PAYLOAD_WARN_TOP_FIELDS = 3

/**
 * 创建载荷守卫：映射写入前估算载荷字节，超过 maxPayloadBytes 时经 report 告警。
 * 数据仍照常下发——告警的职责是让超限可观测并给出拆分建议，不是替宿主决定丢不丢更新。
 * @param knownBytes 调用方已算好的字节数（connectHost 与指标共用一次估算，避免二次 stringify）
 */
export function createPayloadGuard(
  maxPayloadBytes: number,
  label: string,
  report: (error: Error) => void,
): (updates: Record<string, unknown>, knownBytes?: number) => void {
  if (!(maxPayloadBytes > 0)) {
    return () => {}
  }
  return (updates, knownBytes) => {
    const total = knownBytes ?? estimateJsonBytes(updates)
    if (total < 0) {
      // JSON.stringify 失败（循环引用 / BigInt）时旧实现与「未超限」一并静默跳过，
      // 真正必然失败的载荷反而没有告警；这里单独上报一次，便于定位不可序列化映射值
      report(new Error('[' + label + '] 映射写入载荷无法序列化（循环引用 / BigInt 等）：setData 可能失败，请先在 action 内派生可序列化数据'))
      return
    }
    if (total <= maxPayloadBytes) {
      return
    }
    // 逐字段拆解：定位载荷大头，给出可执行的拆分建议
    const fields: Array<{ key: string; bytes: number }> = []
    for (const key of Object.keys(updates)) {
      const bytes = estimateJsonBytes(updates[key])
      if (bytes > 0) {
        fields.push({ key, bytes })
      }
    }
    fields.sort((a, b) => b.bytes - a.bytes)
    const top = fields
      .slice(0, PAYLOAD_WARN_TOP_FIELDS)
      .map((field) => field.key + '(约 ' + field.bytes + 'B)')
      .join('、')
    const message =
      '[' +
      label +
      '] 映射写入载荷约 ' +
      total +
      'B，超过 maxPayloadBytes=' +
      maxPayloadBytes +
      'B（setData 单次数据上限 ' +
      DEFAULT_MAX_PAYLOAD_BYTES / 1024 +
      'KB），可能造成 setData 失败或卡顿。' +
      '较大字段：' +
      (top || '(逐字段估算失败)') +
      '。建议：把大对象/长列表字段拆分为更细粒度的映射（组件级 mapState、分页下发），或先在 action 内派生最小可渲染切片'
    report(new Error(message))
  }
}
