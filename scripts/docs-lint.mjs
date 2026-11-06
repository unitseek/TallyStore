#!/usr/bin/env node
/**
 * TallyStore 文档校验（零依赖，Node 18+）
 * 用法：node scripts/docs-lint.mjs [--strict] [--root <path>]
 *
 * 检查项：
 * - UTF-8 无 BOM；换行不混用且统一 LF（.gitattributes: eol=lf）；文件末尾有换行；
 * - 每个 md 恰好一个 H1（跳过代码围栏）；标题层级不跳级；
 * - 管道表列数一致（支持 Markdown 转义的竖线）；
 * - 相对链接可解析（跳过 http(s)/mailto/锚点；skills/ 现状为既有基线，记 WARN）；
 * - 0 字节 md、未命名/新建文件；
 * - docs/README.md 是否登记 docs/ 下全部 md（索引自述豁免；缺失记 WARN，待负责人决定）；
 * - 需求文档 wiki/原生微信小程序自研状态管理库需求文档.md：
 *   必须有「文档状态」「文档版本」头部字段，以及「验收标准」节（至少 5 条 - [ ] AC-xx）。
 *
 * 退出码：存在 ERROR 时为 1；--strict 时存在 WARN 也为 1。
 * 说明：本仓库 skills/tallystore 处于既有删除基线（未提交），指向 skills/ 的链接不阻断本门禁，
 * 由负责人随 skills 迁移一并更新。
 */
import fs from 'node:fs'
import path from 'node:path'

const argv = process.argv.slice(2)
const strict = argv.includes('--strict')
const ri = argv.indexOf('--root')
const ROOT = path.resolve(ri >= 0 ? argv[ri + 1] : process.cwd())
const BT = String.fromCharCode(96)
const IGN = new Set(['.git', 'node_modules', 'target', 'coverage', 'dist-weapp', 'site', '.agents', 'skills', '.release'])
const REQ = 'wiki/原生微信小程序自研状态管理库需求文档.md'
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
    const target = path.resolve(path.dirname(p), decodeURIComponent(g))
    if (fs.existsSync(target)) continue
    if (/(^|\/)skills\//.test(g) || /^skills\//.test(g)) {
      warn(rp + ': 既有基线死链（skills/ 已删除，待随 skills 迁移更新）：' + m2[1])
    } else {
      err(rp + ': 死链 ' + m2[1])
    }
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
    // /wiki/ 被 .gitignore 忽略（本地工作文档，不随仓库分发），CI 检出中不存在；存在时才校验。
    warn(REQ + ': 不在版本库（.gitignore 忽略 /wiki/），跳过头部与验收标准校验（本地存在时生效）')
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
  for (const x of E) console.log('ERROR ' + x)
  console.log('结果：errors=' + E.length + ' warnings=' + W.length)
  process.exit(fail ? 1 : 0)
}

main()
