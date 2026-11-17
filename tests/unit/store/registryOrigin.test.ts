/**  captureOrigin 的「无调用栈」环境兜底与产物路径排除：受限宿主取不到 stack 时仍能定位冲突 */

import { createStore, TallyStoreError } from '../../../src/index.js'

afterEach(() => {
  jest.restoreAllMocks()
})

/** 用合成栈替换 Error：captureOrigin 只读 stack，据此可在 Node 下复现产物路径的栈形态 */
function withSyntheticStack(stack: string, run: () => void): void {
  const OriginalError = globalThis.Error
  class SyntheticStackError extends OriginalError {
    constructor(message?: string) {
      super(message)
      Object.defineProperty(this, 'stack', { value: stack, writable: true, configurable: true })
    }
  }
  try {
    ;(globalThis as { Error: ErrorConstructor }).Error = SyntheticStackError as unknown as ErrorConstructor
    run()
  } finally {
    ;(globalThis as { Error: ErrorConstructor }).Error = OriginalError
  }
}

/** 在合成栈下制造重名冲突，返回冲突错误（开发期抛错路径） */
function duplicateNameConflict(name: string, stack: string): TallyStoreError {
  let caught: unknown
  let first: { destroy(): void } | undefined
  withSyntheticStack(stack, () => {
    first = createStore({ name, state: () => ({ a: 1 }) })
    try {
      createStore({ name, state: () => ({ b: 2 }) })
    } catch (error) {
      caught = error
    }
  })
  first?.destroy()
  expect(caught).toBeInstanceOf(TallyStoreError)
  return caught as TallyStoreError
}

describe(' 创建现场捕获兜底', () => {
  it('Error.stack 缺失时来源记为 (unknown origin)，重名冲突信息仍可用', () => {
    const OriginalError = globalThis.Error
    class NoStackError extends OriginalError {
      constructor(message?: string) {
        super(message)
        Object.defineProperty(this, 'stack', { value: undefined, writable: true, configurable: true })
      }
    }
    let caught: unknown
    let first: { destroy(): void } | undefined
    try {
      ;(globalThis as { Error: ErrorConstructor }).Error = NoStackError as unknown as ErrorConstructor
      first = createStore({ name: 'origin-fallback', state: () => ({ a: 1 }) })
      try {
        createStore({ name: 'origin-fallback', state: () => ({ b: 2 }) })
      } catch (error) {
        caught = error
      }
    } finally {
      ;(globalThis as { Error: ErrorConstructor }).Error = OriginalError
    }
    first?.destroy()
    expect(caught).toBeInstanceOf(TallyStoreError)
    const conflict = caught as TallyStoreError
    expect(conflict.code).toBe('INVALID_CONFIG')
    expect(conflict.message).toContain('(unknown origin)')
    expect(conflict.message.match(/创建于/g)).toHaveLength(2)
  })
})

describe('创建现场捕获 · 产物路径排除', () => {
  // 路径取自实测：微信「构建 npm」按 package.json.miniprogram=dist-weapp 拷贝，
  // 消费者侧真实路径为 miniprogram_npm/@unitseek/tallystore/core/store/registry.js
  it('微信构建 npm 产物栈：来源指向业务调用帧，而不是库自身帧', () => {
    const stack = [
      'Error: origin',
      '    at v (miniprogram_npm/@unitseek/tallystore/core/store/registry.js:1:400)',
      '    at j (miniprogram_npm/@unitseek/tallystore/core/store/registry.js:1:900)',
      '    at new Store (miniprogram_npm/@unitseek/tallystore/core/store/Store.js:1:2000)',
      '    at Object.createStore (miniprogram_npm/@unitseek/tallystore/core/store/factory.js:1:100)',
      '    at Page.onLoad (pages/index/index.js:12:5)',
      '    at r (app-service.js:1:1)',
    ].join('\n')
    const conflict = duplicateNameConflict('origin-dist-npm', stack)
    expect(conflict.message).toContain('pages/index/index.js:12:5')
    expect(conflict.message).not.toContain('@unitseek/tallystore')
    expect(conflict.message).not.toContain('(unknown origin)')
  })

  it('npm 安装 + dist-weapp 产物栈（Windows 分隔符）：来源指向业务调用帧', () => {
    const stack = [
      'Error: origin',
      String.raw`    at v (D:\app\node_modules\@unitseek\tallystore\dist-weapp\core\store\registry.js:1:400)`,
      String.raw`    at new Store (D:\app\node_modules\@unitseek\tallystore\dist-weapp\core\store\Store.js:1:2000)`,
      String.raw`    at Object.<anonymous> (D:\app\pages\index\index.js:12:5)`,
    ].join('\n')
    const conflict = duplicateNameConflict('origin-dist-win', stack)
    expect(conflict.message).toContain(String.raw`D:\app\pages\index\index.js:12:5`)
    expect(conflict.message).not.toContain('dist-weapp')
    expect(conflict.message).not.toContain('(unknown origin)')
  })

  it('仓库构建产物直连栈：dist-weapp/core/ 帧同样被排除', () => {
    const stack = [
      'Error: origin',
      '    at v (/repo/dist-weapp/core/store/registry.js:1:400)',
      '    at new Store (/repo/dist-weapp/core/store/Store.js:1:2000)',
      '    at Object.<anonymous> (/repo/pages/index/index.js:12:5)',
    ].join('\n')
    const conflict = duplicateNameConflict('origin-dist-bare', stack)
    expect(conflict.message).toContain('/repo/pages/index/index.js:12:5')
    expect(conflict.message).not.toContain('dist-weapp')
  })

  it('整条栈都是库帧时回落 (unknown origin)，不冒充业务来源', () => {
    const stack = [
      'Error: origin',
      '    at v (miniprogram_npm/@unitseek/tallystore/core/store/registry.js:1:400)',
      '    at new Store (miniprogram_npm/@unitseek/tallystore/core/store/Store.js:1:2000)',
    ].join('\n')
    const conflict = duplicateNameConflict('origin-dist-all-lib', stack)
    expect(conflict.message).toContain('(unknown origin)')
    expect(conflict.message).not.toContain('@unitseek/tallystore')
  })

  it('业务路径里含 src 目录时不被误排除（排除规则只认本库特征）', () => {
    const stack = [
      'Error: origin',
      '    at v (miniprogram_npm/@unitseek/tallystore/core/store/registry.js:1:400)',
      '    at Object.<anonymous> (/Users/dev/src/myapp/pages/index/index.js:12:5)',
    ].join('\n')
    const conflict = duplicateNameConflict('origin-user-src', stack)
    expect(conflict.message).toContain('/Users/dev/src/myapp/pages/index/index.js:12:5')
  })
})
