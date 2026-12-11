#!/usr/bin/env node
/**
 * 模块文档检查的「未登记模块」守卫。
 *
 * vendored 的 scripts/check-module-docs.mjs 在模块键未命中配置时静默回退 defaults
 * （Apache-2.0 / L0 / requireSpecs、requirePlans、requireRfc 全开），会把 MIT 仓按 Apache 口径校验、
 * 凭空要求不存在的文档。本守卫在它之前运行：模块键不在配置的 modules 里就 exit 2。
 * 不修改 vendored 脚本（与 governance 副本保持一致；归属待 F-8 裁决）。
 *
 * 用法：node scripts/check-module-docs-guard.mjs --module <path|name> [--config <path>]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

function fail(message) {
  console.error('[module-docs-guard] ' + message)
  process.exit(2)
}

function argValue(name) {
  const index = process.argv.indexOf(name)
  if (index === -1) return undefined
  const value = process.argv[index + 1]
  if (value === undefined || value.startsWith('--')) fail('参数 ' + name + ' 缺少取值')
  return value
}

const rawModule = argValue('--module')
if (rawModule === undefined) {
  fail('用法：node scripts/check-module-docs-guard.mjs --module <path|name> [--config <path>]')
}
// 与 check-module-docs.mjs 同口径：模块键取「解析后路径的 basename」（--module . 即 checkout 目录名）
const moduleKey = path.basename(path.resolve(rawModule))
const configPath = path.resolve(argValue('--config') ?? path.join(here, 'module-docs.config.json'))

if (!fs.existsSync(configPath)) {
  fail('配置文件不存在：' + configPath)
}
let config
try {
  config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
} catch (error) {
  fail('配置文件不是合法 JSON：' + configPath + '（' + error.message + '）')
}
const modules = config.modules || {}
if (!Object.prototype.hasOwnProperty.call(modules, moduleKey)) {
  fail('模块 "' + moduleKey + '" 未在 ' + configPath + ' 登记（已登记：' + Object.keys(modules).join(', ') + '）')
}
console.log('[module-docs-guard] 模块 "' + moduleKey + '" 已登记，继续执行 check-module-docs.mjs')
