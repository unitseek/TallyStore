#!/usr/bin/env node
/**
 * TallyStore 文档校验（零依赖，Node 18+）
 * 用法：node scripts/docs-lint.mjs [--strict] [--root <path>]
 *
 * 检查项：
 * - UTF-8 无 BOM；换行不混用且统一 LF（.gitattributes: eol=lf）；文件末尾有换行；
 * - 每个 md 恰好一个 H1（跳过代码围栏）；标题层级不跳级；
 * - 管道表列数一致（支持 Markdown 转义的竖线）；
 * - 相对链接可解析（跳过 http(s)/mailto/锚点）；畸形链接（无法解码）与越出 ROOT 的链接记 ERROR
 *   （两条 governance 跨仓链接豁免，见 ALLOWED_OUT_OF_ROOT）；
 * - 0 字节 md、未命名/新建文件；
 * - docs/README.md 是否登记 docs/ 下全部 md（索引自述豁免；缺失记 WARN，待负责人决定）；
 * - 需求文档 docs/requirements/PRD.md：
 *   必须有「文档状态」「文档版本」头部字段，以及「验收标准」节（至少 5 条 - [ ] AC-xx）。
 *
 * 退出码：存在 ERROR 时为 1；--strict 时存在 WARN 也为 1。
 */
import fs from 'node:fs'
import path from 'node:path'

const argv = process.argv.slice(2)
const strict = argv.includes('--strict')
const ri = argv.indexOf('--root')
const ROOT = path.resolve(ri >= 0 ? argv[ri + 1] : process.cwd())
const BT = String.fromCharCode(96)
const IGN = new Set(['.git', 'node_modules', 'target', 'coverage', 'dist-weapp', 'site', '.agents', 'skills', '.release', 'wiki'])
const REQ = 'docs/requirements/PRD.md'
/**
 * 已知跨仓依赖（D11 过渡）：AGENTS.md 指向同级 governance 仓的两条规范链接。
 * 独立 checkout / CI 没有该目录，按「越出仓库根」放行而不是死链；归属待 F-9b 裁决（改外链 URL 或由 governance 提供可访问地址）。
 * 键是链接解析结果相对 ROOT 的路径，因此从任意层级指向同一位置都命中。
 */
const ALLOWED_OUT_OF_ROOT = new Set(['../governance/docs/standards/code-documentation.md', '../governance/docs/standards/documentation.md'])
const E = []
const W = []
const S = { files: 0, tables: 0, links: 0 }
const err = (m) => E.push(m)
const warn = (m) => W.push(m)
const relOf = (p) => path.relative(ROOT, p).split(path.sep).join('/')

function walk(d, out) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) {
      if (!IGN.has(e.name)) walk(p, out)
    } else if (e.name.endsWith('.md')) out.push(p)
  }
}

// 代码围栏 = 行首连续 3 个及以上反引号或波浪线（含带语言标注的开栏）
function isFence(s) {
  if (s.length < 3) return false
  const c = s.charCodeAt(0)
  if (c !== 96 && c !== 126) return false
  return s.charCodeAt(1) === c && s.charCodeAt(2) === c
}

// 按未转义的竖线切分表格行（\| 视为单元格内容的字面量）
function cells(line) {
  const s = line.trim().replace(/\\\|/g, '\u0001')
  return s.replace(/^\|/, '').replace(/\|$/, '').split('|').map((x) => x.replace(/\u0001/g, '|'))
}

function checkFile(p) {
  const rp = relOf(p)
  S.files++
  const b = fs.readFileSync(p)
  if (!b.length) {
    err(rp + ': 0 字节文档')
    return
  }
  if (/未命名|新建文件/.test(path.basename(p))) err(rp + ': 禁用文件名（未命名/新建文件）')
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) err(rp + ': 含 UTF-8 BOM')
  const t = b.toString('utf8')
  const crlf = (t.match(/\r\n/g) || []).length
  if (crlf) err(rp + ': 换行应为 LF（发现 ' + crlf + ' 处 CRLF；.gitattributes 已设 eol=lf）')
  if (b[b.length - 1] !== 0x0a) err(rp + ': 文件末尾缺换行')

  const lines = t.split(/\r?\n/)
  let inFence = false
  let h1 = 0
  let prev = 0
  const rows = []
  for (let i = 0; i < lines.length; i++) {
    if (isFence(lines[i].trim())) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const m = /^(#{1,6})\s+(.+)$/.exec(lines[i])
    if (m) {
      const lvl = m[1].length
      if (lvl === 1) h1++
      if (prev && lvl > prev + 1) err(rp + ':' + (i + 1) + ': 标题跳级 H' + prev + '→H' + lvl)
      prev = lvl
    }
    const s = lines[i].trim()
    if (s.startsWith('|') && s.endsWith('|') && s.length > 2) {
      rows.push({ ln: i + 1, c: cells(s).length })
    } else if (rows.length) {
      flushTable(rp, rows)
    }
  }
  if (rows.length) flushTable(rp, rows)
  if (h1 !== 1) err(rp + ': H1 数量为 ' + h1 + '（应为 1）')

  const re = /\[[^\]]*\]\(([^)]+)\)/g
  let m2
  while ((m2 = re.exec(t))) {
    let g = m2[1].trim()
    if (g.startsWith('<') && g.endsWith('>')) g = g.slice(1, -1)
    if (/^(https?:|mailto:|#)/.test(g)) continue
    const h = g.indexOf('#')
    if (h >= 0) g = g.slice(0, h)
    if (!g) continue
    S.links++
    let decoded
    try {
      decoded = decodeURIComponent(g)
    } catch {
      // 百分号序列不合法（如 100%.md）：此前直接抛 URIError 让整个门禁崩溃
      err(rp + ': 畸形链接（无法解码） ' + m2[1])
      continue
    }
    const target = path.resolve(path.dirname(p), decoded)
    const outside = path.relative(ROOT, target).split(path.sep).join('/')
    if (outside.startsWith('..') || path.isAbsolute(outside)) {
      if (ALLOWED_OUT_OF_ROOT.has(outside)) continue
      err(rp + ': 链接越出仓库根 ' + m2[1])
      continue
    }
    if (fs.existsSync(target)) continue
    err(rp + ': 死链 ' + m2[1])
  }
}

function flushTable(rp, rows) {
  S.tables++
  const head = rows[0].c
  for (const x of rows.slice(1)) if (x.c !== head) err(rp + ':' + x.ln + ': 表格列数 ' + x.c + '≠' + head)
  rows.length = 0
}

function checkIndex() {
  const idx = path.join(ROOT, 'docs', 'README.md')
  if (!fs.existsSync(idx)) {
    err('docs/README.md: 缺失')
    return
  }
  const t = fs.readFileSync(idx, 'utf8')
  const files = []
  const docsDir = path.join(ROOT, 'docs')
  if (!fs.existsSync(docsDir)) return
  walk(docsDir, files)
  for (const f of files) {
    const rel = path.relative(docsDir, f).split(path.sep).join('/')
    if (rel === 'README.md') continue
    if (t.indexOf(rel) < 0) warn('docs/README.md: 未登记 docs/' + rel + '（由负责人决定是否补登记）')
  }
}

function checkRequirement() {
  const p = path.join(ROOT, REQ)
  if (!fs.existsSync(p)) {
    // docs/requirements/PRD.md 已版本化；缺失时跳过。
    warn(REQ + ': 缺失，跳过头部与验收标准校验')
    return
  }
  const t = fs.readFileSync(p, 'utf8')
  const head = t.split(/\r?\n/).slice(0, 20)
  for (const f of ['文档状态', '文档版本']) {
    if (!head.some((l) => l.trimStart().startsWith('**' + f + '**'))) err(REQ + ': 文档头缺「' + f + '」字段')
  }
  if (!/^## .*验收标准/m.test(t)) err(REQ + ': 缺「验收标准」节')
  else {
    const n = (t.match(/^- \[ \] AC-\d+/gm) || []).length
    if (n < 5) err(REQ + ': 验收标准少于 5 条（当前 ' + n + ' 条）')
  }
}

function main() {
  const md = []
  walk(ROOT, md)
  for (const f of md) checkFile(f)
  checkIndex()
  checkRequirement()
  const fail = E.length > 0 || (strict && W.length > 0)
  console.log('docs-lint: ' + (fail ? 'FAIL' : 'PASS') + ' | 文件 ' + S.files + ' | 表格 ' + S.tables + ' | 相对链接 ' + S.links)
  for (const x of W) console.log('WARN  ' + x)
  for (const x of E) console.error('ERROR ' + x)
  console.log('结果：errors=' + E.length + ' warnings=' + W.length)
  process.exit(fail ? 1 : 0)
}

main()
