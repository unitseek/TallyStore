#!/usr/bin/env node
/**
 * 从 docs/ 生成 wiki/ 镜像（GitHub Wiki 用），零依赖。
 * 用法：node tools/sync-wiki.mjs --module <module-dir> [--check]
 * wiki/ 是生成物，禁止手改；源始终是 docs/。
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const mi = args.indexOf('--module');
const MODULE = path.resolve(mi >= 0 ? args[mi + 1] : process.cwd());
const CHECK = args.includes('--check');
const DOCS = path.join(MODULE, 'docs');
const WIKI = path.join(MODULE, 'wiki');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}
const files = walk(DOCS).sort();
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
const home = ['# Wiki 镜像', '', '> 本页与以下页面由 docs/ 生成，请勿手改；源文件在仓库 docs/ 目录。', '', '## 页面', ''];
for (const f of files) {
  const rel = path.relative(DOCS, f).split(path.sep).join('/');
  home.push('- [' + rel + '](' + pageOf.get(f) + ')');
}
expected.set('Home.md', home.join('\n') + '\n');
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
  console.log('sync-wiki: ' + (changed + stale ? 'FAIL' : 'PASS') + ' | pages ' + expected.size + ' | diff ' + changed + ' | stale ' + stale);
  process.exit(changed + stale ? 1 : 0);
}
console.log('sync-wiki: generated ' + expected.size + ' pages into ' + path.relative(process.cwd(), WIKI));
