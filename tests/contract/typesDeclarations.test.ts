/**
 * 契约测试：发布声明（types/ 下的 .d.ts）的消费者视角类型检查。
 *
 * 把 scripts/fixtures/types-consumer/consumer.ts 拷进临时包布局
 * （<tmp>/node_modules/@unitseek/tallystore = package.json 关键字段 + types/），
 * 分别以 Node16（exports）与 Node10（types + typesVersions）解析跑 tsc --noEmit。
 * types/ 不存在（未构建）时整组跳过，与 distWeapp.test.ts 同口径。
 *
 * 临时目录在仓库之外：解析只经临时 node_modules，不会命中仓库自身的模块图。
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const repoRoot = path.resolve(__dirname, '../..')
const typesDir = path.join(repoRoot, 'types')
const fixtureDir = path.join(repoRoot, 'scripts/fixtures/types-consumer')
const tsc = path.join(repoRoot, 'node_modules/typescript/bin/tsc')

function runTsc(configName: string): { status: number; output: string } {
  const root = mkdtempSync(path.join(tmpdir(), 'tallystore-types-'))
  try {
    const pkgDir = path.join(root, 'node_modules/@unitseek/tallystore')
    cpSync(typesDir, path.join(pkgDir, 'types'), { recursive: true })
    // 只保留解析相关的字段：消费者拿到的就是「名字 + 类型入口 + 子路径映射」
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as Record<string, unknown>
    writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({ name: pkg.name, version: pkg.version, types: pkg.types, typesVersions: pkg.typesVersions, exports: pkg.exports }, null, 2),
    )
    cpSync(path.join(fixtureDir, 'consumer.ts'), path.join(root, 'consumer.ts'))
    cpSync(path.join(fixtureDir, configName), path.join(root, configName))
    try {
      const output = execFileSync(process.execPath, [tsc, '--noEmit', '-p', path.join(root, configName)], { cwd: root, encoding: 'utf8' })
      return { status: 0, output }
    } catch (error) {
      const failed = error as { status?: number; stdout?: string; stderr?: string }
      return { status: failed.status ?? -1, output: (failed.stdout ?? '') + (failed.stderr ?? '') }
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const describeIfBuilt = existsSync(path.join(typesDir, 'index.d.ts')) ? describe : describe.skip

describeIfBuilt('发布声明（types/）消费者视角类型检查', () => {
  it.each(['tsconfig.node16.json', 'tsconfig.node10.json'])('%s：consumer.ts 在临时包布局下 tsc --noEmit 通过', (configName) => {
    const result = runTsc(configName)
    expect(result.output).toBe('')
    expect(result.status).toBe(0)
  })
})
