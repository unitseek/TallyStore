/**
 * check-module-docs-guard：vendored 的 check-module-docs.mjs 在模块键未命中配置时静默回退 defaults
 * （Apache-2.0 / L0 / require* 全开），会让 MIT 仓被按 Apache 口径校验。守卫必须 fail-fast（exit 2）。
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const repoRoot = path.resolve(__dirname, '../../..')
const script = path.join(repoRoot, 'scripts/check-module-docs-guard.mjs')

function run(args: string[]): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(process.execPath, [script, ...args], { cwd: repoRoot, encoding: 'utf8' })
    return { status: 0, stdout, stderr: '' }
  } catch (error) {
    const failed = error as { status?: number; stdout?: string; stderr?: string }
    return { status: failed.status ?? -1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' }
  }
}

describe('check-module-docs-guard · 未登记模块 fail-fast', () => {
  it('已登记的模块键：退出码 0', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'module-docs-guard-'))
    try {
      const config = path.join(root, 'module-docs.config.json')
      writeFileSync(config, JSON.stringify({ modules: { TallyStore: { level: 'L1' } } }))
      const result = run(['--module', path.join(root, 'TallyStore'), '--config', config])
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('TallyStore')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('未登记的模块键：退出码 2 并指出「未在」', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'module-docs-guard-'))
    try {
      const config = path.join(root, 'module-docs.config.json')
      writeFileSync(config, JSON.stringify({ modules: { TallyStore: { level: 'L1' } } }))
      const result = run(['--module', path.join(root, 'Other'), '--config', config])
      expect(result.status).toBe(2)
      expect(result.stderr).toContain('未在')
      expect(result.stderr).toContain('Other')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('配置文件不存在：退出码 2', () => {
    const result = run(['--module', '.', '--config', path.join(tmpdir(), 'module-docs-guard-missing', 'config.json')])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('配置')
  })

  it('缺少 --module：退出码 2', () => {
    const result = run([])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('--module')
  })

  it('仓库真实配置：当前模块已登记（退出码 0）', () => {
    const result = run(['--module', '.', '--config', path.join(repoRoot, 'scripts/module-docs.config.json')])
    expect(result.status).toBe(0)
  })

  it('module-docs.yml 中守卫步骤先于 vendored 检查器', () => {
    const workflow = readFileSync(path.join(repoRoot, '.github/workflows/module-docs.yml'), 'utf8')
    const guardIndex = workflow.indexOf('check-module-docs-guard.mjs')
    const checkerIndex = workflow.indexOf('node scripts/check-module-docs.mjs')
    expect(guardIndex).toBeGreaterThanOrEqual(0)
    expect(checkerIndex).toBeGreaterThan(guardIndex)
  })
})
