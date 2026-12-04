// Replays PoC requests proposed by the triager against the lab only.
const cfg = require('./config');

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const BLOCKED_HEADERS = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);

async function replay(requests) {
  const base = new URL(cfg.targetUrl);
  const out = [];
  for (const r of (requests || []).slice(0, cfg.maxReplay)) {
    const method = String(r.method || 'GET').toUpperCase();
    if (!METHODS.has(method)) { out.push({ request: r, error: 'method not allowed' }); continue; }
    let url;
    try { url = new URL(String(r.path || '/'), base); } catch (e) { out.push({ request: r, error: 'bad path' }); continue; }
    if (url.origin !== base.origin) { out.push({ request: r, error: 'refused: outside lab target' }); continue; }
    const headers = {};
    for (const [k, v] of Object.entries(r.headers || {})) if (!BLOCKED_HEADERS.has(k.toLowerCase())) headers[k] = String(v);
    let body = r.body;
    if (body && typeof body === 'object') { body = JSON.stringify(body); headers['content-type'] = headers['content-type'] || 'application/json'; }
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    const t0 = Date.now();
    try {
      const resp = await fetch(url, { method, headers, body: method === 'GET' ? undefined : body && String(body).slice(0, 20000), redirect: 'manual', signal: ctl.signal });
      const text = (await resp.text()).slice(0, 4000);
      out.push({ request: { method, path: url.pathname + url.search }, status: resp.status, ms: Date.now() - t0, body: text });
    } catch (e) {
      out.push({ request: { method, path: url.pathname + url.search }, error: e.message, ms: Date.now() - t0 });
    } finally { clearTimeout(timer); }
  }
  return out;
}

module.exports = { replay };
