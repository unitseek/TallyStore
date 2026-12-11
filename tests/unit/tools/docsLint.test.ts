/**
 * docs-lint 链接检查：死链、畸形链接（无法解码）、越出仓库根的链接与两条 governance 跨仓链接豁免。
 *
 * 每个用例建一个临时 ROOT（README.md + docs/README.md），不读也不写仓库的真实文档。
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const repoRoot = path.resolve(__dirname, '../../..')
const script = path.join(repoRoot, 'scripts/docs-lint.mjs')

interface RunResult {
  status: number
  stdout: string
  stderr: string
}

function run(root: string): RunResult {
  try {
    const stdout = execFileSync(process.execPath, [script, '--root', root], { cwd: repoRoot, encoding: 'utf8' })
    return { status: 0, stdout, stderr: '' }
  } catch (error) {
    const failed = error as { status?: number; stdout?: string; stderr?: string }
    return { status: failed.status ?? -1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' }
  }
}

/** 临时仓库根：根 README 放待测链接，docs/README.md 作为索引（缺了会记 ERROR） */
function makeRoot(readmeBody: string): string {
  const root = mkdtempSync(path.join(tmpdir(), 'docs-lint-'))
  writeFileSync(path.join(root, 'README.md'), '# Demo\n\n' + readmeBody + '\n', 'utf8')
  mkdirSync(path.join(root, 'docs'))
  writeFileSync(path.join(root, 'docs', 'README.md'), '# Docs\n\n索引。\n', 'utf8')
  return root
}

function lint(readmeBody: string): RunResult {
  const root = makeRoot(readmeBody)
  try {
    return run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('docs-lint · 链接检查', () => {
  it('正常文档：退出码 0', () => {
    const result = lint('见 [文档索引](docs/README.md)。')
    expect(result.stderr).toBe('')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('docs-lint: PASS')
  })

  it('仓库内死链：退出码 1 并报「死链」', () => {
    const result = lint('见 [缺失](missing.md)。')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('死链')
    expect(result.stderr).toContain('missing.md')
  })

  it('畸形链接（百分号不合法，无法解码）：退出码 1 并报「畸形链接」，不抛 URIError', () => {
    const result = lint('见 [畸形](100%.md)。')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('畸形链接')
    expect(result.stderr).not.toContain('URIError')
  })

  it.each(['../governance/docs/standards/documentation.md', '../governance/docs/standards/code-documentation.md'])(
    'governance 跨仓链接 %s（文件不存在）：豁免，退出码 0',
    (link) => {
      const result = lint('规范见 [governance](' + link + ')。')
      expect(result.stderr).toBe('')
      expect(result.status).toBe(0)
    },
  )

  it('其他越出仓库根的链接：退出码 1 并报「越出仓库根」', () => {
    const result = lint('见 [外部](../other/file.md)。')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('越出仓库根')
    expect(result.stderr).not.toContain('死链')
  })
})
