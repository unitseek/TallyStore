/** 仓库配置卫生（low backlog 批）：prettier 忽略锚定、gitattributes 二进制规则、CI 门禁参数、jest/pnpm 配置 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(__dirname, '../../..')
const read = (relative: string): string => readFileSync(path.join(root, relative), 'utf8')

// [CI 中的写法, prepublishOnly 中的写法]；分包边界 fixture 一项两边写法不同（CI 直接调脚本，发布链走包装脚本）
const GATES: Array<[string, string]> = [
  ['pnpm run typecheck', 'pnpm run typecheck'],
  ['pnpm run typecheck:tests', 'pnpm run typecheck:tests'],
  ['pnpm run format:check', 'pnpm run format:check'],
  ['pnpm run build', 'pnpm run build'],
  ['check-docs-version.mjs', 'check-docs-version.mjs'],
  ['check-docs-examples.mjs', 'check-docs-examples.mjs'],
  ['pnpm run size:gate', 'pnpm run size:gate'],
  ['pnpm run test:ci', 'pnpm run test:ci'],
  ['pnpm run coverage:manifest', 'pnpm run coverage:manifest'],
  ['pnpm run e2e', 'pnpm run e2e'],
  ['pnpm run smoke:dual-renderer', 'pnpm run smoke:dual-renderer'],
  ['pnpm run check:publish', 'pnpm run check:publish'],
  ['check-package-boundary.mjs scripts/fixtures/boundary-violation', 'pnpm run check:boundary:fixture'],
  ['pnpm run check:privacy', 'pnpm run check:privacy'],
  ['pnpm audit', 'pnpm audit'],
  ['pnpm run check:repro', 'pnpm run check:repro'],
  ['api:report -- --check', 'api:report -- --check'],
  ['pnpm run sbom', 'pnpm run sbom'],
]

describe('仓库配置卫生（low backlog 批）', () => {
  it('.prettierignore：构建产物锚定到仓库根，源码 types 目录显式列出', () => {
    const lines = read('.prettierignore')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'))
    expect(lines).toEqual(
      expect.arrayContaining(['/dist-weapp', '/types', '/coverage', 'src/types', 'examples/**/miniprogram_npm', 'examples/**/project.private.config.json']),
    )
    // 未锚定的旧模式会把任意层级同名目录静默排除在格式门禁之外
    expect(lines).not.toContain('dist-weapp')
    expect(lines).not.toContain('coverage')
  })

  it('.gitattributes：二进制扩展与 Windows 脚本有显式规则', () => {
    const content = read('.gitattributes')
    expect(content).toMatch(/^\*\.png\s+binary$/m)
    expect(content).toMatch(/^\*\.zip\s+binary$/m)
    expect(content).toMatch(/^\*\.bat\s+text eol=crlf$/m)
    expect(content).toMatch(/^\*\.ps1\s+text eol=crlf$/m)
  })

  it('CI 与 Docs Check：push 触发分支为 [main, develop]（develop 是主开发分支，直推也要跑门禁）', () => {
    for (const workflow of ['.github/workflows/ci.yml', '.github/workflows/docs-check.yml']) {
      const lines = read(workflow).split(/\r?\n/)
      const pushIndex = lines.findIndex((line) => line.trim() === 'push:')
      expect(pushIndex).toBeGreaterThanOrEqual(0)
      const branchesLine = lines.slice(pushIndex + 1, pushIndex + 4).find((line) => line.trim().startsWith('branches:')) ?? ''
      const branches = (branchesLine.match(/\[(.*)\]/) ?? [])[1]?.split(',').map((branch) => branch.trim()) ?? []
      expect(branches).toEqual(['main', 'develop'])
    }
  })

  it('CI：仅 PR 取消旧运行；push 按 SHA 分组；SBOM 缺失必须让 job 失败', () => {
    const ci = read('.github/workflows/ci.yml')
    const lines = ci.split(/\r?\n/)
    const cancelLine = lines.find((line) => line.trim().startsWith('cancel-in-progress:')) ?? ''
    expect(cancelLine).toContain('github.event_name')
    expect(cancelLine).toContain('pull_request')
    const groupLine = lines.find((line) => line.trim().startsWith('group:')) ?? ''
    // 仅关 cancel-in-progress 不够：同组 pending 运行也会互相取消，push 必须按 SHA 分组
    expect(groupLine).toContain('github.sha')
    expect(groupLine).toContain('pull_request')
    expect(ci).toContain('if-no-files-found: error')
  })

  it('jest：移除无效 preset、isolatedModules 对齐 tsconfig、去掉重复排除项', () => {
    const jestConfig = read('jest.config.js')
    expect(jestConfig).not.toMatch(/^\s*preset:/m)
    expect(jestConfig).toContain('isolatedModules: true')
    expect(jestConfig).not.toContain("'!src/index.ts'")
  })

  it('pnpm-workspace：显式声明无子包', () => {
    expect(read('pnpm-workspace.yaml')).toMatch(/^packages: \[\]$/m)
  })

  it('CI 与 prepublishOnly 覆盖同一组门禁', () => {
    const ci = read('.github/workflows/ci.yml')
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> }
    const missingInCi = GATES.filter(([inCi]) => !ci.includes(inCi)).map(([inCi]) => inCi)
    const missingInPrepublish = GATES.filter(([, inPrepublish]) => !pkg.scripts.prepublishOnly.includes(inPrepublish)).map(([, inPrepublish]) => inPrepublish)
    expect(missingInCi).toEqual([])
    expect(missingInPrepublish).toEqual([])
  })

  it('.gitignore：本地 Superpowers / SDD 工作区不入库', () => {
    const lines = read('.gitignore')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'))
    expect(lines).toContain('.superpowers/')
  })
  it('示例工程：miniprogram_npm 改由开发者工具「构建 npm」生成（不入库，依赖声明在示例 package.json）', () => {
    const lines = read('examples/miniprogram/.gitignore')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'))
    expect(lines).toContain('miniprogram_npm/')
    expect(lines).toContain('node_modules/')
    const demo = JSON.parse(read('examples/miniprogram/package.json')) as { dependencies: Record<string, string> }
    expect(demo.dependencies['@unitseek/tallystore']).toBeTruthy()
  })

  it('体积门禁：硬预算 128KB，基线保有至少 4KB 余量', () => {
    const budgetKb = Number((read('scripts/size.mjs').match(/const RAW_BUDGET_BYTES = (\d+) \* 1024/) ?? [])[1])
    expect(budgetKb).toBe(128)
    const baseline = JSON.parse(read('scripts/size-baseline.json')) as { distWeappBytes: number }
    expect(128 * 1024 - baseline.distWeappBytes).toBeGreaterThanOrEqual(4 * 1024)
  })
})
