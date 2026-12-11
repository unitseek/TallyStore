#!/usr/bin/env node
/**
 * 从 docs/ 生成 wiki/ 镜像（仅公开文档），零依赖。
 * 用法：node tools/sync-wiki.mjs --module <module-dir> [--check] [--list] [--allow-empty]
 * 公开范围：README、requirements/PRD|RFC、guides/、reference/、architecture/ 与根级用户文档。
 * wiki/ 是生成物，禁止手改；源始终是 docs/。
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const mi = args.indexOf('--module');
const MODULE = path.resolve(mi >= 0 ? args[mi + 1] : process.cwd());
const CHECK = args.includes('--check');
const LIST = args.includes('--list');
const DOCS = path.join(MODULE, 'docs');
const WIKI = path.join(MODULE, 'wiki');
const ROOT_PUBLIC = new Set(['getting-started.md','quickstart.md','cookbook.md','faq.md','migrations.md','configuration.md','architecture.md','compatibility.md','cli.md','non-spring.md','kotlin.md','id-selection.md','troubleshooting.md','ai-usage.md','spi.md','operations.md']);
function isPublic(rel) {
  if (rel === 'requirements/PRD.md' || rel === 'requirements/RFC.md') return true;
  if (rel.startsWith('guides/') || rel.startsWith('reference/') || rel.startsWith('architecture/')) return true;
  return ROOT_PUBLIC.has(rel);
}
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}
const files = walk(DOCS).sort().filter((p) => isPublic(path.relative(DOCS, p).split(path.sep).join('/')));
// 0 个公开页面时只生成 Home.md：此前 exit 0，发布流水线会把空镜像推上 wiki。必须显式 --allow-empty 才放行。
if (files.length === 0 && !args.includes('--allow-empty')) {
  console.error('sync-wiki: 0 个公开页面（docs/ 下没有匹配白名单的 md），拒绝生成空镜像；确认无误请加 --allow-empty');
  process.exit(1);
}
const used = new Set();
const pageOf = new Map();
function pageName(rel) {
  const base = rel.replace(/\.md$/, '').split(path.sep).join('-').replace(/\s+/g, '-');
  let name = base, i = 2;
  while (used.has(name)) name = base + '-' + i++;
  used.add(name);
  return name;
}
for (const f of files) pageOf.set(f, pageName(path.relative(DOCS, f)));
function rewrite(content, file) {
  return content.replace(/\]\(([^)\s]+)\)/g, (full, target) => {
    if (/^(https?:|mailto:|#)/.test(target)) return full;
    const [pp, anchor] = target.split('#');
    const abs = path.resolve(path.dirname(file), pp);
    const page = pageOf.get(abs);
    if (!page) return full;
    return '](' + page + (anchor ? '#' + anchor : '') + ')';
  });
}
const expected = new Map();
for (const f of files) expected.set(pageOf.get(f) + '.md', rewrite(fs.readFileSync(f, 'utf8'), f));
const groups = [['用户指南', (rel) => rel.startsWith('guides/') || ROOT_PUBLIC.has(rel)], ['参考', (rel) => rel.startsWith('reference/')], ['架构与决策', (rel) => rel.startsWith('architecture/')], ['需求与契约', (rel) => rel.startsWith('requirements/')]];
const home = ['# Wiki 镜像', '', '> 本页与以下页面由 docs/ 生成，仅包含公开文档，请勿手改。', ''];
for (const [title, match] of groups) {
  const rows = files.map((f) => [path.relative(DOCS, f).split(path.sep).join('/'), f]).filter(([rel]) => match(rel));
  if (!rows.length) continue;
  home.push('## ' + title, '');
  for (const [rel, f] of rows) home.push('- [' + rel + '](' + pageOf.get(f) + ')');
  home.push('');
}
expected.set('Home.md', home.join('\n') + '\n');
if (LIST) {
  for (const name of expected.keys()) console.log(name);
  process.exit(0);
}
let changed = 0, stale = 0;
fs.mkdirSync(WIKI, { recursive: true });
for (const [name, content] of expected) {
  const p = path.join(WIKI, name);
  const old = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  if (CHECK) { if (old !== content) { console.log('DIFF ' + name); changed++; } }
  else fs.writeFileSync(p, content, 'utf8');
}
for (const e of fs.readdirSync(WIKI)) {
  if (!e.endsWith('.md')) continue;
  if (!expected.has(e)) { if (CHECK) { console.log('STALE ' + e); stale++; } else fs.unlinkSync(path.join(WIKI, e)); }
}
if (CHECK) {
  console.log('sync-wiki: ' + (changed + stale ? 'FAIL' : 'PASS') + ' | public pages ' + expected.size + ' | diff ' + changed + ' | stale ' + stale);
  process.exit(changed + stale ? 1 : 0);
}
console.log('sync-wiki: generated ' + expected.size + ' public pages into ' + path.relative(process.cwd(), WIKI));
