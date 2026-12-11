#!/usr/bin/env node
/**
 * 分包边界门禁的自检：对仓库提交的违规 fixture 跑 check-package-boundary.mjs，
 * 只有它真的检出违规（退出码 1 且输出违规报告）才算通过；未检出、异常退出、崩溃或无法执行都 exit 1（门禁空转）。
 *
 * ci.yml 里是同一判定的手写版本（只看退出码）；这里供 prepublishOnly 等本地链路复用
 * （pnpm run check:boundary:fixture）。比 CI 多一层输出校验：Node 对未捕获异常与脚本缺失同样退出码 1，
 * 只看退出码会把「检查器崩了」当成「检出违规」。
 * 退出码：0 = 违规 fixture 被检出（门禁生效）/ 1 = 未检出或无法判定。
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** 检查器的违规报告首行前缀（checkPackageBoundary.test.ts 已断言该文案） */
const VIOLATION_MARKER = '主包引用分包模块'

const here = path.dirname(fileURLToPath(import.meta.url))
const checker = path.join(here, 'check-package-boundary.mjs')
const fixture = path.join(here, 'fixtures', 'boundary-violation')

if (!existsSync(checker)) {
  console.error('[check-boundary-fixture] 检查器缺失：' + checker)
  process.exit(1)
}
// 检查器对「工程根缺失 / 无 app.json」同样退出码 1：先确认 fixture 在位，避免把用法错误当成检出违规
if (!existsSync(path.join(fixture, 'app.json'))) {
  console.error('[check-boundary-fixture] 违规 fixture 缺失：' + path.join(fixture, 'app.json'))
  process.exit(1)
}

const result = spawnSync(process.execPath, [checker, fixture], { encoding: 'utf8' })
if (result.error) {
  console.error('[check-boundary-fixture] 无法执行检查器：' + result.error.message)
  process.exit(1)
}
const output = (result.stdout ?? '') + (result.stderr ?? '')
if (result.status === 1 && output.includes(VIOLATION_MARKER)) {
  console.log('[check-boundary-fixture] 通过：违规 fixture 被检出（退出码 1），门禁生效')
  process.exit(0)
}
if (result.stdout) process.stdout.write(result.stdout)
if (result.stderr) process.stderr.write(result.stderr)
console.error('[check-boundary-fixture] 失败：违规 fixture 未被检出（检查器退出码 ' + result.status + '），门禁空转或脚本回归')
process.exit(1)
