// Reads the learner's lab source (mounted read-only) and picks files relevant to a report.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

const SKIP = new Set(['node_modules', '.git', '.git-exposed', 'uploads', 'logs', 'Image', 'data']);
const EXT = new Set(['.js', '.sql', '.njk', '.html', '.shtml', '.json', '.yml', '.conf', '.env', '.md']);

function walk(dir, out = []) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of ents) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (EXT.has(path.extname(e.name)) || e.name === '.env') out.push(p);
  }
  return out;
}

function listFiles() {
  return walk(cfg.targetSrc).map((p) => path.relative(cfg.targetSrc, p)).filter((p) => !p.startsWith('triager'));
}

function tokens(text) {
  const t = new Set();
  for (const m of String(text).toLowerCase().matchAll(/[a-z0-9_\-\/\.]{3,}/g)) t.add(m[0]);
  return t;
}

// Rank files by overlap with report tokens; paths and route-looking tokens weigh more.
function pickRelevant(report, max = 8, maxChars = 7000) {
  const rt = tokens(report);
  const scored = [];
  for (const rel of listFiles()) {
    let txt = '';
    try { txt = fs.readFileSync(path.join(cfg.targetSrc, rel), 'utf8'); } catch (e) { continue; }
    let score = 0;
    const lowRel = rel.toLowerCase();
    for (const t of rt) {
      if (t.includes('/') && lowRel.includes(t.replace(/^\/+/, ''))) score += 6;
      if (path.basename(lowRel, path.extname(lowRel)) === t) score += 4;
    }
    const lowTxt = txt.toLowerCase();
    for (const t of rt) if (t.length > 4 && lowTxt.includes(t)) score += 1;
    if (rel.startsWith('server/routes/')) score += 1;
    if (score > 1) scored.push({ rel, score, txt });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map((f) => ({ file: f.rel, content: f.txt.slice(0, maxChars) }));
}

function readFile(rel) {
  const full = path.resolve(cfg.targetSrc, rel);
  if (!full.startsWith(path.resolve(cfg.targetSrc) + path.sep)) return null; // stay inside the lab
  try { return fs.readFileSync(full, 'utf8'); } catch (e) { return null; }
}

const numbered = (txt) => txt.split('\n').map((l, i) => `${String(i + 1).padStart(4)}| ${l}`).join('\n');

module.exports = { pickRelevant, readFile, numbered, listFiles };
