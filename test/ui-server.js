// Fixture server for UI work: the REAL server/app.js on top of in-memory stand-ins for MySQL, Mongo and Redis,
// loaded from db/seed.sql. No Docker needed.   Run: PORT=3000 node test/ui-server.js
const Module = require('module');
const path = require('path');
const fs = require('fs');
const root = process.env.LAB_ROOT || path.resolve(__dirname, '..');
process.env.PORT = process.env.PORT || '3000';
process.env.NODE_ENV = 'development';

/* ── parse seed.sql into tables ── */
function tokenizeValues(src) {
  const rows = []; let i = 0;
  const skipWs = () => { while (/\s/.test(src[i] || '')) i++; };
  while (i < src.length) {
    skipWs(); if (src[i] === ',') { i++; continue; } if (src[i] !== '(') break; i++;
    const row = [];
    for (;;) {
      skipWs();
      if (src[i] === "'") { let s = ''; i++; for (;;) { if (src[i] === "'" && src[i + 1] === "'") { s += "'"; i += 2; } else if (src[i] === '\\') { s += src[i + 1]; i += 2; } else if (src[i] === "'") { i++; break; } else s += src[i++]; } row.push(s); }
      else { let d = 0, t = ''; while (i < src.length && !(d === 0 && (src[i] === ',' || src[i] === ')'))) { if (src[i] === '(') d++; if (src[i] === ')') d--; t += src[i++]; } t = t.trim(); row.push(/^-?[\d.]+$/.test(t) ? Number(t) : /^NULL$/i.test(t) ? null : t); }
      skipWs(); if (src[i] === ',') { i++; continue; } if (src[i] === ')') { i++; break; }
    }
    rows.push(row);
  }
  return rows;
}
const db = {};
const seed = fs.readFileSync(process.env.SEED_SQL || path.join(root, 'db/seed.sql'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
for (const m of seed.matchAll(/INSERT INTO (\w+)\s*\(([^)]*)\)\s*VALUES\s*([\s\S]*?);\s*(?=\n|$)/g)) {
  const cols = m[2].split(',').map((c) => c.trim());
  const t = (db[m[1]] = db[m[1]] || []);
  for (const r of tokenizeValues(m[3])) { const o = { id: t.length + 1, created_at: '2026-11-20 10:00:00' }; cols.forEach((c, i) => { o[c] = r[i]; }); t.push(o); }
}
db.cart_items = []; db.orders = db.orders || []; db.order_items = db.order_items || []; db.announcements = db.announcements || []; db.support_tickets = db.support_tickets || [];
db.users.forEach((u) => { u.referral_code = 'REF' + String(u.id).padStart(4, '0'); if (u.balance === undefined) u.balance = 100 * u.id; });
let nextId = 1000;

const unq = (s) => String(s).replace(/^'|'$/g, '');
function run(sql) {
  const s = sql.replace(/\s+/g, ' ').trim();
  let m;
  if (/^INSERT INTO cart_items/i.test(s)) { m = /VALUES \('([^']*)', (\d+), (-?[\d.]+), ([\d.]+)\)/.exec(s); db.cart_items.push({ id: ++nextId, cart_id: m[1], product_id: +m[2], quantity: +m[3], price: +m[4] }); return { insertId: nextId }; }
  if (/^UPDATE cart_items SET quantity = (-?[\d.]+) WHERE id = (\d+)/i.test(s)) { m = /quantity = (-?[\d.]+) WHERE id = (\d+)/.exec(s); const r = db.cart_items.find((x) => x.id === +m[2]); if (r) r.quantity = +m[1]; return { affectedRows: 1 }; }
  if (/^DELETE FROM cart_items/i.test(s)) { db.cart_items = []; return { affectedRows: 1 }; }
  if (/FROM cart_items c JOIN products p/i.test(s)) { m = /cart_id = '([^']*)'/.exec(s); return db.cart_items.filter((c) => c.cart_id === m[1]).map((c) => ({ ...c, name: (db.products.find((p) => p.id === c.product_id) || {}).name })); }
  if (/^INSERT INTO orders/i.test(s)) { m = /VALUES \('([^']*)', (\d+), (-?[\d.]+), '(\w+)', '(\w+)'\)/.exec(s); db.orders.push({ id: ++nextId, order_id: m[1], user_id: +m[2], total: +m[3], status: m[4], payment_method: m[5], created_at: '2026-12-01 09:00:00' }); return { insertId: nextId }; }
  if (/^INSERT INTO order_items/i.test(s)) { m = /VALUES \((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(s); db.order_items.push({ order_id: +m[1], product_id: +m[2], quantity: +m[3], price: +m[4] }); return { insertId: ++nextId }; }
  if (/^UPDATE orders SET status = '(\w+)'.* WHERE order_id = '([^']*)'/i.test(s)) { m = /status = '(\w+)'.* WHERE order_id = '([^']*)'/.exec(s); const o = db.orders.find((x) => x.order_id === m[2]); if (o) o.status = m[1]; return { affectedRows: 1 }; }
  if (/^(INSERT|UPDATE|DELETE|REPLACE)/i.test(s)) return { insertId: ++nextId, affectedRows: 1 };
  if (/FROM orders o\b.*LEFT JOIN order_items/i.test(s) && /o\.user_id = (\d+)/.test(s)) { const uid = +/o\.user_id = (\d+)/.exec(s)[1]; return db.orders.filter((o) => o.user_id === uid).map((o) => ({ ...o, products: db.order_items.filter((i) => i.order_id === o.id).map((i) => (db.products.find((p) => p.id === i.product_id) || {}).name).join(',') })); }
  if (/SELECT order_id, total, status FROM orders WHERE order_id/i.test(s)) { m = /order_id = '([^']*)'/.exec(s); return db.orders.filter((o) => o.order_id === m[1]); }
  if (/FROM orders o JOIN order_items oi/i.test(s) && /GROUP BY o\.id/.test(s)) { m = /order_id = '([^']*)'/.exec(s); const o = db.orders.find((x) => x.order_id === m[1]); return o ? [{ ...o, products: db.order_items.filter((i) => i.order_id === o.id).map((i) => (db.products.find((p) => p.id === i.product_id) || {}).product_id).join(',') }] : []; }
  if (/FROM messages m/i.test(s)) {
    const col = /WHERE m\.(recipient_id|sender_id) = (\d+)/.exec(s); const idm = /WHERE m\.id = (\d+)/.exec(s);
    let rows = db.messages || []; if (col) rows = rows.filter((r) => r[col[1]] === +col[2]); if (idm) rows = rows.filter((r) => r.id === +idm[1]);
    return rows.map((r) => { const su = db.users.find((u) => u.id === r.sender_id) || {}, ru = db.users.find((u) => u.id === r.recipient_id) || {}; return { ...r, sender_name: su.username, sender_nickname: su.nickname, recipient_name: ru.username }; });
  }
  m = /FROM (\w+)/i.exec(s); const t = m && db[m[1]];
  if (!t) return [];
  let rows = t.slice();
  const eq = (col) => { const r = new RegExp('(?:\\b|\\.)' + col + " = ('(?:[^']|'')*'|-?\\d+)", 'i').exec(s); return r ? unq(r[1]).replace(/''/g, "'") : null; };
  for (const col of ['id', 'username', 'seller_id', 'user_id', 'category', 'code', 'email', 'token']) { const v = eq(col); if (v !== null) rows = rows.filter((r) => String(r[col]) === v); }
  if (/is_hidden = 0/.test(s)) rows = rows.filter((r) => !r.is_hidden);
  const like = /name LIKE '%([^%]*)%'/.exec(s); if (like) rows = rows.filter((r) => (r.name + ' ' + r.description).toLowerCase().includes(like[1].toLowerCase()));
  const ord = /ORDER BY (\w+)(?: (ASC|DESC))?/i.exec(s); if (ord && rows[0] && ord[1] in rows[0]) rows.sort((a, b) => (a[ord[1]] > b[ord[1]] ? 1 : -1) * (/DESC/i.test(ord[2] || '') ? -1 : 1));
  const lim = /LIMIT (\d+)(?: OFFSET (\d+))?/i.exec(s); if (lim) rows = rows.slice(+(lim[2] || 0), +(lim[2] || 0) + +lim[1]);
  if (/SELECT id, username, nickname, role FROM users/.test(s)) rows = rows.map(({ id, username, nickname, role }) => ({ id, username, nickname, role }));
  return rows.map((r) => ({ ...r }));
}
const pool = {
  query(sql, params, cb) { cb = typeof params === 'function' ? params : cb; try { const r = run(String(sql)); setImmediate(() => cb(null, r)); } catch (e) { setImmediate(() => cb(e)); } },
  getConnection(cb) { cb(null, { release() {}, query: pool.query }); },
  promise() { return { query: async (s) => [run(String(s))] }; }
};
const mongo = {
  reviews: [{ productId: '1', username: 'buyer1', rating: 5, title: 'Flawless delivery', comment: 'Arrived within the hour and worked as described.', createdAt: '2026-11-18T10:00:00Z' }, { productId: '1', username: 'ghostuser', rating: 4, title: 'Solid', comment: 'Good documentation. Would buy again.', createdAt: '2026-11-19T12:00:00Z' }],
  audit_logs: [{ timestamp: '2026-12-01T08:00:00Z', action: 'login', ip: '10.0.0.5', userId: 4, details: 'login ok' }, { timestamp: '2026-12-01T08:05:00Z', action: 'order', ip: '10.0.0.5', userId: 4, details: 'order created' }],
  site_config: [{ key: 'maintenance_mode', value: 'false' }], users_nosql: [{ username: 'admin', password: 'admin123', role: 'admin' }]
};
const coll = (n) => ({ countDocuments: async () => 1, insertMany: async () => ({}), insertOne: async (d) => { (mongo[n] = mongo[n] || []).push(d); return {}; }, updateOne: async (f, u) => { const t = (mongo[n] = mongo[n] || []); const r = t.find((x) => x.key === f.key); r ? Object.assign(r, u.$set) : t.push(u.$set); return {}; }, findOne: async (f) => (mongo[n] || []).find((x) => Object.entries(f).every(([k, v]) => x[k] === v)) || null, find: (f = {}) => { let rows = (mongo[n] || []).filter((x) => Object.entries(f).every(([k, v]) => typeof v === 'object' || x[k] === v)); const c = { sort: () => c, skip: () => c, limit: () => c, toArray: async () => rows }; return c; } });

const stubs = { mysql2: { createPool: () => pool }, 'connect-redis': { default: class extends require('express-session').MemoryStore {} } };
const orig = Module._load;
Module._load = function (request, parent) {
  if (stubs[request]) return stubs[request];
  let r = ''; try { r = Module._resolveFilename(request, parent); } catch (e) { /* ignore */ }
  if (r.endsWith(path.join('server', 'config', 'redis.js'))) return { redisClient: {}, connectRedis: async () => {} };
  if (r.endsWith(path.join('server', 'config', 'mongodb.js'))) return { connectMongo: async () => {}, getDb: () => ({ collection: coll }) };
  return orig.apply(this, arguments);
};
module.exports = { db };
require(path.join(root, 'server/app.js'));
