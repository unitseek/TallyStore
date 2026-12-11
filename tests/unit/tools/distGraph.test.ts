/**
 * dist 可达性门禁（scripts/lib/dist-graph.mjs）：从发布入口沿字面量 require BFS，找出没人引用的产物模块。
 *
 * lib 是纯 ESM 脚本，jest 侧用 node 子进程直接 import 执行（与 benchLib.test.ts 同一手法）；
 * 夹具全部写在系统临时目录，不读 dist-weapp。
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const repoRoot = path.resolve(__dirname, '../../..')

function makeDist(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'dist-graph-'))
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(root, ...name.split('/'))
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(full, content, 'utf8')
  }
  return root
}

/** 在仓库根起一个 node ESM 子进程调用 findUnreachableModules，返回不可达模块列表；lib 抛错时这里也抛错 */
function findUnreachable(outDir: string, entryFiles: string[]): string[] {
  const script =
    "import { findUnreachableModules } from './scripts/lib/dist-graph.mjs'\n" +
    'try {\n' +
    '  const result = findUnreachableModules(process.argv[1], process.argv.slice(2))\n' +
    '  process.stdout.write(JSON.stringify({ ok: true, result }))\n' +
    '} catch (error) {\n' +
    '  process.stdout.write(JSON.stringify({ ok: false, message: String((error && error.message) || error) }))\n' +
    '}\n'
  const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script, outDir, ...entryFiles], { cwd: repoRoot, encoding: 'utf8' })
  const parsed = JSON.parse(stdout) as { ok: boolean; result?: string[]; message?: string }
  if (!parsed.ok) throw new Error(parsed.message)
  return parsed.result ?? []
}

function withDist<T>(files: Record<string, string>, run: (root: string) => T): T {
  const root = makeDist(files)
  try {
    return run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('dist-graph · 产物可达性', () => {
  it('入口引用到的模块可达；无人引用的模块被报出', () => {
    withDist({ 'index.js': 'require("./a.js")', 'a.js': 'module.exports = 1', 'b.js': 'module.exports = 2' }, (root) => {
      expect(findUnreachable(root, ['index.js'])).toEqual(['b.js'])
    })
  })

  it('互相 require 的环不会死循环，环上的模块都算可达', () => {
    withDist({ 'index.js': 'require("./a.js")', 'a.js': 'require("./c.js")', 'c.js': 'require("./a.js")' }, (root) => {
      expect(findUnreachable(root, ['index.js'])).toEqual([])
    })
  })

  it('嵌套目录：可达的不报，不可达的按 posix 相对路径报出并排序', () => {
    withDist(
      {
        'index.js': 'require("./core/store/x.js")',
        'core/store/x.js': 'require("../utils/y.js")',
        'core/utils/y.js': 'module.exports = 1',
        'core/store/dead.js': 'module.exports = 2',
        'z.js': 'module.exports = 3',
      },
      (root) => {
        expect(findUnreachable(root, ['index.js'])).toEqual(['core/store/dead.js', 'z.js'])
      },
    )
  })

  it('入口文件不存在：抛错', () => {
    withDist({ 'index.js': '' }, (root) => {
      expect(() => findUnreachable(root, ['nope.js'])).toThrow(/入口文件不存在/)
    })
  })

  it('可达文件含非字面量 require(name)：目标不可判定，不误报（返回空）', () => {
    withDist({ 'index.js': 'require("./a.js")', 'a.js': 'require(name)', 'b.js': 'module.exports = 1' }, (root) => {
      expect(findUnreachable(root, ['index.js'])).toEqual([])
    })
  })

  it('裸模块（node:fs）与越出 outDir 的相对路径不是产物依赖，被忽略', () => {
    withDist({ 'index.js': 'require("node:fs");require("./a.js");require("../outside.js")', 'a.js': 'module.exports = 1' }, (root) => {
      expect(findUnreachable(root, ['index.js'])).toEqual([])
    })
  })

  it('多个入口：任一入口可达即不算不可达', () => {
    withDist({ 'index.js': '', 'plugins.js': 'require("./plugins/p.js")', 'plugins/p.js': '', 'dead.js': '' }, (root) => {
      expect(findUnreachable(root, ['index.js', 'plugins.js'])).toEqual(['dead.js'])
    })
  })
})
