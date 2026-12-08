#!/usr/bin/env node
/** 模块文档基线检查（零依赖）。用法：node tools/check-module-docs.mjs --module Berth | --all [--strict] [--report file] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACE = path.basename(TOOL_ROOT) === 'governance' ? path.dirname(TOOL_ROOT) : TOOL_ROOT;
const ROOT = WORKSPACE;
const args = process.argv.slice(2);
const getArg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const configArg = getArg('--config');
const CONFIG_PATH = configArg ? path.resolve(configArg) : path.join(TOOL_ROOT, 'tools', 'module-docs.config.json');
const release = args.includes('--release');
const strict = args.includes('--strict') || release;
const all = args.includes('--all');
const reportPath = getArg('--report');
const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
const modules = config.modules || {};
const defaults = config.defaults || {};
const ADOPTION = new Set(['S1', 'S2', 'S3', 'E']);

function requiredFiles(cfg) {
  const level = cfg.level || defaults.level || 'L0';
  const type = cfg.type || defaults.type || 'docs';
  const exempt = new Set(cfg.exempt || []);
  const list = ['README.md', 'AGENTS.md', 'docs/README.md', 'LICENSE'];
  if (cfg.requireSpecs !== false && !exempt.has('docs/specs/_TEMPLATE.md')) list.push('docs/specs/_TEMPLATE.md');
  if (cfg.requirePlans !== false && !exempt.has('docs/superpowers/plans')) list.push('docs/superpowers/plans');
  if (type !== 'contract') {
    if (cfg.requirePrd !== false && !exempt.has('docs/requirements/PRD.md')) list.push('docs/requirements/PRD.md');
    if (cfg.requireRfc !== false && !exempt.has('docs/requirements/RFC.md')) list.push('docs/requirements/RFC.md');
  }
  if (level === 'L1' || level === 'L2' || level === 'L3') {
    for (const f of ['CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', 'license-header.txt', 'NOTICE', 'docs/testing.md']) {
      if (!exempt.has(f)) list.push(f);
    }
  }
  if (level === 'L2' || level === 'L3') {
    for (const f of ['docs/guides/getting-started.md', 'docs/reference/configuration.md', 'docs/architecture/architecture.md', 'docs/releasing.md', 'docs/guides/faq.md', 'docs/guides/migrations.md']) {
      if (!exempt.has(f)) list.push(f);
    }
  }
  return { level, type, exempt, list };
}

function structureIssues(dir, level) {
  const issues = [];
  if (level === 'L2' || level === 'L3') {
    for (const d of ['guides', 'reference', 'architecture']) {
      if (!fs.existsSync(path.join(dir, 'docs', d))) issues.push('缺失目录 docs/' + d);
    }
  }
  if (fs.existsSync(path.join(dir, 'docs', 'index.md'))) issues.push('存在 docs/index.md（应合并到 docs/README.md）');
  const docsDir = path.join(dir, 'docs');
  if (fs.existsSync(docsDir)) {
    (function walk(d) {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name === '__pycache__' || e.name === '.pytest_cache' || e.name === '.DS_Store' || e.name.endsWith('.pyc')) {
          issues.push('docs 含本地产物：' + path.relative(dir, path.join(d, e.name)).split(path.sep).join('/'));
        }
        if (e.isDirectory() && e.name !== '__pycache__') walk(path.join(d, e.name));
      }
    })(docsDir);
  }
  return issues;
}
function ledgerIssues(dir, name) {
  const ledger = path.join(TOOL_ROOT, 'docs', 'libraries', 'README.md');
  if (!fs.existsSync(ledger)) return [];
  const alt = name === 'Gantry' ? 'Gantry CLI' : name;
  const lines = fs.readFileSync(ledger, 'utf8').split(/\r?\n/);
  const row = lines.find((l) => /^\|\s*RFC-\d{3}/.test(l) && (l.split('|').map((c) => c.trim()).includes(name) || l.split('|').map((c) => c.trim()).includes(alt)));
  if (!row) return [];
  const cells = row.split('|').slice(1, -1).map((c) => c.trim());
  const status = (cells[3] || '').replace(/（.*?）/g, '').trim();
  const rfcRel = cells[2] || '';
  if (!status || !rfcRel || rfcRel === '—') return [];
  const rfcPath = path.join(dir, rfcRel);
  if (!fs.existsSync(rfcPath)) return ['台账 RFC 文件不存在：' + rfcRel];
  const rt = fs.readFileSync(rfcPath, 'utf8');
  const hs = (/\*\*状态\*\*[：:]\s*(\w+)/.exec(rt) || [])[1] || '';
  if (!hs) return ['RFC 缺少 **状态** 字段'];
  if (hs !== status) return ['RFC 状态 ' + hs + ' 与台账状态 ' + status + ' 不一致'];
  return [];
}
function checkOne(name, cfg) {
  const { level, type, exempt, list } = requiredFiles(cfg);
  const dir = path.isAbsolute(name) ? name : path.resolve(WORKSPACE, name);
  const issues = [];
  for (const rel of list) {
    const p = path.join(dir, rel);
    if (!fs.existsSync(p)) { issues.push('缺失 ' + rel); continue; }
    const st = fs.statSync(p);
    if (st.isFile() && st.size === 0) issues.push('0 字节 ' + rel);
  }
  if (fs.existsSync(path.join(dir, 'LICENSE.txt'))) issues.push('存在非规范 LICENSE.txt（应为 LICENSE）');
  if (release && cfg.releaseReady === true) {
    for (const rel of ['docs/releasing.md', 'docs/testing.md']) {
      if (!exempt.has(rel) && !fs.existsSync(path.join(dir, rel))) issues.push('发布缺少 ' + rel);
    }
  }
  issues.push(...structureIssues(dir, level));
  issues.push(...ledgerIssues(dir, path.basename(dir)));
  const read = (rel) => { const p = path.join(dir, rel); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''; };
  const readme = read('README.md');
  const adoption = cfg.adoption || defaults.adoption;
  if (!adoption || !ADOPTION.has(adoption)) issues.push('采用等级缺失或非法：' + (adoption || '—'));
  else {
    if (!/^##\s*采用等级/m.test(readme)) issues.push('README 缺“采用等级”节');
    else if (adoption === 'S1' && !/独立可嵌入/.test(readme)) issues.push('README 采用等级未写明 S1 独立可嵌入');
    else if (adoption === 'S2' && !/宿主/.test(readme)) issues.push('README 采用等级未写明宿主要求');
    else if (adoption === 'S3' && !/不是业务库|平台契约|平台工具/.test(readme)) issues.push('README 采用等级未说明 S3 平台属性');
    else if (adoption === 'E' && !/企业专属|Armatura/.test(readme)) issues.push('README 采用等级未说明 E 企业属性');
  }
  if (cfg.readmeTemplate !== false) {
    if (!/^##\s*定位/m.test(readme)) issues.push('README 缺“定位”节');
    if (!/^##\s*边界/m.test(readme)) issues.push('README 缺“边界”节');
    if (!/Slogan/i.test(readme)) issues.push('README 缺 Slogan');
  }
  if (cfg.docsIndex !== false && ['L1', 'L2', 'L3'].includes(level)) {
    const index = read('docs/README.md');
    if (!index.includes('requirements/')) issues.push('docs/README.md 未链接 requirements/');
    if (!index.includes('testing.md')) issues.push('docs/README.md 未链接 testing.md');
  }
  const first = readme.split(/\r?\n/).find((l) => l.trim());
  if (first && !/^# /.test(first)) issues.push('README 首行不是 H1');
  if (!exempt.has('CHANGELOG.md')) { const ch = read('CHANGELOG.md'); if (ch && !/Unreleased/i.test(ch)) issues.push('CHANGELOG 缺 Unreleased'); if (release && cfg.releaseReady === true && ch && !/^##\s*\[?\d/m.test(ch)) issues.push('CHANGELOG 无已发布版本'); }
  const lic = read('LICENSE');
  const license = cfg.license || defaults.license || 'Apache-2.0';
  if (lic) {
    if (license === 'MIT' && !/MIT License/i.test(lic)) issues.push('LICENSE 不是 MIT');
    if (license !== 'MIT' && !/Apache License/i.test(lic)) issues.push('LICENSE 不是 Apache');
  }
  const notice = read('NOTICE');
  if (notice && (!/UnitSeek/.test(notice) || !/Apache License/i.test(notice))) issues.push('NOTICE 缺 UnitSeek/Apache 声明');
  for (const rel of ['README.md', 'docs/README.md']) { const t = read(rel); if (/\bTODO\b|\bTBD\b/.test(t)) issues.push('含 TODO/TBD：' + rel); }
  return { name: path.basename(dir), level, adoption: adoption || '—', type, issues };
}

const rawModule = getArg('--module');
const moduleKey = rawModule ? path.basename(path.resolve(rawModule)) : '';
const names = all ? Object.keys(modules) : [rawModule].filter(Boolean);
if (!names.length) { console.error('用法: node tools/check-module-docs.mjs --module <name> | --all [--strict] [--report file]'); process.exit(2); }
const results = names.map((n) => checkOne(n, (all ? modules[n] : modules[moduleKey]) || defaults));
const totalMissing = results.reduce((a, r) => a + r.issues.length, 0);
const status = totalMissing === 0 ? 'PASS' : ((strict || release) ? 'FAIL' : 'WARN');
console.log('module-docs: ' + status + ' | modules ' + results.length + ' | findings ' + totalMissing);
for (const r of results) {
  if (!r.issues.length) continue;
  console.log('WARN ' + r.name + ' [' + r.level + '] ' + r.issues.join('; '));
}
if (reportPath) {
  const lines = ['# 模块文档基线报告', '', '> 生成命令：node tools/check-module-docs.mjs --all --report docs/reports/module-docs-baseline.md', '', '| 模块 | 级别 | 采用等级 | 结论 | 缺口 |', '| ---- | ---- | ---- | ---- | ---- |'];
  for (const r of results) lines.push('| ' + r.name + ' | ' + r.level + ' | ' + r.adoption + ' | ' + (r.issues.length ? '待补' : '通过') + ' | ' + (r.issues.length ? r.issues.join('；') : '—') + ' |');
  lines.push('', '合计：' + results.length + ' 个模块，' + totalMissing + ' 项缺口。');
  const abs = path.resolve(TOOL_ROOT, reportPath); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, lines.join('\n') + '\n', 'utf8');
  console.log('report: ' + path.relative(ROOT, abs));
}
process.exit((strict || release) && totalMissing ? 1 : 0);
