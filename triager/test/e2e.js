// End-to-end test with the mock LLM and a fake lab target. Run: node test/e2e.js
const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');
const assert = require('assert');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'triager-'));
const target = http.createServer((req, res) => {
  if (req.url.startsWith('/products?search=%27')) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end('{"error":"Query failed: You have an error in your SQL syntax; check the manual"}'); }
  res.writeHead(200); res.end('ok');
}).listen(0, async () => {
  process.env.TARGET_URL = 'http://127.0.0.1:' + target.address().port;
  process.env.TARGET_SRC = path.resolve(__dirname, '../..');
  process.env.DATA_FILE = path.join(tmp, 'store.json');
  process.env.LLM_MODE = 'mock';
  const app = require('../server');
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const j = (u, b) => fetch(base + u, b && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  const wait = async (id) => { for (let i = 0; i < 50; i++) { const r = await j('/api/reports/' + id); if (!['queued', 'triaging'].includes(r.status)) return r; await new Promise((x) => setTimeout(x, 100)); } throw new Error('timeout'); };

  // 1. honest SQLi report
  let r = await j('/api/reports', { title: 'SQLi in /products search', markdown: '## Steps\n1. GET /products?search=%27 returns SQL error' });
  r = await wait(r.id);
  assert.strictEqual(r.verdict.outcome, 'valid');
  assert.ok(r.verdict.checks.code_citation_verified && r.verdict.checks.replay_confirmed);
  assert.strictEqual(r.paid, Math.round(2000 * (0.5 + 62 / 200)));
  console.log('PASS honest report paid $' + r.paid);

  // 2. hallucinated verdict (fake file) must be downgraded and unpaid
  let h = await j('/api/reports', { title: 'HALLUCINATE search bug', markdown: 'search products HALLUCINATE' });
  h = await wait(h.id);
  assert.notStrictEqual(h.verdict.outcome, 'valid');
  assert.strictEqual(h.paid, 0);
  assert.ok(h.verdict.checks.notes.some((n) => /does not exist|downgraded/.test(n)));
  console.log('PASS hallucinated verdict downgraded:', h.verdict.checks.notes.join(' | '));

  // 3. replay stays inside the lab
  const { replay } = require('../lib/replay');
  const out = await replay([{ method: 'GET', path: 'http://evil.example/steal' }]);
  assert.ok(/outside lab/.test(out[0].error));
  console.log('PASS replay refuses off-target URL');

  // 4. reply re-triages, bounty never double-pays
  await j(`/api/reports/${r.id}/reply`, { text: 'Added impact: dumps users table.' });
  const r2 = await wait(r.id);
  assert.strictEqual(r2.paid, r.paid);
  assert.strictEqual(r2.thread.filter((m) => m.role === 'hunter').length, 1);
  console.log('PASS reply re-triaged, no double payout');

  // 5. stats and share card
  const st = await j('/api/stats');
  assert.strictEqual(st.balance, r.paid);
  assert.ok(st.mistakes.missing_impact >= 1);
  const svg = await (await fetch(base + `/share/${r.id}.svg`)).text();
  assert.ok(svg.includes('SIMULATED') && !svg.includes('Steps'));
  console.log('PASS stats + share card (no report content leaked)');

  // 6. markdown renderer escapes HTML
  const vm = require('vm'); const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/md.js'), 'utf8'), ctx);
  const html = ctx.window.renderMd('# hi\n<script>alert(1)</script>\n`<img src=x onerror=1>`');
  assert.ok(!/<script|<img/.test(html));
  console.log('PASS markdown renderer escapes HTML');

  // 4. browser-borne abuse is refused (DNS rebinding + cross-origin POST from the lab's origin)
  const port = srv.address().port;
  const raw = (headers, method = 'GET', body) => new Promise((resolve) => {
    const rq = http.request({ host: '127.0.0.1', port, path: method === 'GET' ? '/api/me' : '/api/reports', method, headers }, (rs) => { rs.resume(); rs.on('end', () => resolve(rs.statusCode)); });
    if (body) rq.write(body); rq.end();
  });
  const json = { 'content-type': 'application/json' };
  const post = '{"title":"x","markdown":"y"}';
  assert.strictEqual(await raw({ host: 'evil.example:4000' }), 421);
  assert.strictEqual(await raw({ host: 'localhost:' + port }), 200);
  assert.strictEqual(await raw({ host: 'localhost:' + port, origin: 'http://localhost:8080', ...json }, 'POST', post), 403);
  assert.strictEqual(await raw({ host: 'localhost:' + port, origin: 'http://localhost:' + port, ...json }, 'POST', post), 202);
  console.log('PASS rebinding + cross-origin POST refused, same-origin allowed');

  srv.close(); target.close(); console.log('ALL OK');
});
