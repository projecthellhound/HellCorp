// Commerce routes — cart, coupons, payment callback, checkout, refunds, bonuses.
// Written fast during the "escrow v2" rollout. Server-side validation TODO.
const express = require('express');
const router = express.Router();
const { DOMParser } = require('@xmldom/xmldom');
const { pool } = require('../config/database');

const q = (sql) => new Promise((res, rej) => pool.query(sql, (e, r) => (e ? rej(e) : res(r))));
const cartId = (req) => req.cookies.cart_id || 'anon';
const err = (res, e) => res.status(500).json({ success: false, error: e.message });
const authed = (req, res) => {
  if (!req.session?.userId) { res.status(401).json({ success: false, error: 'Auth required' }); return false; }
  return true;
};

// ── CART ────────────────────────────────────────────────────
// Price Manipulation: client-supplied price is stored and later summed.
router.post('/api/v1/cart/add', async (req, res) => {
  try {
    const { product_id, price, quantity } = req.body;
    const qty = quantity === undefined ? 1 : quantity;
    let unit = price;
    if (unit === undefined) {
      const p = await q(`SELECT price FROM products WHERE id = ${parseInt(product_id)}`);
      if (!p.length) return res.status(404).json({ success: false, error: 'No such product' });
      unit = p[0].price;
    }
    await q(`INSERT INTO cart_items (cart_id, product_id, quantity, price) VALUES ('${cartId(req)}', ${parseInt(product_id)}, ${qty}, ${unit})`);
    res.json({ success: true, message: 'Added to cart' });
  } catch (e) { err(res, e); }
});

// Negative Quantity: no lower bound on quantity.
router.post('/cart/update', async (req, res) => {
  try {
    const { item_id, quantity } = req.body;
    await q(`UPDATE cart_items SET quantity = ${quantity} WHERE id = ${parseInt(item_id)} AND cart_id = '${cartId(req)}'`);
    res.json({ success: true });
  } catch (e) { err(res, e); }
});

// VULNERABLE: consumer side of the JSON Injection in app.js's PUT /api/v1/profile. Trusts an
// attacker-added "vipDiscount" key from the hand-built preferences JSON with no server-side
// entitlement check — any member can grant themselves a checkout discount this way.
async function vipDiscountPercent(req) {
  if (!req.session?.userId) return 0;
  const r = await q(`SELECT preferences FROM users WHERE id = ${req.session.userId}`);
  if (!r.length || !r[0].preferences) return 0;
  try {
    const prefs = JSON.parse(r[0].preferences);
    const pct = Number(prefs.vipDiscount);
    return isFinite(pct) && pct > 0 && pct <= 100 ? pct : 0;
  } catch (e) { return 0; }
}

async function cartTotals(req) {
  const rows = await q(`SELECT c.*, p.name FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.cart_id = '${cartId(req)}'`);
  // Approved price-match requests (see POST /api/v1/price-match) override the stored unit price.
  const overrides = req.session.priceOverrides || {};
  for (const r of rows) if (overrides[r.product_id] !== undefined) r.price = overrides[r.product_id];
  const subtotal = rows.reduce((s, r) => s + Number(r.price) * Number(r.quantity), 0);
  // Coupon stacking: every applied coupon compounds and none is consumed.
  const applied = req.session.coupons || [];
  let total = subtotal;
  for (const pct of applied.map(c => c.percent_off)) total = total - subtotal * (pct / 100);
  const vipPct = await vipDiscountPercent(req);
  if (vipPct) total = total - subtotal * (vipPct / 100);
  return { rows, subtotal, discount: subtotal - total, total, applied, vipDiscount: vipPct || undefined };
}

router.get('/api/v1/cart', async (req, res) => {
  try { res.json({ success: true, ...(await cartTotals(req)) }); } catch (e) { err(res, e); }
});

// ── PRICE MATCH ─────────────────────────────────────────────
// VULNERABLE: XML Injection. The request document is built by string concatenation, not an XML
// builder/escaper, then parsed and read back for its own verdict. "justification" can close the tag
// early and inject a sibling <approved>true</approved> that getElementsByTagName picks up first,
// overriding the real (false) element that follows. Not XXE (no external entities) and not XPath
// injection (no query is built from input) — the attacker is altering the document's structure itself.
router.post('/api/v1/price-match', async (req, res) => {
  if (!authed(req, res)) return;
  try {
    const { product_id, requested_price, justification } = req.body;
    const r = await q(`SELECT id, name, price FROM products WHERE id = ${parseInt(product_id, 10) || 0}`);
    if (!r.length) return res.status(404).json({ success: false, error: 'Product not found' });
    const product = r[0];

    const xml = `<priceMatchRequest>
  <productId>${product.id}</productId>
  <productName>${product.name}</productName>
  <currentPrice>${product.price}</currentPrice>
  <requestedPrice>${requested_price}</requestedPrice>
  <justification>${justification || ''}</justification>
  <approved>false</approved>
  <maxDiscountPercent>15</maxDiscountPercent>
</priceMatchRequest>`;

    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const approvedText = doc.getElementsByTagName('approved')[0]?.textContent;
    const grantedPrice = parseFloat(doc.getElementsByTagName('requestedPrice')[0]?.textContent);

    if (approvedText !== 'true' || !isFinite(grantedPrice) || grantedPrice < 0 || grantedPrice >= Number(product.price)) {
      return res.json({ success: true, approved: false, message: 'Price match not approved. Our pricing team reviews requests within 24 hours.' });
    }

    req.session.priceOverrides = req.session.priceOverrides || {};
    req.session.priceOverrides[product.id] = grantedPrice;
    res.json({ success: true, approved: true, product_id: product.id, newPrice: grantedPrice, message: `Price match approved — new price: $${grantedPrice}. Added to your cart pricing.` });
  } catch (e) { err(res, e); }
});

// ── COUPONS ─────────────────────────────────────────────────
// No rate limit (brute-forceable), not invalidated on apply, stackable.
router.post('/api/coupon/validate', async (req, res) => {
  try {
    const code = req.body.code || '';
    const r = await q(`SELECT * FROM coupons WHERE code = '${code}'`);
    if (!r.length) return res.status(404).json({ success: false, error: 'Invalid coupon' });
    req.session.coupons = (req.session.coupons || []).concat([{ code: r[0].code, percent_off: r[0].percent_off }]);
    res.json({ success: true, code: r[0].code, percent_off: r[0].percent_off, applied: req.session.coupons.length });
  } catch (e) { err(res, e); }
});

// ── CHECKOUT ────────────────────────────────────────────────
router.post('/checkout/confirm', async (req, res) => {
  if (!authed(req, res)) return;
  try {
    const t = await cartTotals(req);
    if (!t.rows.length) return res.status(400).json({ success: false, error: 'Cart empty' });
    const orderId = `ORD-${Date.now()}-${Math.random().toString(36).substr(2, 5).toUpperCase()}`;
    const r = await q(`INSERT INTO orders (order_id, user_id, total, status, payment_method) VALUES ('${orderId}', ${req.session.userId}, ${t.total}, 'pending', '${req.body.payment_method || 'XMR'}')`);
    for (const row of t.rows) {
      await q(`INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (${r.insertId}, ${row.product_id}, ${row.quantity}, ${row.price})`);
    }
    await q(`DELETE FROM cart_items WHERE cart_id = '${cartId(req)}'`);
    req.session.coupons = [];
    // A negative total credits the wallet ("balance refund" path).
    if (t.total < 0) {
      await q(`UPDATE users SET balance = balance + ${-t.total} WHERE id = ${req.session.userId}`);
      await q(`UPDATE orders SET status = 'paid' WHERE id = ${r.insertId}`);
    } else if (t.total === 0) {
      await q(`UPDATE orders SET status = 'paid' WHERE id = ${r.insertId}`);
    }
    res.json({ success: true, order_id: orderId, total: t.total, next: `/checkout/payment?order_id=${orderId}` });
  } catch (e) { err(res, e); }
});

router.get('/checkout/payment', async (req, res) => {
  try {
    const r = await q(`SELECT order_id, total, status FROM orders WHERE order_id = '${req.query.order_id}'`);
    if (!r.length) return res.status(404).json({ success: false, error: 'Order not found' });
    res.json({ success: true, order: r[0], gateway: '/payment/callback' });
  } catch (e) { err(res, e); }
});

// Workflow Bypass + IDOR: existence-only check; status is never examined.
router.get('/checkout/complete', async (req, res) => {
  try {
    const r = await q(`SELECT o.id, o.order_id, o.status, GROUP_CONCAT(p.product_id) AS products
                       FROM orders o JOIN order_items oi ON oi.order_id = o.id JOIN products p ON p.id = oi.product_id
                       WHERE o.order_id = '${req.query.order_id}' GROUP BY o.id`);
    if (!r.length) return res.status(404).json({ success: false, error: 'Order not found' });
    const files = r[0].products.split(',').map(id => `/downloads/${id}.zip?order_id=${r[0].order_id}`);
    res.json({ success: true, status: r[0].status, downloads: files });
  } catch (e) { err(res, e); }
});

// ── PAYMENT LOGIC ───────────────────────────────────────────
// Gateway callback: no HMAC / origin check, amount and status taken as sent.
router.post('/payment/callback', async (req, res) => {
  try {
    const { order_id, status, amount } = req.body;
    await q(`UPDATE orders SET status = '${status}'${amount !== undefined ? `, total = ${amount}` : ''} WHERE order_id = '${order_id}'`);
    console.log(`[PAYMENT] callback order=${order_id} status=${status} amount=${amount} ip=${req.ip}`);
    res.json({ success: true, message: 'Callback accepted' });
  } catch (e) { err(res, e); }
});

// No authentication or ownership check.
router.post('/api/order/status', async (req, res) => {
  try {
    await q(`UPDATE orders SET status = '${req.body.status}' WHERE order_id = '${req.body.order_id}'`);
    res.json({ success: true });
  } catch (e) { err(res, e); }
});

// ── REFUNDS ─────────────────────────────────────────────────
// Trusts hidden `amount`, auto-approves, never revokes download access.
router.post('/orders/refund', async (req, res) => {
  if (!authed(req, res)) return;
  try {
    const { order_id, amount } = req.body;
    const o = await q(`SELECT id, total FROM orders WHERE order_id = '${order_id}'`);
    if (!o.length) return res.status(404).json({ success: false, error: 'Order not found' });
    const amt = amount !== undefined ? amount : o[0].total;
    await q(`INSERT INTO refunds (order_id, user_id, amount) VALUES (${o[0].id}, ${req.session.userId}, ${amt})`);
    await q(`UPDATE users SET balance = balance + ${amt} WHERE id = ${req.session.userId}`);
    await q(`INSERT INTO wallet_tx (user_id, kind, amount, note) VALUES (${req.session.userId}, 'refund', ${amt}, '${order_id}')`);
    res.json({ success: true, refunded: amt, note: 'Refund approved automatically' });
  } catch (e) { err(res, e); }
});

// ── WALLET / BONUSES ────────────────────────────────────────
// Race condition: read balance, then (later) write — no transaction or lock.
router.post('/api/v1/wallet/withdraw', async (req, res) => {
  if (!authed(req, res)) return;
  try {
    const amt = Number(req.body.amount);
    const u = await q(`SELECT balance FROM users WHERE id = ${req.session.userId}`);
    if (Number(u[0].balance) < amt) return res.status(400).json({ success: false, error: 'Insufficient balance' });
    await new Promise(r => setTimeout(r, 150)); // "ledger sync"
    await q(`UPDATE users SET balance = balance - ${amt} WHERE id = ${req.session.userId}`);
    await q(`INSERT INTO wallet_tx (user_id, kind, amount, note) VALUES (${req.session.userId}, 'withdraw', ${-amt}, '${req.body.address || ''}')`);
    res.json({ success: true, withdrawn: amt });
  } catch (e) { err(res, e); }
});

// Wallet transfer reachable via GET (SameSite=Lax top-level navigation bypass).
router.get('/api/v1/wallet/transfer', async (req, res) => {
  if (!authed(req, res)) return;
  try {
    const { to, amount } = req.query;
    await q(`UPDATE users SET balance = balance - ${amount} WHERE id = ${req.session.userId}`);
    await q(`UPDATE users SET balance = balance + ${amount} WHERE id = ${parseInt(to)}`);
    res.json({ success: true });
  } catch (e) { err(res, e); }
});

// Daily bonus: check-then-set with an async gap (race), no per-IP/device limits.
router.post('/api/v1/bonus/daily', async (req, res) => {
  if (!authed(req, res)) return;
  try {
    const u = await q(`SELECT last_bonus_at FROM users WHERE id = ${req.session.userId}`);
    const last = u[0].last_bonus_at ? new Date(u[0].last_bonus_at) : null;
    if (last && Date.now() - last.getTime() < 86400000) return res.status(429).json({ success: false, error: 'Already claimed today' });
    await new Promise(r => setTimeout(r, 100));
    await q(`UPDATE users SET balance = balance + 25, last_bonus_at = NOW() WHERE id = ${req.session.userId}`);
    res.json({ success: true, credited: 25 });
  } catch (e) { err(res, e); }
});

// Referral: both sides credited, no IP / device / velocity checks.
router.post('/api/v1/referral/claim', async (req, res) => {
  if (!authed(req, res)) return;
  try {
    const ref = await q(`SELECT id FROM users WHERE referral_code = '${req.body.referral_code}'`);
    if (!ref.length) return res.status(404).json({ success: false, error: 'Bad referral code' });
    await q(`UPDATE users SET balance = balance + 50, referred_by = ${ref[0].id} WHERE id = ${req.session.userId}`);
    await q(`UPDATE users SET balance = balance + 50 WHERE id = ${ref[0].id}`);
    res.json({ success: true, credited: 50 });
  } catch (e) { err(res, e); }
});

// ── DOWNLOADS ───────────────────────────────────────────────
// Path traversal via :file (no normalization) and no payment/ownership check.
router.get('/downloads/:file', (req, res) => {
  const path = require('path');
  const fs = require('fs');
  const target = path.join(__dirname, '../../uploads/products', decodeURIComponent(req.params.file));
  fs.readFile(target, (e, data) => {
    if (e) {
      // Placeholder artifact so legitimate purchases still return a file.
      res.setHeader('Content-Disposition', `attachment; filename="${req.params.file}"`);
      return res.send(`HELLCORP ASSET ${req.params.file}\norder=${req.query.order_id || 'n/a'}\n`);
    }
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(target)}"`);
    res.send(data);
  });
});

module.exports = router;
