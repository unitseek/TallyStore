/*
 * Copyright 2026 UnitSeek.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/** Store 模块导出（库内 barrel，不是包出口） */

export { Store } from './Store.js'
export { createStore } from './factory.js'

export { StateProxyManager } from './StateProxy.js'
export { StoreNotifier } from './StoreNotifier.js'
export { ActionManager, GetterManager } from './ActionManager.js'
export { BatchManager } from './BatchManager.js'

export type { StoreNotifierOptions, SubscriberEvictionInfo } from './StoreNotifier.js'
export type { ActionManagerOptions } from './ActionManager.js'
