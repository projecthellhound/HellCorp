#!/usr/bin/env node
// Removes author annotations (comments that name or explain a vulnerability) from a COPY of the
// lab source, so the code a learner can read through LFI/RCE/Git exposure looks like ordinary
// production code. The annotated source stays in the repo as the author's answer key.
//
//   node tools/strip-annotations.js <dir>            strip in place (used inside the Docker build)
//   node tools/strip-annotations.js <dir> --check    report leftovers, exit 1 if any
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const TELL = new RegExp([
  'vulnerab', 'exploit', 'payload', 'inject', 'xss', 'sqli', 'ssrf', 'ssti', 'xxe', 'csrf', 'idor',
  '\\blfi\\b', '\\brfi\\b', '\\brce\\b', 'crlf', 'traversal', 'bypass', 'insecure', 'unsafe',
  'unsanitiz', 'sanitiz', 'no (?:validation|escaping|auth|check|rate|header)', 'without (?:validat|sanitiz|escap|auth|httponly)',
  'poison', 'forg(?:e|ing|ery)', 'spoof', 'leak', 'disclos', 'hardcod', 'plaintext', 'stacked', 'second-order',
  'deserial', 'prototype', 'mass assign', 'race condition', 'toctou', 'open redirect', 'clickjack', 'cors\\b',
  'stack trace', 'attack', '\\bctf\\b', 'flag\\{', 'deliberate', 'intentional', 'misconfig', 'blueprint',
  'rate.limit', 'debug', 'secret', 'password', 'not validated', 'never validated', 'decoy', 'full compromise'
].join('|'), 'i');

const JS_EXT = new Set(['.js']);
const SKIP_DIRS = new Set(['node_modules', '.git']);
const stats = { files: 0, removed: 0, leftovers: [] };

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    e.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

function stripJs(src, file) {
  const comments = [];
  acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowHashBang: true, onComment: comments });
  const kill = comments.filter((c) => TELL.test(c.value));
  let out = src;
  for (const c of kill.sort((a, b) => b.start - a.start)) {
    let s = c.start, e = c.end;
    const lineStart = out.lastIndexOf('\n', s - 1) + 1;
    let lineEnd = out.indexOf('\n', e); if (lineEnd < 0) lineEnd = out.length;
    const before = out.slice(lineStart, s), after = out.slice(e, lineEnd);
    if (!before.trim() && !after.trim()) { s = lineStart; e = Math.min(lineEnd + 1, out.length); }   // whole-line comment
    else { while (s > lineStart && /[ \t]/.test(out[s - 1])) s--; }                               // trailing comment
    out = out.slice(0, s) + out.slice(e);
  }
  stats.removed += kill.length;
  out = out.replace(/<!--(?!#)[\s\S]*?-->[ \t]*\n?/g, (m) => (TELL.test(m) ? (stats.removed++, '') : m)); // HTML comments inside template strings
  acorn.parse(out, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowHashBang: true }); // must still parse
  return out;
}

const stripNjk = (s) => s.replace(/\{#[\s\S]*?#\}\n?/g, (m) => { stats.removed++; return ''; });
const stripHtml = (s) => s.replace(/<!--(?!#)[\s\S]*?-->\n?/g, (m) => (TELL.test(m) ? (stats.removed++, '') : m));
const stripSql = (s) => s.split('\n').filter((l) => { const t = l.trim().startsWith('--'); if (t) stats.removed++; return !t; }).join('\n');
const stripConf = (s) => s.split('\n').filter((l) => { const t = /^\s*#/.test(l); if (t) stats.removed++; return !t; }).join('\n');

function leftoversIn(file, text) {
  const ext = path.extname(file);
  if (JS_EXT.has(ext)) {
    const comments = [];
    try { acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowHashBang: true, onComment: comments }); } catch (e) { stats.leftovers.push(`${file}: does not parse (${e.message})`); return; }
    for (const c of comments) if (TELL.test(c.value)) stats.leftovers.push(`${file}: comment "${c.value.trim().slice(0, 60)}"`);
  }
  if (/VULNERABLE|flag\{|HC\{/.test(text)) stats.leftovers.push(`${file}: contains a tell string`);
}

function main() {
  const [dir, mode] = process.argv.slice(2);
  if (!dir) { console.error('usage: strip-annotations.js <dir> [--check]'); process.exit(2); }
  for (const f of walk(dir)) {
    const ext = path.extname(f);
    if (!['.js', '.njk', '.html', '.shtml', '.sql', '.conf'].includes(ext)) continue;
    let text = fs.readFileSync(f, 'utf8');
    if (mode !== '--check') {
      const before = text;
      if (ext === '.js') text = stripJs(text, f);
      else if (ext === '.njk') text = stripNjk(text);
      else if (ext === '.html' || ext === '.shtml') text = stripHtml(text);
      else if (ext === '.sql') text = stripSql(text);
      else if (ext === '.conf') text = stripConf(text);
      if (text !== before) fs.writeFileSync(f, text);
      stats.files++;
    }
    leftoversIn(f, text);
  }
  console.log(`[strip] files=${stats.files} comments_removed=${stats.removed} leftovers=${stats.leftovers.length}`);
  stats.leftovers.forEach((l) => console.log('  !', l));
  process.exit(stats.leftovers.length ? 1 : 0);
}
main();
