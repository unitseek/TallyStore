/**
 * 产物可达性：从发布入口出发沿字面量 require 做 BFS，找出任何入口都到不了的 .js 模块。
 *
 * 用途：build-weapp 写出产物后的门禁——死 barrel、纯类型模块残留、删了源码却忘了删产物的文件
 * 都会被打包进微信「构建 npm」的整目录拷贝，这里让构建直接失败。
 *
 * 判定口径（宁可漏报，不可误报）：
 * - 只认字面量 `require("./x.js")`（单/双引号）；裸模块（node: 内建、外部包）与越出 outDir 的路径不是产物依赖。
 * - 可达文件里出现非字面量 `require(`（如 `require(name)`）：目标不可判定，保守地视为所有模块都可达，返回空列表。
 *   这层扫描不做字符串/注释剥离：注释或字符串里出现 `require(` 只会让门禁暂时放行，不会误报。
 * - 缺失的依赖目标（require 了不存在的文件）忽略；.js 之外的产物文件（如 package.json）不参与。
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const toPosix = (value) => value.split(path.sep).join('/')
const isOutside = (relative) => relative === '..' || relative.startsWith('../')

/** outDir 下全部 .js 文件（相对 outDir、posix 分隔、升序） */
function listJsFiles(outDir) {
  const out = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.js')) out.push(toPosix(path.relative(outDir, full)))
    }
  }
  walk(outDir)
  return out.sort()
}

/**
 * @param {string} outDir 产物根目录
 * @param {string[]} entryFiles 发布入口（相对 outDir；绝对路径按相对 outDir 归一）
 * @returns {string[]} 入口不可达的 .js 模块（相对 outDir、posix 分隔、升序）
 */
export function findUnreachableModules(outDir, entryFiles) {
  const root = path.resolve(outDir)
  const all = listJsFiles(root)
  const known = new Set(all)
  const entries = entryFiles.map((entry) => toPosix(path.relative(root, path.resolve(root, entry))))
  for (const entry of entries) {
    if (!known.has(entry)) throw new Error('[dist-graph] 入口文件不存在：' + entry + '（outDir=' + root + '）')
  }

  const visited = new Set()
  const queue = [...entries]
  while (queue.length > 0) {
    const current = queue.shift()
    if (visited.has(current)) continue
    visited.add(current)
    const source = readFileSync(path.join(root, current), 'utf8')
    const callPattern = /\brequire\s*\(/g
    let call
    while ((call = callPattern.exec(source)) !== null) {
      const literal = /^\s*(['"])([^'"\n]*)\1/.exec(source.slice(call.index + call[0].length))
      if (literal === null) return []
      const spec = literal[2]
      if (!spec.startsWith('./') && !spec.startsWith('../')) continue
      const target = toPosix(path.relative(root, path.resolve(path.dirname(path.join(root, current)), spec)))
      if (isOutside(target)) continue
      const resolved = known.has(target) ? target : known.has(target + '.js') ? target + '.js' : known.has(target + '/index.js') ? target + '/index.js' : null
      if (resolved !== null && !visited.has(resolved)) queue.push(resolved)
    }
  }
  return all.filter((file) => !visited.has(file))
}
