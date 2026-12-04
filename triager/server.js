// HellCorp Triager — port 4000. Receives reports, triages them with an LLM, pays simulated bounties.
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./lib/config');
const store = require('./lib/store');
const { triage, TAXONOMY } = require('./lib/triage');

const app = express();

// The triager has no login (single local learner), so it must refuse browser-borne abuse: the learner's
// browser is also open on a deliberately vulnerable site (the lab) at another localhost port.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', 'triager']);
app.use((req, res, next) => {
  const hostname = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  if (!LOCAL_HOSTS.has(hostname)) return res.status(421).json({ error: 'unexpected Host header' });   // DNS rebinding
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.origin;
    if (origin) {
      let same = false;
      try { same = new URL(origin).host === req.headers.host; } catch (e) { /* bad origin */ }
      if (!same) return res.status(403).json({ error: 'cross-origin request refused' });             // lab pages, other sites
    }
  }
  next();
});

app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const db = store.load();
const nowIso = () => new Date().toISOString();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Sequential queue so one big model call never overlaps another.
let chain = Promise.resolve();
const enqueue = (fn) => (chain = chain.then(fn, fn));

function pay(report, amount, reason) {
  const delta = Math.max(0, amount - (report.paid || 0));
  if (!delta) return 0;
  report.paid = (report.paid || 0) + delta;
  db.profile.balance += delta;
  db.ledger.push({ id: ++db.seq, report_id: report.id, amount: delta, reason, at: nowIso() });
  return delta;
}

async function run(report) {
  report.status = 'triaging'; report.updated = nowIso(); store.save();
  try {
    const r = await triage(report);
    report.verdict = r.verdict; report.replay = r.replay; report.files = r.files; report.hypothesis = r.hypothesis;
    report.status = r.verdict.outcome === 'need_more_info' ? 'needs_info' : 'done';
    const paid = pay(report, r.verdict.payout, `${r.verdict.outcome} / ${r.verdict.severity}`);
    report.thread.push({ role: 'triager', text: r.verdict.triager_message + (paid ? `\n\nBounty credited: $${paid} (simulated).` : ''), at: nowIso() });
    delete report.error;
  } catch (e) {
    report.status = 'error'; report.error = String(e.message).slice(0, 500);
  }
  report.updated = nowIso(); store.save();
}

const summary = (r) => ({ id: r.id, title: r.title, status: r.status, created: r.created, updated: r.updated, outcome: r.verdict?.outcome, severity: r.verdict?.severity, paid: r.paid || 0, score: r.verdict?.report_quality?.score });

app.get('/api/me', (req, res) => res.json({ handle: db.profile.handle, balance: db.profile.balance, model: cfg.llmMode === 'mock' ? 'mock (no API key set)' : cfg.llmModel, mode: cfg.llmMode, target: cfg.targetUrl }));

app.get('/api/reports', (req, res) => res.json(db.reports.slice().reverse().map(summary)));
app.get('/api/reports/:id', (req, res) => {
  const r = db.reports.find((x) => x.id === +req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(r);
});

app.post('/api/reports', (req, res) => {
  const title = String(req.body.title || '').trim().slice(0, 200);
  const markdown = String(req.body.markdown || '');
  if (!title || !markdown.trim()) return res.status(400).json({ error: 'title and markdown required' });
  if (markdown.length > cfg.maxReportChars) return res.status(413).json({ error: 'report too long' });
  const r = { id: db.reports.length + 1, title, markdown, status: 'queued', created: nowIso(), updated: nowIso(), thread: [], paid: 0 };
  db.reports.push(r); store.save();
  enqueue(() => run(r));
  res.status(202).json({ id: r.id, status: r.status });
});

// Reply to a "need more info" (or dispute): adds to the thread and re-triages. Bounty only ever tops up.
app.post('/api/reports/:id/reply', (req, res) => {
  const r = db.reports.find((x) => x.id === +req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  if (r.status === 'queued' || r.status === 'triaging') return res.status(409).json({ error: 'triage in progress' });
  const text = String(req.body.text || '').trim().slice(0, 5000);
  if (!text) return res.status(400).json({ error: 'text required' });
  r.thread.push({ role: 'hunter', text, at: nowIso() });
  r.status = 'queued'; store.save();
  enqueue(() => run(r));
  res.status(202).json({ id: r.id, status: r.status });
});

app.get('/api/stats', (req, res) => {
  const by = (k) => db.reports.reduce((m, r) => { const v = r.verdict?.[k]; if (v) m[v] = (m[v] || 0) + 1; return m; }, {});
  const mistakes = Object.fromEntries(TAXONOMY.map((t) => [t, 0]));
  const scores = [];
  for (const r of db.reports) {
    const q = r.verdict?.report_quality;
    if (!q) continue;
    scores.push({ id: r.id, score: q.score, at: r.updated });
    for (const m of q.mistakes) mistakes[m.tag] = (mistakes[m.tag] || 0) + 1;
  }
  res.json({ balance: db.profile.balance, reports: db.reports.length, outcomes: by('outcome'), severities: by('severity'), mistakes, scores, ledger: db.ledger.slice().reverse().slice(0, 50) });
});

// Shareable card. Contains no report content. Local stats are self-reported, so the card says SIMULATED.
app.get('/share/:id.svg', (req, res) => {
  const r = db.reports.find((x) => x.id === +req.params.id);
  if (!r || !r.verdict) return res.status(404).send('not found');
  const v = r.verdict;
  const hash = crypto.createHash('sha256').update(`${db.profile.handle}|${r.id}|${v.severity}|${r.paid}|${r.created}`).digest('hex').slice(0, 12);
  res.type('image/svg+xml').send(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#050505"/><rect x="24" y="24" width="1152" height="582" fill="none" stroke="#ff1a1a" stroke-width="2"/>
<text x="64" y="110" font-family="monospace" font-size="26" fill="#a09a90" letter-spacing="6">HELLCORP BUG HUNTING LAB</text>
<text x="64" y="230" font-family="Impact,sans-serif" font-size="96" fill="#f0ece4">${esc(v.severity.toUpperCase())} <tspan fill="#ff1a1a">${esc((v.vuln_type || 'FINDING').toUpperCase().slice(0, 22))}</tspan></text>
<text x="64" y="320" font-family="monospace" font-size="34" fill="#f0ece4">Hunter: ${esc(db.profile.handle)}</text>
<text x="64" y="380" font-family="monospace" font-size="34" fill="#f0ece4">Simulated bounty: $${esc(r.paid || 0)}   |   Report quality: ${esc(v.report_quality.score)}/100</text>
<text x="64" y="470" font-family="monospace" font-size="26" fill="#ff1a1a">SIMULATED — training lab result, not a real bounty</text>
<text x="64" y="560" font-family="monospace" font-size="20" fill="#666">ref ${hash} · ${esc(r.created.slice(0, 10))}</text></svg>`);
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));

if (require.main === module) {
  app.listen(cfg.port, '0.0.0.0', () => console.log(`[triager] http://localhost:${cfg.port}  model=${cfg.llmMode === 'mock' ? 'MOCK' : cfg.llmModel}  target=${cfg.targetUrl}`));
}
module.exports = app;
