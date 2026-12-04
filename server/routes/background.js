// Ambient endpoints: telemetry, polling, config, SEO. Mostly noise and decoys.
const express = require('express');
const router = express.Router();
const start = Date.now();
const wobble = (base, pct) => +(base * (1 + (Math.random() - 0.5) * pct)).toFixed(2);

router.post('/api/v1/telemetry/beacon', (req, res) => res.status(204).end());
router.post('/collect', (req, res) => res.status(204).end());
router.get('/collect', (req, res) => res.status(204).end());
router.get('/pixel.gif', (req, res) => {
  res.type('gif').send(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
});
router.get('/api/v1/session/heartbeat', (req, res) => res.json({ ok: true, ts: Date.now(), authenticated: !!req.session?.userId }));
router.get('/api/v1/notifications/poll', (req, res) => {
  const n = Math.random() < 0.3 ? 1 : 0;
  res.json({ count: n, items: n ? [{ id: Date.now(), type: 'system', text: 'Escrow queue updated' }] : [], next_poll_ms: 20000 });
});
router.get('/api/v1/rates', (req, res) => res.json({ base: 'USD', rates: { BTC: wobble(0.0000161, 0.02), XMR: wobble(0.0061, 0.03), ETH: wobble(0.00031, 0.02), USDT: 1 }, ts: Date.now() }));
router.get('/api/v1/stats/live', (req, res) => res.json({ operators_online: Math.floor(wobble(289, 0.1)), tx_24h: Math.floor(wobble(3420, 0.03)), nodes: 14892 }));
router.get('/api/v1/health', (req, res) => res.json({ status: 'ok', uptime_s: Math.floor((Date.now() - start) / 1000), version: '3.1.4-dev' }));
router.get('/api/v1/config/flags', (req, res) => res.json({
  flags: { new_checkout_ui: false, escrow_v2: true, wishlist: true, debug_panel: false, beta_graphql_explorer: true, dark_pool: false },
  experiment: req.cookies?.ab_bucket || 'control'
}));

// Decoys: look juicy, are not vulnerable.
router.get('/api/internal/metrics', (req, res) => res.status(403).json({ error: 'forbidden', hint: 'internal network only' }));
router.get('/api/internal/users/export', (req, res) => res.status(401).json({ error: 'service token required' }));
router.get('/api/v2/orders', (req, res) => res.status(410).json({ error: 'v2 was retired, use /api/v1' }));

router.get('/manifest.json', (req, res) => res.json({ name: 'HellCorp', short_name: 'HC', start_url: '/', display: 'standalone', background_color: '#050505', theme_color: '#ff1a1a' }));
router.get('/sw.js', (req, res) => res.type('js').send("self.addEventListener('fetch',()=>{});"));
router.get('/sitemap.xml', (req, res) => res.type('xml').send('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>/</loc></url><url><loc>/pages?page=about.shtml</loc></url></urlset>'));

module.exports = router;
