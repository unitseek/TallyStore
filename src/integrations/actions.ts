/** TallyStore - 映射 action 绑定：宿主保留成员冲突判定、注入与解绑还原 */

import type { Store, State } from '../types/store.js'
import { isProduction } from '../core/store/utils.js'
import { TallyStoreError, ErrorCode } from '../core/errors/TallyStoreError.js'
import { canOwnKey, defineOwnValue } from './host-config.js'

/**
 * Page / App 的宿主保留成员：action 本地名不得遮蔽（否则页面生命周期/框架方法被顶掉且没有提示）。
 * bindActions 对 Page / App 共用（含 App 的 globalData 绑定）。
 *
 * 本清单**只放 Page/App 上真实存在的成员**——组件实例独有的 API / 只读字段
 * （triggerEvent、getRelationNodes、id、dataset、is…）在 Page/App 上是合法可绑定的本地名，
 * 混进本清单会把原本正常的 mapActions 变成 INVALID_MAPPING 并让方法消失。
 * 组件独有部分见 COMPONENT_RESERVED_ACTIONS。
 * 补齐 Page 与自定义组件实例共有的基础库方法（媒体查询/ Skyline 动画等）。
 */
export const HOST_RESERVED_ACTIONS = new Set([
  // 三者通用 + Page 生命周期
  'data',
  'setData',
  'globalData',
  'options',
  'onLoad',
  'onShow',
  'onHide',
  'onUnload',
  'onReady',
  'onPullDownRefresh',
  'onReachBottom',
  'onPageScroll',
  'onShareAppMessage',
  'onShareTimeline',
  'onResize',
  'onTabItemTap',
  'onAddToFavorites',
  'onSaveExitState',
  'onRouteDone',
  // Page 实例的框架成员（也是 Page/Component 共有的实例方法）
  'route',
  'selectComponent',
  'selectAllComponents',
  'createSelectorQuery',
  'createIntersectionObserver',
  'createMediaQueryObserver',
  'animate',
  'clearAnimation',
  'applyAnimatedStyle',
  'clearAnimatedStyle',
  'getTabBar',
  'getOpenerEventChannel',
  'setUpdatePerformanceListener',
  // App 生命周期
  'onLaunch',
  'onError',
  'onPageNotFound',
  'onUnhandledRejection',
  'onThemeChange',
  'onNetworkStatusChange',
  'onMemoryWarning',
])

/**
 * 自定义组件实例独有的框架 API / 只读字段 / 配置命名空间（HOST_RESERVED_ACTIONS + COMPONENT_RESERVED_ACTIONS）：
 * - config.methods 会被框架提升为实例顶层方法，同名 action 会静默顶掉框架 API；
 * - 这些名字不属于 Page/App，不能并入 HOST_RESERVED_ACTIONS，否则会误伤 Page/App 的合法映射；
 * - 由 withComponentStore 的 filterReservedActions 在装饰期与 attached 二次过滤时消费。
 */
export const COMPONENT_RESERVED_ACTIONS = new Set([
  'triggerEvent',
  'getRelationNodes',
  'selectOwnerComponent',
  'hasBehavior',
  'groupSetData',
  'getPageId',
  'dataset',
  'id',
  'is',
  // 组件配置命名空间（非 Page/App 实例成员，仅 Component 路径使用）
  'observers',
  'properties',
  'methods',
  'lifetimes',
  'pageLifetimes',
])

/** 绑定 Actions 到目标实例，返回取消绑定函数数组 */
export function bindActions<S extends State = State>(target: Record<string, unknown>, mappings: Record<string, string>, store: Store<S>): Array<() => void> {
  const unbinds: Array<() => void> = []

  Object.entries(mappings).forEach(([localName, actionName]) => {
    if (HOST_RESERVED_ACTIONS.has(localName)) {
      const message = `[bindActions] 本地名 "${localName}" 是宿主保留成员，已跳过 action "${actionName}" 的绑定；请改用其他本地名`
      store.hooks.emit('onError', new TallyStoreError(ErrorCode.INVALID_MAPPING, message, { localName, actionName }), 'bindActions')
      if (!isProduction()) {
        console.warn(message)
      }
      return
    }
    // 按自有属性写入而非 `target[localName] = ...`：后者遇到 '__proto__'/'constructor'
    // 会沿原型链写入（污染宿主构造器），也无法在解绑时恢复被覆盖的原成员
    const original = Object.getOwnPropertyDescriptor(target, localName)
    if (!canOwnKey(target, localName)) {
      // 「少了一个 action」是静默功能降级：除开发期告警外一律转投 onError，
      // 否则生产环境只剩很远处的 `undefined is not a function`
      store.hooks.emit(
        'onError',
        new TallyStoreError(
          ErrorCode.INVALID_MAPPING,
          `[bindActions] 宿主成员 "${localName}" 不可重定义（非 configurable 且非 writable），已跳过 action "${actionName}" 的绑定`,
          { localName, actionName },
        ),
        'bindActions',
      )
      if (!isProduction()) {
        console.warn(`[bindActions] 宿主成员 "${localName}" 不可重定义（非 configurable 且非 writable），已跳过 action "${actionName}" 的绑定`)
      }
      return
    }
    // 覆盖是设计行为（解绑时恢复原值），按生产门控只做开发期告警
    if (original && !isProduction()) {
      console.warn(`[bindActions] 宿主已有成员 "${localName}"，将被 action "${actionName}" 覆盖，解绑时恢复原值`)
    }

    defineOwnValue(target, localName, (...args: unknown[]) => store.dispatch(actionName, ...args), original)

    // 按原描述符整体回放：只存值会把宿主的访问器成员（get/set）降级成数据属性
    unbinds.push(() => {
      if (original) {
        Object.defineProperty(target, localName, original)
      } else {
        delete target[localName]
      }
    })
  })

  return unbinds
}

/** 清理所有绑定 */
export function cleanupBindings(unbinds: Array<() => void>): void {
  unbinds.forEach((unbind) => {
    try {
      unbind()
    } catch (error) {
      if (!isProduction()) {
        console.warn('[TallyStore] Error during cleanup:', error)
      }
    }
  })
  unbinds.length = 0
}
