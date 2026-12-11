/**
 * sync-wiki：0 个公开页面必须失败。
 *
 * 此前空 docs/ 只会生成 Home.md 并 exit 0，发布流水线会把空镜像推上 wiki；现在 exit 1，--allow-empty 可显式放行。
 * 只用 --list（不写 wiki/），模块目录建在系统临时目录。
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const repoRoot = path.resolve(__dirname, '../../..')
const script = path.join(repoRoot, 'scripts/sync-wiki.mjs')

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

function makeModule(docs: Record<string, string>): string {
  const moduleDir = mkdtempSync(path.join(tmpdir(), 'sync-wiki-'))
  mkdirSync(path.join(moduleDir, 'docs'))
  for (const [name, content] of Object.entries(docs)) writeFileSync(path.join(moduleDir, 'docs', name), content, 'utf8')
  return moduleDir
}

function list(docs: Record<string, string>, extraArgs: string[] = []): RunResult {
  const moduleDir = makeModule(docs)
  try {
    return run(['--module', moduleDir, '--list', ...extraArgs])
  } finally {
    rmSync(moduleDir, { recursive: true, force: true })
  }
}

describe('sync-wiki · 空输出失败', () => {
  it('docs/ 为空：退出码 1', () => {
    const result = list({})
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('0')
  })

  it('docs/architecture.md 存在：退出码 0 且列出 architecture.md', () => {
    const result = list({ 'architecture.md': '# Architecture\n' })
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('architecture.md')
  })

  it('--allow-empty + 空 docs/：退出码 0', () => {
    const result = list({}, ['--allow-empty'])
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
  })
})
