/** TallyStore - 宿主写入调度器：微任务合并、有界重试与僵尸代际防护 */

import { copyOwnEntries } from './host-config.js'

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
