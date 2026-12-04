// Realism layer: the cookie jar, headers and ambient noise a production storefront has.
// Most of these are decoys — hunters have to work out which ones matter.
const crypto = require('crypto');
const hex = (n) => crypto.randomBytes(n).toString('hex');
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const YEAR = 365 * 24 * 3600 * 1000;

module.exports = function realism() {
  return (req, res, next) => {
    const c = req.cookies || {};
    const set = (n, v, o = {}) => res.cookie(n, v, { path: '/', sameSite: 'lax', ...o });

    // Analytics-style identifiers (readable by JS, as on real sites)
    if (!c._hc_uid) set('_hc_uid', `${hex(4)}-${hex(2)}-${hex(2)}-${hex(2)}-${hex(6)}`, { maxAge: YEAR });
    if (!c._ga) set('_ga', `GA1.2.${Math.floor(Math.random() * 1e9)}.${Math.floor(Date.now() / 1000)}`, { maxAge: 2 * YEAR });
    if (!c._gid) set('_gid', `GA1.2.${Math.floor(Math.random() * 1e9)}.${Math.floor(Date.now() / 1000)}`, { maxAge: 24 * 3600 * 1000 });
    // Experiment / preference cookies
    if (!c.ab_bucket) set('ab_bucket', pick(['control', 'variant_a', 'variant_b']), { maxAge: 30 * 24 * 3600 * 1000 });
    if (!c.locale) set('locale', 'en-US', { maxAge: YEAR });
    if (!c.theme) set('theme', 'dark', { maxAge: YEAR });
    // CDN / bot-management lookalikes
    if (!c.__cf_bm) set('__cf_bm', `${hex(16)}-${Math.floor(Date.now() / 1000)}-1.0-${hex(24)}`, { httpOnly: true, maxAge: 1800 * 1000 });
    // CSRF-looking token. Present on every page, never validated server-side.
    if (!c.csrf_token) set('csrf_token', hex(16), { httpOnly: false });

    res.setHeader('Server', 'nginx/1.22.1');
    res.setHeader('Via', '1.1 edge-fra-3');
    res.setHeader('X-Request-ID', hex(8));
    res.setHeader('X-Cache', pick(['HIT', 'MISS', 'HIT']));
    res.setHeader('Vary', 'Accept-Encoding, Cookie');
    next();
  };
};
