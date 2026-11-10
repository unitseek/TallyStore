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

/** TallyStore - 内置插件（可选能力，按需引入） */

export { loggerPlugin } from './plugins/logger.js'
export { metricsPlugin } from './plugins/metrics.js'
export type { MetricsPluginOptions, MetricsSink, MetricsEvent, MetricsCollector } from './plugins/metrics.js'
export { persistencePlugin } from './plugins/persistence.js'
export { WxStorageBackend } from './plugins/WxStorageBackend.js'

export type { PersistenceOptions, StorageBackend, LoggerPluginOptions, LogSink } from './types/plugins.js'
