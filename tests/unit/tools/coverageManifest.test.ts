/**
 * coverage-manifest 门禁脚本：行级校验的 fail-closed 行为与例外清单校验。
 *
 * 夹具全部写在系统临时目录（--coverage-dir / --exceptions / --output），不读也不写仓库的 coverage/，
 * 更不会重建 dist-weapp（S5-01 的教训：并行 worker 读 dist 偶发红）。
 */
import { mkdtempSync, rmSync, utimesSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const repoRoot = path.resolve(__dirname, '../../..')
const script = path.join(repoRoot, 'scripts/coverage-manifest.mjs')
const MODULE_FILE = 'src/core/store/Store.ts'

interface RunResult {
  status: number
  stdout: string
  stderr: string
}

function run(args: string[]): RunResult {
  try {
    const stdout = execFileSync(process.execPath, [script, ...args], { cwd: repoRoot, encoding: 'utf8' })
    return { status: 0, stdout, stderr: '' }
  } catch (error) {
    const failed = error as { status?: number; stdout?: string; stderr?: string }
    return { status: failed.status ?? -1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' }
  }
}

/** 最小 istanbul 夹具：Store.ts 第 11 行有一条未覆盖语句（statements 与 lines 各 1/2） */
function makeFixture(options: { exceptions?: unknown[]; coreModules?: unknown } = {}): {
  dir: string
  summaryPath: string
  finalPath: string
  exceptionsPath: string
  outputPath: string
} {
  const dir = mkdtempSync(path.join(tmpdir(), 'coverage-manifest-'))
  const absolute = path.join(repoRoot, MODULE_FILE).replace(/\\/g, '/')
  const metric = (total: number, covered: number) => ({ total, covered, skipped: 0, pct: total === 0 ? 100 : (covered / total) * 100 })
  const summary = {
    total: { lines: metric(2, 1), statements: metric(2, 1), functions: metric(1, 1), branches: metric(0, 0) },
    [absolute]: { lines: metric(2, 1), statements: metric(2, 1), functions: metric(1, 1), branches: metric(0, 0) },
  }
  const final = {
    [absolute]: {
      path: absolute,
      statementMap: {
        '0': { start: { line: 10, column: 0 }, end: { line: 10, column: 10 } },
        '1': { start: { line: 11, column: 0 }, end: { line: 11, column: 10 } },
      },
      s: { '0': 1, '1': 0 },
      fnMap: {
        '0': {
          name: 'f',
          decl: { start: { line: 9, column: 0 }, end: { line: 9, column: 5 } },
          loc: { start: { line: 9, column: 0 }, end: { line: 12, column: 1 } },
        },
      },
      f: { '0': 1 },
      branchMap: {},
      b: {},
    },
  }
  const summaryPath = path.join(dir, 'coverage-summary.json')
  const finalPath = path.join(dir, 'coverage-final.json')
  const exceptionsPath = path.join(dir, 'exceptions.json')
  const outputPath = path.join(dir, 'out', 'core-manifest.json')
  writeFileSync(summaryPath, JSON.stringify(summary))
  // final 必须不早于 summary（行级校验的新鲜度要求）
  writeFileSync(finalPath, JSON.stringify(final))
  const exceptionsFile: Record<string, unknown> = { exceptions: options.exceptions ?? [] }
  if (options.coreModules !== undefined) exceptionsFile.coreModules = options.coreModules
  else exceptionsFile.coreModules = [MODULE_FILE]
  writeFileSync(exceptionsPath, JSON.stringify(exceptionsFile))
  return { dir, summaryPath, finalPath, exceptionsPath, outputPath }
}

const argsOf = (fixture: { dir: string; exceptionsPath: string; outputPath: string }): string[] => [
  '--coverage-dir',
  fixture.dir,
  '--exceptions',
  fixture.exceptionsPath,
  '--output',
  fixture.outputPath,
]

describe('coverage-manifest · 行级校验与例外清单', () => {
  it('核心模块有未登记的未覆盖行：退出码 1 并指出文件与行', () => {
    const fixture = makeFixture()
    try {
      const result = run(argsOf(fixture))
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('Store.ts:11')
      expect(result.stderr).toContain('(statements)')
    } finally {
      rmSync(fixture.dir, { recursive: true, force: true })
    }
  })

  it('未覆盖行已登记例外：退出码 0，manifest.ok 为 true 且缺口已行级校验', () => {
    const fixture = makeFixture({
      exceptions: [{ file: MODULE_FILE, line: 11, metric: 'statements', kind: 'coverage-gap', reason: '夹具：待补用例', owner: 'test' }],
    })
    try {
      const result = run(argsOf(fixture))
      expect(result.stderr).toBe('')
      expect(result.status).toBe(0)
      const manifest = JSON.parse(readFileSync(fixture.outputPath, 'utf8')) as {
        ok: boolean
        totals: { modules: number; exception: number }
        policy: { lineLevelVerified: boolean }
      }
      expect(manifest.ok).toBe(true)
      expect(manifest.totals.modules).toBe(1)
      expect(manifest.totals.exception).toBe(1)
      expect(manifest.policy.lineLevelVerified).toBe(true)
    } finally {
      rmSync(fixture.dir, { recursive: true, force: true })
    }
  })

  it('coverage-final.json 早于 summary：退出码 1 且不做行级降级', () => {
    const fixture = makeFixture({
      exceptions: [{ file: MODULE_FILE, line: 11, metric: 'statements', kind: 'coverage-gap', reason: '夹具：待补用例', owner: 'test' }],
    })
    try {
      const stale = new Date(Date.now() - 5 * 60 * 1000)
      utimesSync(fixture.finalPath, stale, stale)
      const result = run(argsOf(fixture))
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('无法行级校验')
      expect(existsSync(fixture.outputPath)).toBe(false)
    } finally {
      rmSync(fixture.dir, { recursive: true, force: true })
    }
  })

  it('例外 reason 为空：退出码 1', () => {
    const fixture = makeFixture({ exceptions: [{ file: MODULE_FILE, line: 11, metric: 'statements', kind: 'coverage-gap', reason: '', owner: 'test' }] })
    try {
      const result = run(argsOf(fixture))
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('reason 不能为空')
    } finally {
      rmSync(fixture.dir, { recursive: true, force: true })
    }
  })

  it('coreModules 缺失：退出码 1', () => {
    const fixture = makeFixture({ coreModules: undefined })
    try {
      // makeFixture 在 coreModules 未提供时默认写入；这里显式删除该键
      const parsed = JSON.parse(readFileSync(fixture.exceptionsPath, 'utf8')) as Record<string, unknown>
      delete parsed.coreModules
      writeFileSync(fixture.exceptionsPath, JSON.stringify(parsed))
      const result = run(argsOf(fixture))
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('coreModules')
    } finally {
      rmSync(fixture.dir, { recursive: true, force: true })
    }
  })

  it('coreModules 指向不存在的文件或非 src/ 路径：退出码 1', () => {
    for (const coreModules of [['src/core/store/Nope.ts'], ['core/store/Store.ts'], [42]]) {
      const fixture = makeFixture({ coreModules })
      try {
        const result = run(argsOf(fixture))
        expect(result.status).toBe(1)
        expect(result.stderr).toContain('coreModules')
      } finally {
        rmSync(fixture.dir, { recursive: true, force: true })
      }
    }
  })

  it('参数缺少取值：退出码 1', () => {
    const result = run(['--coverage-dir'])
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('--coverage-dir')
  })
})
