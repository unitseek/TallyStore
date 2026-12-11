import {
  ARRAY_MUTATING_METHODS,
  bindMethodToOwner,
  createBoundMethodCache,
  createWriteTraps,
  createProxyRegistry,
  createProxyCache,
  isBuiltinObject,
  isMapLike,
  isSetLike,
  lockedOwnValue,
} from '../../../src/core/store/proxyCore.js'

class Counter {
  #n = 0
  bump(step = 1): number {
    this.#n += step
    return this.#n
  }
  value(): number {
    return this.#n
  }
}

describe('proxyCore · ARRAY_MUTATING_METHODS', () => {
  it('覆盖九个会改变数组内容的变异方法', () => {
    expect([...ARRAY_MUTATING_METHODS].sort()).toEqual(['copyWithin', 'fill', 'pop', 'push', 'reverse', 'shift', 'sort', 'splice', 'unshift'])
  })
})

describe('proxyCore · isBuiltinObject', () => {
  it('九类内建对象都判定为内建', () => {
    const values = [
      new Date(),
      /x/,
      new Map(),
      new Set(),
      new WeakMap(),
      new WeakSet(),
      new ArrayBuffer(2),
      new SharedArrayBuffer(2),
      new DataView(new ArrayBuffer(2)),
    ]
    for (const value of values) {
      expect(isBuiltinObject(value)).toBe(true)
    }
  })

  it('普通对象与函数不是内建对象', () => {
    expect(isBuiltinObject({})).toBe(false)
    expect(isBuiltinObject(Object.create(null))).toBe(false)
    expect(isBuiltinObject(() => undefined)).toBe(false)
  })

  it('宿主没有 SharedArrayBuffer 时判定不抛错且跳过该分支', () => {
    const holder = globalThis as { SharedArrayBuffer?: typeof SharedArrayBuffer }
    const saved = holder.SharedArrayBuffer
    try {
      delete holder.SharedArrayBuffer
      expect(typeof SharedArrayBuffer).toBe('undefined')
      expect(isBuiltinObject(new Date())).toBe(true)
      expect(isBuiltinObject({})).toBe(false)
    } finally {
      holder.SharedArrayBuffer = saved
    }
  })
})

describe('proxyCore · Map/Set 判定', () => {
  it('isMapLike 只认 Map', () => {
    expect(isMapLike(new Map())).toBe(true)
    expect(isMapLike(new Set())).toBe(false)
    expect(isMapLike({})).toBe(false)
  })

  it('isSetLike 只认 Set', () => {
    expect(isSetLike(new Set())).toBe(true)
    expect(isSetLike(new Map())).toBe(false)
    expect(isSetLike({})).toBe(false)
  })
})

describe('proxyCore · createProxyCache', () => {
  it('get/set/delete 按目标对象身份工作', () => {
    const cache = createProxyCache()
    const target = {}
    const proxy = { wrapped: true }

    expect(cache.get(target)).toBeUndefined()
    cache.set(target, proxy)
    expect(cache.get(target)).toBe(proxy)
    expect(cache.delete(target)).toBe(true)
    expect(cache.get(target)).toBeUndefined()
    expect(cache.delete(target)).toBe(false)
  })
})

describe('proxyCore · lockedOwnValue', () => {
  it('不可配置且不可写的自有数据属性判定为锁定并带回原值', () => {
    const target: Record<string, unknown> = {}
    Object.defineProperty(target, 'fixed', { value: { a: 1 }, writable: false, configurable: false })
    expect(lockedOwnValue(target, 'fixed')).toEqual({ locked: true, value: { a: 1 } })
  })

  it('可写或可配置的属性不判定为锁定', () => {
    const target: Record<string, unknown> = {}
    Object.defineProperty(target, 'writableOnly', { value: 1, writable: true, configurable: false })
    Object.defineProperty(target, 'configurableOnly', { value: 2, writable: false, configurable: true })
    expect(lockedOwnValue(target, 'writableOnly').locked).toBe(false)
    expect(lockedOwnValue(target, 'configurableOnly').locked).toBe(false)
  })

  it('访问器属性与不存在的键都不算锁定', () => {
    const target = {
      get getter(): number {
        return 1
      },
    }
    expect(lockedOwnValue(target, 'getter').locked).toBe(false)
    expect(lockedOwnValue(target, 'missing').locked).toBe(false)
  })
})

describe('proxyCore · bindMethodToOwner', () => {
  it('绑定后的方法以原始对象为 this，可访问 #private 字段', () => {
    const cache = createBoundMethodCache()
    const counter = new Counter()
    const proxy = new Proxy(counter, {
      get(target, key) {
        const value = Reflect.get(target, key, target)
        return typeof value === 'function' ? bindMethodToOwner(cache, target, key, value) : value
      },
    })
    expect(proxy.bump(2)).toBe(2)
    expect(proxy.value()).toBe(2)
  })

  it('同一底层函数复用同一绑定，函数被替换后重建绑定', () => {
    const cache = createBoundMethodCache()
    const owner = {
      run(): string {
        return 'old'
      },
    }
    const first = bindMethodToOwner(cache, owner, 'run', owner.run)
    const second = bindMethodToOwner(cache, owner, 'run', owner.run)
    expect(first).toBe(second)

    owner.run = () => 'new'
    const replaced = bindMethodToOwner(cache, owner, 'run', owner.run)
    expect(replaced).not.toBe(first)
    expect((replaced as () => string)()).toBe('new')
  })

  it('绑定缓存按 owner 隔离', () => {
    const cache = createBoundMethodCache()
    const a = { run: () => 'a' }
    const b = { run: () => 'b' }
    expect((bindMethodToOwner(cache, a, 'run', a.run) as () => string)()).toBe('a')
    expect((bindMethodToOwner(cache, b, 'run', b.run) as () => string)()).toBe('b')
  })
})

describe('proxyCore · createWriteTraps', () => {
  type Call = [string, string | symbol | undefined, unknown]

  function makePolicy(overrides: Record<string, unknown> = {}, calls: Call[] = []) {
    const policy = {
      selfPath: '<root>',
      formatPath: (key: string | symbol) => 'p.' + String(key),
      beforeWrite: (op: string, _obj: object, key: string | symbol | undefined, value: unknown) => {
        calls.push(['before:' + op, key, value])
      },
      unwrap: (value: unknown) => (typeof value === 'string' && value.startsWith('wrap:') ? value.slice(5) : value),
      wrapDescriptorValue: (_obj: object, _key: string | symbol, value: unknown) => (typeof value === 'number' ? value + 100 : value),
      ...overrides,
    }
    return { policy: policy as never, calls }
  }

  const record = (calls: Call[], prefix: string) => (op: string, _obj: object, key: string | symbol | undefined, value?: unknown) => {
    calls.push([prefix + op, key, value])
  }

  it('六个陷阱按序触发 beforeWrite / beginWrite / afterWrite / finallyWrite，afterWrite 只在成功时触发', () => {
    const calls: Call[] = []
    const { policy } = makePolicy(
      {
        captureBefore: (op: string, _obj: object, key: string | symbol | undefined) => {
          calls.push(['capture:' + op, key, undefined])
          return 'before-state'
        },
        beginWrite: record(calls, 'begin:'),
        finallyWrite: record(calls, 'finally:'),
        afterWrite: (op: string, _obj: object, key: string | symbol | undefined, value: unknown, before: unknown) => {
          calls.push(['after:' + op, key, [value, before]])
        },
      },
      calls,
    )
    const target: Record<string, unknown> = {}
    const proxy = new Proxy(target, createWriteTraps(policy))

    proxy.a = 'wrap:1'
    expect(target.a).toBe('1')
    expect(calls).toEqual([
      ['before:set', 'a', 'wrap:1'],
      ['capture:set', 'a', undefined],
      ['begin:set', 'a', undefined],
      ['after:set', 'a', ['1', 'before-state']],
      ['finally:set', 'a', undefined],
    ])

    calls.length = 0
    delete proxy.a
    expect('a' in target).toBe(false)
    expect(calls).toEqual([
      ['before:delete', 'a', undefined],
      ['capture:delete', 'a', undefined],
      ['begin:delete', 'a', undefined],
      ['after:delete', 'a', [undefined, 'before-state']],
      ['finally:delete', 'a', undefined],
    ])

    calls.length = 0
    const descriptor = { value: 'wrap:2', writable: true, enumerable: true, configurable: true }
    Object.defineProperty(proxy, 'b', descriptor)
    expect(target.b).toBe('2')
    expect(calls).toEqual([
      ['before:defineProperty', 'b', descriptor],
      ['capture:defineProperty', 'b', undefined],
      ['begin:defineProperty', 'b', undefined],
      ['after:defineProperty', 'b', [{ ...descriptor, value: '2' }, 'before-state']],
      ['finally:defineProperty', 'b', undefined],
    ])

    calls.length = 0
    const proto = { tag: 'proto' }
    // Object.setPrototypeOf / preventExtensions 返回对象本身（陷阱的布尔返回值由 Reflect.* 断言覆盖）
    expect(Object.setPrototypeOf(proxy, proto)).toBe(proxy)
    expect(Object.getPrototypeOf(target)).toBe(proto)
    expect(calls).toEqual([
      ['before:setPrototypeOf', undefined, proto],
      ['begin:setPrototypeOf', undefined, undefined],
      ['after:setPrototypeOf', undefined, [proto, undefined]],
      ['finally:setPrototypeOf', undefined, undefined],
    ])

    calls.length = 0
    expect(Object.preventExtensions(proxy)).toBe(proxy)
    expect(Object.isExtensible(target)).toBe(false)
    expect(calls).toEqual([
      ['before:preventExtensions', undefined, undefined],
      ['begin:preventExtensions', undefined, undefined],
      ['after:preventExtensions', undefined, [undefined, undefined]],
      ['finally:preventExtensions', undefined, undefined],
    ])
  })

  it('beforeWrite 抛错时底层不写入，beginWrite / finallyWrite 不调用', () => {
    const calls: Call[] = []
    const { policy } = makePolicy(
      {
        beforeWrite: (op: string) => {
          calls.push(['before:' + op, undefined, undefined])
          throw new Error('denied ' + op)
        },
        beginWrite: record(calls, 'begin:'),
        finallyWrite: record(calls, 'finally:'),
      },
      calls,
    )
    const target: Record<string, unknown> = { a: 1 }
    const proxy = new Proxy(target, createWriteTraps(policy))
    expect(() => {
      proxy.a = 2
    }).toThrow('denied set')
    expect(() => {
      delete proxy.a
    }).toThrow('denied delete')
    expect(() => Object.defineProperty(proxy, 'b', { value: 1 })).toThrow('denied defineProperty')
    expect(() => Object.setPrototypeOf(proxy, null)).toThrow('denied setPrototypeOf')
    expect(() => Object.preventExtensions(proxy)).toThrow('denied preventExtensions')
    expect(target).toEqual({ a: 1 })
    expect(Object.getPrototypeOf(target)).toBe(Object.prototype)
    expect(Object.isExtensible(target)).toBe(true)
    expect(calls.map(([name]) => name)).toEqual(['before:set', 'before:delete', 'before:defineProperty', 'before:setPrototypeOf', 'before:preventExtensions'])
  })

  it('底层反射失败时如实返回 false、afterWrite 不触发、finallyWrite 仍触发', () => {
    const calls: Call[] = []
    const { policy } = makePolicy({ afterWrite: record(calls, 'after:'), finallyWrite: record(calls, 'finally:') }, calls)
    const frozen = Object.freeze({ a: 1 })
    const proxy = new Proxy(frozen, createWriteTraps(policy))
    expect(Reflect.set(proxy, 'a', 2)).toBe(false)
    expect(Reflect.deleteProperty(proxy, 'a')).toBe(false)
    expect(Reflect.defineProperty(proxy, 'b', { value: 1 })).toBe(false)
    expect(Reflect.setPrototypeOf(proxy, null)).toBe(false)
    expect(frozen.a).toBe(1)
    expect(calls.filter(([name]) => name.startsWith('after:'))).toEqual([])
    expect(calls.filter(([name]) => name.startsWith('finally:')).map(([name]) => name)).toEqual([
      'finally:set',
      'finally:delete',
      'finally:defineProperty',
      'finally:setPrototypeOf',
    ])
  })

  it('底层反射抛错时 finallyWrite 仍执行（beginWrite / finallyWrite 成对）', () => {
    const events: string[] = []
    const { policy } = makePolicy({
      beginWrite: () => {
        events.push('begin')
      },
      finallyWrite: () => {
        events.push('finally')
      },
    })
    const throwing = new Proxy({} as Record<string, unknown>, {
      set: () => {
        throw new Error('target boom')
      },
    })
    const proxy = new Proxy(throwing, createWriteTraps(policy))
    expect(() => {
      proxy.a = 1
    }).toThrow('target boom')
    expect(events).toEqual(['begin', 'finally'])
  })

  it('只提供必需成员时全部写操作照常落地（描述符 value 走默认解包）', () => {
    const { policy, calls } = makePolicy()
    const target: Record<string, unknown> = {}
    const proxy = new Proxy(target, createWriteTraps(policy))
    proxy.a = 'wrap:1'
    Object.defineProperty(proxy, 'b', { value: 'wrap:2', writable: true, enumerable: true, configurable: true })
    delete proxy.a
    Object.setPrototypeOf(proxy, null)
    Object.preventExtensions(proxy)
    expect(target.b).toBe('2')
    expect('a' in target).toBe(false)
    expect(Object.getPrototypeOf(target)).toBeNull()
    expect(Object.isExtensible(target)).toBe(false)
    expect(calls.map(([name]) => name)).toEqual(['before:set', 'before:defineProperty', 'before:delete', 'before:setPrototypeOf', 'before:preventExtensions'])
  })

  it('passReceiver：原型 setter 的 this 是代理；不传时是原始目标', () => {
    const seen: unknown[] = []
    const proto = {
      set p(value: number) {
        seen.push(this)
        ;(this as Record<string, unknown>).stored = value
      },
    }
    const rawWith = Object.create(proto) as Record<string, unknown>
    const withReceiver = new Proxy(rawWith, createWriteTraps(makePolicy({ passReceiver: true }).policy))
    withReceiver.p = 1
    const rawWithout = Object.create(proto) as Record<string, unknown>
    const withoutReceiver = new Proxy(rawWithout, createWriteTraps(makePolicy().policy))
    withoutReceiver.p = 2
    expect(seen[0]).toBe(withReceiver)
    expect(seen[1]).toBe(rawWithout)
    expect(rawWith.stored).toBe(1)
    expect(rawWithout.stored).toBe(2)
  })

  it('rewriteDescriptor：自定义归一化优先于默认解包', () => {
    const { policy } = makePolicy({
      rewriteDescriptor: (_obj: object, _key: string | symbol, descriptor: PropertyDescriptor) => ({ ...descriptor, value: 'rewritten' }),
    })
    const target: Record<string, unknown> = {}
    const proxy = new Proxy(target, createWriteTraps(policy))
    Object.defineProperty(proxy, 'a', { value: 'wrap:1', writable: true, enumerable: true, configurable: true })
    expect(target.a).toBe('rewritten')
  })

  it('getOwnPropertyDescriptor：访问器与不存在的键原样返回；数据属性按 wrapDescriptorValue 包装并保留标志位', () => {
    const { policy } = makePolicy()
    const target: Record<string, unknown> = { n: 1, plain: 'x' }
    Object.defineProperty(target, 'acc', { get: () => 1, configurable: true })
    Object.defineProperty(target, 'hidden', { value: 2, enumerable: false, writable: true, configurable: true })
    const proxy = new Proxy(target, createWriteTraps(policy))
    expect(Object.getOwnPropertyDescriptor(proxy, 'n')).toEqual({ value: 101, writable: true, enumerable: true, configurable: true })
    expect(Object.getOwnPropertyDescriptor(proxy, 'plain')).toEqual({ value: 'x', writable: true, enumerable: true, configurable: true })
    expect(Object.getOwnPropertyDescriptor(proxy, 'hidden')).toEqual({ value: 102, enumerable: false, writable: true, configurable: true })
    expect(Object.getOwnPropertyDescriptor(proxy, 'acc')).toEqual({ get: expect.any(Function), set: undefined, enumerable: false, configurable: true })
    expect(Object.getOwnPropertyDescriptor(proxy, 'missing')).toBeUndefined()
  })
})

describe('proxyCore · createProxyRegistry', () => {
  it('register / lookup 按代理身份工作；非对象与未登记对象返回 undefined', () => {
    const registry = createProxyRegistry()
    const target = { n: 1 }
    const proxy = new Proxy(target, {})
    expect(registry.lookup(proxy)).toBeUndefined()
    registry.register(proxy, target)
    expect(registry.lookup(proxy)).toBe(target)
    expect(registry.lookup(target)).toBeUndefined()
    expect(registry.lookup(1)).toBeUndefined()
    expect(registry.lookup(null)).toBeUndefined()
    expect(registry.lookup('x')).toBeUndefined()
  })
})
