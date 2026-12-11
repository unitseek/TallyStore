/**
 * dual-renderer-smoke 门禁脚本：两组渲染器都必须有检查项，空结果不能判通过。
 *
 * 用 --stdout-file 喂入 host-smoke 的输出文本（不 spawn、不读 dist-weapp），--output 写到系统临时目录；
 * 不触碰仓库的 coverage/ 与 dist-weapp/（S5-01 的教训：并行 worker 读 dist 偶发红）。
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const repoRoot = path.resolve(__dirname, '../../..')
const script = path.join(repoRoot, 'scripts/dual-renderer-smoke.mjs')

interface Payload {
  ok: boolean
  simulated: {
    ok: boolean
    webview: { total: number; failed: number }
    skyline: { total: number; failed: number }
  }
}

function run(stdout: string): { status: number; payload: Payload; stderr: string } {
  const root = mkdtempSync(path.join(tmpdir(), 'dual-renderer-'))
  try {
    const stdoutFile = path.join(root, 'host-smoke.txt')
    const outputFile = path.join(root, 'out', 'dual-renderer-smoke.json')
    writeFileSync(stdoutFile, stdout)
    let status = 0
    let stderr = ''
    try {
      execFileSync(process.execPath, [script, '--stdout-file', stdoutFile, '--output', outputFile], { cwd: repoRoot, encoding: 'utf8' })
    } catch (error) {
      const failed = error as { status?: number; stderr?: string }
      status = failed.status ?? -1
      stderr = failed.stderr ?? ''
    }
    return { status, payload: JSON.parse(readFileSync(outputFile, 'utf8')) as Payload, stderr }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('dual-renderer-smoke · 渲染器分组下限', () => {
  it('没有任何检查项：退出码 1（此前 0 条也判通过）', () => {
    const result = run('')
    expect(result.status).toBe(1)
    expect(result.payload.simulated.ok).toBe(false)
    expect(result.payload.ok).toBe(false)
    expect(result.payload.simulated.webview.total).toBe(0)
    expect(result.payload.simulated.skyline.total).toBe(0)
  })

  it('只有 WebView 组：退出码 1', () => {
    const result = run('PASS WebView：onLoad 被调用\nPASS WebView：初始映射写入 data\n')
    expect(result.status).toBe(1)
    expect(result.payload.simulated.ok).toBe(false)
    expect(result.payload.simulated.webview.total).toBe(2)
    expect(result.payload.simulated.skyline.total).toBe(0)
    expect(result.stderr).toContain('Skyline')
  })

  it('两组都有且全部 PASS：退出码 0', () => {
    const result = run('PASS Page：onLoad 被调用\nPASS Skyline：初始映射同步交付 — setData calls=1\n')
    expect(result.status).toBe(0)
    expect(result.payload.simulated.ok).toBe(true)
    expect(result.payload.ok).toBe(true)
    expect(result.payload.simulated.webview.total).toBe(1)
    expect(result.payload.simulated.skyline.total).toBe(1)
  })

  it('含 FAIL 行：退出码 1', () => {
    const result = run('PASS Page：onLoad 被调用\nFAIL Skyline：合并后的 payload 是最终值 — setData calls=2\n')
    expect(result.status).toBe(1)
    expect(result.payload.simulated.ok).toBe(false)
    expect(result.payload.simulated.skyline.failed).toBe(1)
  })
})
