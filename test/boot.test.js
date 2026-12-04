// Boots the real server/app.js with the three databases stubbed, then exercises the HTTP surface.
// Run: node test/boot.test.js   (no Docker needed)
const Module = require('module');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const { exec } = require('child_process');
const sh = (cmd, o = {}) => new Promise((res, rej) => exec(cmd, { timeout: 30000, ...o }, (e, out, err) => (e ? rej(new Error((err || e.message).slice(0, 300))) : res(out))));

const root = process.env.LAB_ROOT || path.resolve(__dirname, '..');   // LAB_ROOT = an already-stripped image tree
const IMAGE_MODE = !!process.env.LAB_ROOT;
const PORT = 38000 + Math.floor(Math.random() * 1000);
process.env.PORT = String(PORT);
process.env.NODE_ENV = 'development';

const pool = {
  query(sql, params, cb) { (typeof params === 'function' ? params : cb)(null, []); },
  getConnection(cb) { cb(new Error('stubbed')); },
  promise() { return { query: async () => [[]] }; }
};
const coll = { countDocuments: async () => 1, find: () => ({ toArray: async () => [] }), insertMany: async () => ({}), insertOne: async () => ({}) };
const stubs = {
  mysql2: { createPool: () => pool },
  'connect-redis': { default: class extends require('express-session').MemoryStore {} }
};
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (stubs[request]) return stubs[request];
  const resolved = (() => { try { return Module._resolveFilename(request, parent); } catch (e) { return ''; } })();
  if (resolved.endsWith(path.join('server', 'config', 'redis.js'))) return { redisClient: {}, connectRedis: async () => {} };
  if (resolved.endsWith(path.join('server', 'config', 'mongodb.js'))) return { connectMongo: async () => {}, getDb: () => ({ collection: () => coll }) };
  return origLoad.apply(this, arguments);
};

const base = `http://127.0.0.1:${PORT}`;
const get = (p, opts) => fetch(base + p, { redirect: 'manual', ...opts });
let failures = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failures++; console.log('FAIL', name, '-', e.message); } };

(async () => {
  require(path.join(root, 'server/app.js'));
  for (let i = 0; i < 60; i++) { try { await get('/robots.txt'); break; } catch (e) { await new Promise((r) => setTimeout(r, 250)); } }

  // 1. Endpoints the UI depends on must be real API routes, not the SPA fallback (HTML) or a 404 page.
  const api = ['/products?search=a', '/admin/users', '/admin/logs', '/admin/transactions', '/seller/inventory',
    '/seller/sales', '/messages/inbox', '/messages/sent', '/messages/users', '/support/tickets', '/api/v1/products', '/api/v1/announcements'];
  for (const p of api) await check(`UI endpoint ${p} is served by an API route`, async () => {
    const r = await get(p); const ct = r.headers.get('content-type') || '';
    assert.ok(ct.includes('application/json'), `got ${r.status} ${ct}`);
    const j = await r.json();
    assert.ok(!(j && j.error === 'Not found'), 'route fell through to the 404 handler');
  });

  // 2. Information-exposure surface is real and carries only lab data.
  await check('/.env is served and contains the lab configuration', async () => {
    const r = await get('/.env'); const t = await r.text();
    assert.strictEqual(r.status, 200); assert.ok(/JWT_SECRET=/.test(t)); assert.ok(!/NVIDIA|LLM_/.test(t));
  });
  await check('/.git/HEAD is served', async () => { const t = await (await get('/.git/HEAD')).text(); assert.ok(t.startsWith('ref: refs/heads/main'), t); });
  await check('exposed .git is a real, clonable repo and history holds a removed secret', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitdump-'));
    await sh(`git clone -q ${base}/.git ${dir}/r`, { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    const log = await sh('git log --format=%s', { cwd: dir + '/r' });
    assert.ok(/Move secrets out/.test(log) && /Initial import/.test(log), log);
    const first = (await sh('git rev-list --max-parents=0 HEAD', { cwd: dir + '/r' })).trim();
    const old = await sh(`git show ${first}:deploy/.env.production`, { cwd: dir + '/r' });
    assert.ok(/INTERNAL_API_KEY=/.test(old));
    assert.ok(!fs.existsSync(dir + '/r/deploy/.env.production'), 'secret must be absent from HEAD');
  });

  // 3. The image build strips annotations; the stripped copy must contain no answer-key material.
  if (IMAGE_MODE) {
    await check('served assets and source contain no annotations or flags', async () => {
      for (const p of ['/index.html', '/js/core.js', '/js/pages/catalog.js', '/js/pages/account.js'])
        assert.ok(!/flag\{|VULNERABLE/.test(await (await get(p)).text()), p);
      const grepDir = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' ? [] : grepDir(path.join(d, e.name))) : [path.join(d, e.name)]);
      for (const f of [...grepDir(path.join(root, 'server')), ...grepDir(path.join(root, 'public')), ...grepDir(path.join(root, 'lab')).filter((x) => !x.includes('exposed-git'))])
        assert.ok(!/VULNERABLE|flag\{/.test(fs.readFileSync(f, 'utf8')), f);
    });
  } else {
    await check('stripping the source yields zero leftovers (what the image build enforces)', async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-'));
      for (const d of ['server', 'public', 'db', 'nginx', 'mock-services']) fs.cpSync(path.join(root, d), path.join(tmp, d), { recursive: true });
      const out = await sh(`node ${path.join(root, 'tools/strip-annotations.js')} ${tmp}`);
      assert.ok(/leftovers=0/.test(out), out);
    });
  }

  console.log(failures ? `\n${failures} FAILED` : '\nALL OK');
  process.exit(failures ? 1 : 0);
})();
