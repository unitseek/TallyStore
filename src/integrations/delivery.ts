/** TallyStore - 宿主写入：微任务合并、有界重试与僵尸代际防护、setData 载荷预算守卫 */

import { estimateJsonBytes } from '../core/utils/helpers.js'
import { copyOwnEntries } from './host.js'

/**
 * 映射写入的调度器：
 * - 同步模式直接写宿主（保持既有语义）
 * - 合并模式把同一 tick 的多次写入合并为一次 `setData`，减少 Skyline 跨线程数据传递；
 *   初始映射由 `flushNow()` 同步交付，避免 onLoad/attached 里读到空 data
 * - 合并模式的异步写入失败做**有界自动重试**（最多 `WRITER_MAX_RETRIES` 次微任务，成功即停）：
 *   瞬时失败自动恢复视图，不需要业务侧再触发一次变更；重试耗尽后保留 pending、等下一次
 *   外部写入合并重试，并**只上报一次** onError（不随重试逐次刷屏，也不无限自动重排）
 */
export interface UpdatesWriter {
  write(updates: Record<string, unknown>): void
  /** 立即交付已挂起的写入（同步）；无挂起时为空操作 */
  flushNow(): void
  /** 取消挂起写入并关闭写入器（卸载/重入时调用） */
  cancel(): void
}

/** 合并模式写入失败后的自动重试上限（成功即停；耗尽后保留 pending，等下一次外部写入） */
const WRITER_MAX_RETRIES = 3

export function createUpdatesWriter(write: (updates: Record<string, unknown>) => void, microtask: boolean, onError: (error: unknown) => void): UpdatesWriter {
  if (!microtask) {
    return { write, flushNow: () => {}, cancel: () => {} }
  }

  let pending: Record<string, unknown> | undefined
  let scheduled = false
  let cancelled = false
  /** 当前失败批次的连续自动重试次数：交付成功或重试耗尽后归零 */
  let retries = 0
  /**
   * 调度代际：flushNow 交付后自增，使此前已排队的微任务作废。
   * 不作废的后果（存量 bug， 收紧断言时暴露）：僵尸微任务会把 flushNow 之后
   * 合并进 pending 的新写入提前冲掉并复位 scheduled；若该批写入失败，重试批次又被
   * 下一个合法微任务再次 flush——同一次逻辑写入产生两次 setData 重试与两次 onError。
   */
  let generation = 0

  const flush = (token: number): (() => void) => {
    return () => {
      if (cancelled) {
        return
      }
      // 僵尸微任务：本次调度已被 flushNow 交付取代，不能复位 scheduled、不能动 pending
      if (token !== generation) {
        return
      }
      scheduled = false
      const batch = pending
      pending = undefined
      if (batch === undefined) {
        return
      }
      try {
        write(batch)
        // 交付成功：复位重试额度，下一次独立失败重新享有完整的自动重试次数
        retries = 0
      } catch (error) {
        // 失败批次以最新值为准保留：失败期间合并进 pending 的新写入会覆盖旧值
        const retry = batch
        if (pending !== undefined) {
          copyOwnEntries(retry, pending)
        }
        pending = retry
        if (retries < WRITER_MAX_RETRIES) {
          retries += 1
          // 有界自动重试：下一个微任务再交付本批（期间新写入继续合并），成功即停
          schedule()
          return
        }
        // 重试耗尽：保留 pending 等下一次外部写入合并重试；onError 只在此处上报一次，
        // 避免持续失败时每个重试都刷屏
        retries = 0
        // onError 是宿主上报通道：它自身抛错不得变成未处理拒绝
        try {
          onError(error)
        } catch {
          // 上报通道失败时只能放弃本次异常，不能吞掉后续写入
        }
      }
    }
  }

  const schedule = (): void => {
    if (scheduled) {
      return
    }
    scheduled = true
    const token = generation
    // 与通知中枢一致：用 Promise 微任务而不是 queueMicrotask，少一个运行时能力判断
    Promise.resolve().then(flush(token))
  }

  return {
    write(updates) {
      if (cancelled) {
        return
      }
      const merged = pending ?? {}
      pending = merged
      copyOwnEntries(merged, updates)
      schedule()
    },
    flushNow() {
      if (cancelled || pending === undefined) {
        return
      }
      const batch = pending
      pending = undefined
      // 作废已排队的微任务：它稍后执行时 token 不匹配，属于空操作（不再能提前冲掉新写入）
      generation += 1
      scheduled = false
      // 初始映射失败与同步模式一致：抛给 connectHost 触发绑定回滚
      write(batch)
      // 同步交付成功同样复位重试额度：此后新的异步失败从完整额度开始
      retries = 0
    },
    cancel() {
      cancelled = true
      pending = undefined
    },
  }
}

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
