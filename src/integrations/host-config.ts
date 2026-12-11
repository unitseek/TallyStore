/** TallyStore - 宿主配置与成员写入：配置浅拷贝（保留原型）、自有属性可写判定与覆写 */

import { setOwnEntry } from './mapping.js'

/**
 * 某键能否被写成（或被改写成）target 的自有属性。
 * 导出供 Component 集成复用：组件绑定路径与 bindActions 必须是同一套可写判定。
 */
export function canOwnKey(target: object, key: string): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  if (!descriptor) {
    return Object.isExtensible(target)
  }
  return descriptor.configurable || descriptor.writable === true
}

/**
 * 以指定值覆写宿主键，并沿用原成员的 enumerable / configurable。
 * 导出供 Component 集成复用：两条绑定路径共用同一写入语义，避免各自复制后漂移。
 */
export function defineOwnValue(target: Record<string, unknown>, key: string, value: unknown, original: PropertyDescriptor | undefined): void {
  const locked = original !== undefined && !original.configurable
  Object.defineProperty(target, key, {
    value,
    writable: true,
    // 保留原 enumerable：硬编 true 会在绑定期间把宿主的非枚举属性翻成枚举，解绑才复原
    enumerable: original ? original.enumerable : true,
    configurable: locked ? false : true,
  })
}

/** 把 source 的自有可枚举键逐个写进 target（等价于 Object.assign，但按自有属性写入） */
export function copyOwnEntries(target: Record<string, unknown>, source: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(source)) {
    setOwnEntry(target, key, value)
  }
}

/**
 * 浅拷贝宿主配置并保留原型，Page/Component/App 三入口共用：
 * - 类实例 / Object.create 组织的配置，其原型上的生命周期/方法不能丢（展开只复制自有属性）；
 * - 用展开（CreateDataProperty 语义）复制自有属性，再单独恢复原型——Object.assign 的 [[Set]]
 *   在配置自带可枚举 "__proto__" 键时会命中原型 setter，替换返回对象的原型（原型污染）。
 */
export function copyConfigPreservingPrototype<T extends object>(config: T): T {
  const copy = { ...(config as Record<string, unknown>) } as T
  Object.setPrototypeOf(copy, Object.getPrototypeOf(config))
  return copy
}
