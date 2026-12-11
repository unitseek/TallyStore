/** 状态代理的共享底层：内建对象判定、代理缓存、子值包装、方法绑定、Proxy 不变量 */

import type { ProxyCache } from './types.js'

/** 需要拦截的数组变异方法（模块级 Set：get 陷阱 O(1) 命中） */
export const ARRAY_MUTATING_METHODS: ReadonlySet<string> = new Set(['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill', 'copyWithin'])

/**
 * 内建对象判定：这些对象经 Proxy 包装后内部槽位语义被破坏——
 * Map/Set 的写操作走内部槽位、不触发 set 陷阱；Proxy 也无法被序列化机制克隆。
 * 原生小程序是单 realm 宿主，instanceof 即完整判据。
 */
export function isBuiltinObject(value: object): boolean {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof WeakMap ||
    value instanceof WeakSet ||
    value instanceof ArrayBuffer ||
    (typeof SharedArrayBuffer !== 'undefined' && value instanceof SharedArrayBuffer) ||
    value instanceof DataView
  )
}

/** Map 判定（供类型收窄用） */
export function isMapLike(value: object): value is Map<unknown, unknown> {
  return value instanceof Map
}

/** Set 判定（供类型收窄用） */
export function isSetLike(value: object): value is Set<unknown> {
  return value instanceof Set
}

/** 创建 Proxy 缓存实例 */
export function createProxyCache(): ProxyCache {
  const weakMap = new WeakMap<object, object>()
  return {
    get: (target: object) => weakMap.get(target),
    set: (target: object, proxy: object) => {
      weakMap.set(target, proxy)
    },
    delete: (target: object) => weakMap.delete(target),
  }
}

/** Proxy 不变量：不可配置且不可写的自有数据属性必须原样返回，不能包装 */
export function lockedOwnValue(target: object, key: PropertyKey): { locked: boolean; value?: unknown } {
  const descriptor = Object.getOwnPropertyDescriptor(target, key)
  if (descriptor && !descriptor.configurable && 'value' in descriptor && !descriptor.writable) {
    return { locked: true, value: descriptor.value }
  }
  return { locked: false }
}

/** 方法绑定缓存：按 (owner, key, 当前底层函数) 复用 */
export type BoundMethodCache = WeakMap<object, Map<string | symbol, { raw: unknown; bound: unknown }>>

export function createBoundMethodCache(): BoundMethodCache {
  return new WeakMap()
}

/**
 * 非普通实例（类实例、类型化数组）的方法绑定到原始接收者：
 * 代理接收者会让 #private 字段与内部槽位取不到值。
 */
export function bindMethodToOwner(cache: BoundMethodCache, owner: object, key: string | symbol, raw: unknown): unknown {
  let byKey = cache.get(owner)
  if (!byKey) {
    byKey = new Map()
    cache.set(owner, byKey)
  }
  const cached = byKey.get(key)
  // 只在底层函数没换时复用：内部访问可以把方法整个换掉
  if (cached !== undefined && cached.raw === raw) {
    return cached.bound
  }
  const bound = (raw as (...args: unknown[]) => unknown).bind(owner)
  byKey.set(key, { raw, bound })
  return bound
}

/** 写陷阱的操作种类：策略据此分流 */
export type WriteOp = 'set' | 'delete' | 'defineProperty' | 'setPrototypeOf' | 'preventExtensions'

/**
 * 写陷阱策略：状态保护层（拦截非法直写）与脏跟踪层（写入归因）共用同一套骨架
 * （createWriteTraps），各自只提供「是否拦截 / 如何解包 / 是否算变更」的判断。
 * 六个陷阱的调用次序、Proxy 不变量（失败如实返回 false、描述符标志位逐字保留）只在骨架里实现一次，
 * 避免两套实现漂移。
 */
export interface WriteTrapPolicy<T extends object> {
  /** 对象自身的路径（原型 / 可扩展性变更改的是对象本身，不是某个键） */
  selfPath: string
  /** 键的路径（错误消息 / 归因用） */
  formatPath(key: string | symbol): string
  /** 写入落地前的拦截：抛错即阻止写入。value 为调用方传入的原始值（defineProperty 为描述符） */
  beforeWrite(op: WriteOp, obj: T, key: string | symbol | undefined, value: unknown): void
  /** 底层反射操作之前的准备：五个写陷阱都与 finallyWrite 成对调用；beforeWrite 抛错时两者都不调用 */
  beginWrite?(op: WriteOp, obj: T, key: string | symbol | undefined): void
  /** 底层反射操作之后的清理：成功或抛错都调用 */
  finallyWrite?(op: WriteOp, obj: T, key: string | symbol | undefined): void
  /** 写入前的现场（等值 / 存在性判定用），在底层操作之前采集；返回值原样传给 afterWrite */
  captureBefore?(op: WriteOp, obj: T, key: string | symbol | undefined): unknown
  /** 仅在底层反射操作返回 true 时调用。value 为实际生效的值（set 为解包后的值，defineProperty 为归一化后的描述符） */
  afterWrite?(op: WriteOp, obj: T, key: string | symbol | undefined, value: unknown, before: unknown): void
  /** 解包：写进裸目标的值不得夹带代理 */
  unwrap(value: unknown): unknown
  /** defineProperty 的描述符归一化（缺省：仅解包 value） */
  rewriteDescriptor?(obj: T, key: string | symbol, descriptor: PropertyDescriptor): PropertyDescriptor
  /** set 是否把 receiver 透传给 Reflect.set（原型 setter 的 this 保持为代理） */
  passReceiver?: boolean
  /** getOwnPropertyDescriptor 取出的子值包装（必须与该代理的 get 陷阱同口径） */
  wrapDescriptorValue(obj: T, key: string | symbol, value: unknown): unknown
}

/** 生成六个写陷阱（set / deleteProperty / defineProperty / setPrototypeOf / preventExtensions / getOwnPropertyDescriptor） */
export function createWriteTraps<T extends object>(
  policy: WriteTrapPolicy<T>,
): Pick<ProxyHandler<T>, 'set' | 'deleteProperty' | 'defineProperty' | 'setPrototypeOf' | 'preventExtensions' | 'getOwnPropertyDescriptor'> {
  return {
    set(obj: T, key: string | symbol, value: unknown, receiver: object): boolean {
      policy.beforeWrite('set', obj, key, value)
      const before = policy.captureBefore?.('set', obj, key)
      policy.beginWrite?.('set', obj, key)
      try {
        const effective = policy.unwrap(value)
        // Reflect.set 而非裸赋值：写陷阱必须如实报告底层是否写成功（目标被冻结/不可写时）
        const success = policy.passReceiver ? Reflect.set(obj, key, effective, receiver) : Reflect.set(obj, key, effective)
        if (success) policy.afterWrite?.('set', obj, key, effective, before)
        return success
      } finally {
        policy.finallyWrite?.('set', obj, key)
      }
    },
    deleteProperty(obj: T, key: string | symbol): boolean {
      policy.beforeWrite('delete', obj, key, undefined)
      const before = policy.captureBefore?.('delete', obj, key)
      policy.beginWrite?.('delete', obj, key)
      try {
        // 不可配置属性上 delete 会失败，恒返回 true 违反 Proxy 不变量
        const success = Reflect.deleteProperty(obj, key)
        if (success) policy.afterWrite?.('delete', obj, key, undefined, before)
        return success
      } finally {
        policy.finallyWrite?.('delete', obj, key)
      }
    },
    defineProperty(obj: T, key: string | symbol, descriptor: PropertyDescriptor): boolean {
      policy.beforeWrite('defineProperty', obj, key, descriptor)
      const before = policy.captureBefore?.('defineProperty', obj, key)
      let normalized = descriptor
      if (policy.rewriteDescriptor !== undefined) {
        normalized = policy.rewriteDescriptor(obj, key, descriptor)
      } else if ('value' in descriptor) {
        normalized = { ...descriptor, value: policy.unwrap(descriptor.value) }
      }
      policy.beginWrite?.('defineProperty', obj, key)
      try {
        const success = Reflect.defineProperty(obj, key, normalized)
        if (success) policy.afterWrite?.('defineProperty', obj, key, normalized, before)
        return success
      } finally {
        policy.finallyWrite?.('defineProperty', obj, key)
      }
    },
    setPrototypeOf(obj: T, proto: object | null): boolean {
      policy.beforeWrite('setPrototypeOf', obj, undefined, proto)
      policy.beginWrite?.('setPrototypeOf', obj, undefined)
      try {
        // 目标不可扩展且原型不同时 Reflect.setPrototypeOf 返回 false：恒返回 true 会违反 Proxy 不变量
        const success = Reflect.setPrototypeOf(obj, proto)
        if (success) policy.afterWrite?.('setPrototypeOf', obj, undefined, proto, undefined)
        return success
      } finally {
        policy.finallyWrite?.('setPrototypeOf', obj, undefined)
      }
    },
    preventExtensions(obj: T): boolean {
      policy.beforeWrite('preventExtensions', obj, undefined, undefined)
      policy.beginWrite?.('preventExtensions', obj, undefined)
      try {
        // 只有目标真的变为不可扩展才可返回 true（Proxy 不变量）
        const success = Reflect.preventExtensions(obj)
        if (success) policy.afterWrite?.('preventExtensions', obj, undefined, undefined, undefined)
        return success
      } finally {
        policy.finallyWrite?.('preventExtensions', obj, undefined)
      }
    },
    getOwnPropertyDescriptor(obj: T, key: string | symbol): PropertyDescriptor | undefined {
      const descriptor = Reflect.getOwnPropertyDescriptor(obj, key)
      // 访问器描述符没有 value 字段；其余标志位必须逐字保留：Object.keys / JSON.stringify / 展开都靠 enumerable 判定
      if (!descriptor || !('value' in descriptor)) {
        return descriptor
      }
      const wrapped = policy.wrapDescriptorValue(obj, key, descriptor.value)
      return wrapped === descriptor.value ? descriptor : { ...descriptor, value: wrapped }
    },
  }
}

/**
 * 代理 → 原始对象的登记表：状态保护层与脏跟踪层共用同一份，
 * 任一层产出的代理写进另一层管辖的容器时都能被解包成原始对象（不会把代理落进裸状态）。
 */
export interface ProxyRegistry {
  register(proxy: object, target: object): void
  /** 代理 → 原始对象；非对象或未登记的值返回 undefined */
  lookup(value: unknown): object | undefined
}

export function createProxyRegistry(): ProxyRegistry {
  const targets = new WeakMap<object, object>()
  return {
    register: (proxy, target) => {
      targets.set(proxy, target)
    },
    lookup: (value) => (value !== null && typeof value === 'object' ? targets.get(value) : undefined),
  }
}
