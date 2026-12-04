/* HellCorp web client — core runtime.
   - html`` escapes every interpolation unless wrapped in raw(); pages never hand-concatenate markup.
   - Real URLs via the History API (/catalog?category=exploit), not hash routes.
   - Behaviour is wired through data-action / data-form attributes (no inline handlers). */
'use strict';

/* ── templating ─────────────────────────────────────────── */
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = (s) => new Safe(String(s == null ? '' : s));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ESC[c]);
const one = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(one).join('') : esc(v));
function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += one(vals[i]); });
  return new Safe(out);
}

/* ── formatting ─────────────────────────────────────────── */
const money = (n) => {
  const v = Number(n);
  if (!isFinite(v)) return '—';
  return v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
};
const fdate = (d) => {
  if (!d) return '—';
  const t = new Date(String(d).replace(' ', 'T'));
  return isNaN(t) ? String(d) : t.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const stars = (n) => '★'.repeat(Math.max(0, Math.min(5, Math.round(Number(n) || 0)))) + '☆'.repeat(5 - Math.max(0, Math.min(5, Math.round(Number(n) || 0))));
const tierClass = (t) => (t === 'TIER-S' ? '' : t === 'TIER-A' ? 's' : 'b');
const statusBadge = (s) => {
  const v = String(s || '').toLowerCase();
  const c = ['paid', 'completed', 'delivered', 'open', 'approved'].includes(v) ? 'green' : ['pending', 'processing'].includes(v) ? 'yellow' : ['refunded', 'cancelled', 'disputed', 'failed'].includes(v) ? 'red' : 'dim';
  return html`<span class="badge ${c}">${s || 'unknown'}</span>`;
};

/* ── state + api ────────────────────────────────────────── */
const App = { user: null, token: localStorage.getItem('hc_token') || '', cartCount: 0, route: null };

async function api(url, opts = {}) {
  const headers = { Accept: 'application/json' };
  if (App.token) headers.Authorization = 'Bearer ' + App.token;
  const init = { method: opts.method || 'GET', headers, credentials: 'same-origin' };
  if (opts.body instanceof FormData) init.body = opts.body;
  else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  let res;
  try { res = await fetch(url, init); } catch (e) { return { success: false, error: 'Network error — is the lab still starting?', status: 0 }; }
  try { const j = await res.json(); if (j && typeof j === 'object' && j.status === undefined) j.status = res.status; return j; }
  catch (e) { return { success: false, error: 'Unexpected response (HTTP ' + res.status + ')', status: res.status }; }
}

/* ── DOM helpers ────────────────────────────────────────── */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const setHTML = (el, content) => { el.innerHTML = one(content); };

function toast(msg, kind = 'info') {
  const wrap = $('#toasts'); const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg; wrap.appendChild(t);
  setTimeout(() => t.remove(), 4500);
}
function openModal(title, body) {
  setHTML($('#modal'), html`<div class="modal-head"><div class="h3">${title}</div><button class="x" data-action="close-modal" aria-label="Close">✕</button></div><div class="modal-body">${body}</div>`);
  $('#modal-ov').classList.add('open');
}
function closeModal() { $('#modal-ov').classList.remove('open'); }
function showAlert(el, data, okMsg) {
  if (!el) return;
  el.className = 'alert ' + (data && data.success ? 'ok' : 'err');
  el.textContent = '';
  const main = document.createElement('div');
  main.textContent = data && data.success ? (okMsg || data.message || 'Done') : (data && (data.error || data.message)) || 'Request failed';
  el.appendChild(main);
  if (data && data.detail) { const d = document.createElement('small'); d.textContent = data.detail; el.appendChild(d); }
  el.style.display = 'block';
}

/* ── actions (click) and forms (submit) ─────────────────── */
const Actions = {};
const Forms = {};
const act = (name, fn) => { Actions[name] = fn; };
const form = (name, fn) => { Forms[name] = fn; };
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (a && !a.target && !a.hasAttribute('download') && !e.metaKey && !e.ctrlKey && !e.shiftKey && a.origin === location.origin && Router.match(a.pathname)) {
    e.preventDefault(); Router.go(a.pathname + a.search + a.hash); return;
  }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = Actions[el.dataset.action];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const fn = Forms[f.dataset.form];
  if (!fn) return;
  const btn = f.querySelector('button[type=submit]');
  const label = btn && btn.textContent;
  if (btn) { btn.disabled = true; }
  Promise.resolve(fn(f, Object.fromEntries(new FormData(f)))).finally(() => { if (btn) { btn.disabled = false; btn.textContent = label; } });
});
act('close-modal', closeModal);
$('#modal-ov') && $('#modal-ov').addEventListener('click', (e) => { if (e.target.id === 'modal-ov') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

/* ── router ─────────────────────────────────────────────── */
const Router = {
  routes: [],
  add(pattern, opts, handler) {
    const keys = [];
    const rx = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    this.routes.push({ pattern, rx, keys, opts, handler });
  },
  match(path) {
    for (const r of this.routes) { const m = r.rx.exec(path); if (m) return { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) }; }
    return null;
  },
  go(url, replace) { history[replace ? 'replaceState' : 'pushState']({}, '', url); this.resolve(); },
  async resolve() {
    const url = new URL(location.href);
    const found = this.match(url.pathname);
    const view = $('#view');
    if (!found) { return this.render({ title: 'Not found' }, notFound()); }
    const { r, params } = found;
    if (r.opts.auth && !App.user) { return this.go('/login?next=' + encodeURIComponent(url.pathname + url.search), true); }
    if (r.opts.roles && App.user && !r.opts.roles.includes(App.user.role)) { return this.render({ title: 'Access denied' }, denied(r.opts.roles)); }
    App.route = { path: url.pathname, params, query: url.searchParams };
    setHTML(view, html`<div class="loading">LOADING</div>`);
    window.scrollTo(0, 0);
    let out;
    try { out = await r.handler(App.route); } catch (e) { console.error(e); out = { title: 'Error', html: html`<div class="container"><div class="alert err">This page failed to load: ${e.message}</div></div>` }; }
    if (out) this.render(out);
    api('/api/v1/telemetry/beacon', { method: 'POST', body: { e: 'pageview', path: url.pathname + url.search, ref: document.referrer } });
  },
  render(meta, content) {
    const out = content ? { ...meta, html: content } : meta;
    document.title = (out.title ? out.title + ' — ' : '') + 'HELLCORP';
    setHTML($('#view'), out.html);
    renderTopbar();
    if (out.mount) out.mount();
  }
};
window.addEventListener('popstate', () => Router.resolve());
const page = (pattern, opts, handler) => Router.add(pattern, opts || {}, handler);
const nav = (url) => Router.go(url);

const notFound = () => html`<div class="container"><div class="empty"><div class="big">404 — NOT FOUND</div><p>The page you asked for does not exist.</p><p class="mt24"><a class="btn btn-red" href="/catalog">Browse catalog</a></p></div></div>`;
const denied = (roles) => html`<div class="container"><div class="empty"><div class="big">ACCESS DENIED</div><p>This area requires the <strong>${roles.join(' / ')}</strong> role.</p><p class="mt24"><a class="btn btn-ghost" href="/dashboard">Back to dashboard</a></p></div></div>`;

/* ── layout pieces ──────────────────────────────────────── */
const TICKER = ['HELLCORP SYSTEMS — GLOBAL OPS NOMINAL', 'ESCROW SERVICE ACTIVE — ALL ORDERS SETTLE THROUGH MULTISIG', 'NEW LISTINGS ADDED DAILY — CHECK THE CATALOG', 'PGP VERIFICATION REQUIRED FOR TIER-S LISTINGS', 'NODES: 14,892 ACTIVE — UPTIME 99.97%', 'SUPPORT DESK ONLINE 24/7'];
function renderTicker() {
  const items = TICKER.concat(TICKER).map((t) => `<span class="ticker-item">⬛ ${esc(t)}</span>`).join('');
  $('#ticker').innerHTML = `<div class="ticker-inner">${items}</div>`;
}
function renderTopbar() {
  const u = App.user; const p = location.pathname;
  const on = (prefix) => (prefix === '/' ? p === '/' : p === prefix || p.startsWith(prefix + '/')) ? ' on' : '';
  const links = [['/catalog', 'Catalog'], ['/services', 'Services']];
  if (u) links.push(['/dashboard', 'Dashboard']);
  if (u && u.role === 'seller') links.push(['/seller', 'Seller']);
  const adminLink = u && u.role === 'admin' ? html`<a class="toplink danger${on('/admin')}" href="/admin">Admin</a>` : '';
  const right = u
    ? html`<a class="cart-btn" href="/cart" aria-label="Cart">Cart <span class="cart-count" id="cart-count">${App.cartCount}</span></a>
           <div class="user-chip"><span class="dot"></span><a href="/profile"><strong>${u.username}</strong></a><span class="role">${u.role}</span><button class="btn btn-ghost btn-sm" data-action="logout">Sign out</button></div>`
    : html`<a class="cart-btn" href="/cart" aria-label="Cart">Cart <span class="cart-count" id="cart-count">${App.cartCount}</span></a><a class="btn btn-red btn-sm" href="/login">Sign in</a>`;
  setHTML($('#topbar'), html`
    <a class="brand" href="/"><span class="wm">HELL<em>CORP</em></span><small>ENTERPRISE SOLUTIONS</small></a>
    <button class="nav-toggle" data-action="toggle-nav" aria-label="Menu">☰</button>
    <div class="toplinks" id="toplinks">${links.map(([href, label]) => html`<a class="toplink${on(href)}" href="${href}">${label}</a>`)}${adminLink}</div>
    <div class="top-right">${right}</div>`);
}
function renderFooter() {
  setHTML($('#footer'), html`
    <div><div class="brand"><span class="wm">HELL<em>CORP</em></span></div><small>Encrypted · Verified · Escrowed</small></div>
    <nav><a href="/catalog">Catalog</a><a href="/services">Services</a><a href="/support">Support</a><a href="/pages?page=about.shtml">About</a><a href="/pages?page=tos.shtml">Terms</a></nav>
    <small>© 2026 HELLCORP — ALL RIGHTS RESERVED · v3.1.4</small>`);
}
act('toggle-nav', () => $('#toplinks').classList.toggle('open'));

/* account area wrapper (sidebar) */
function accountShell(active, inner, counts = {}) {
  const u = App.user || {};
  const items = [['/dashboard', '▣', 'Dashboard'], ['/orders', '≡', 'Orders & wallet'], ['/messages', '✉', 'Messages', counts.unread], ['/support', '?', 'Support', counts.tickets], ['/profile', '◉', 'Profile']];
  const biz = [];
  if (u.role === 'seller' || u.role === 'admin') biz.push(['/seller', '⚑', 'Seller portal']);
  if (u.role === 'admin') biz.push(['/admin', '⚙', 'Admin console']);
  const link = ([href, ico, label, n]) => html`<a class="side-item${active === href ? ' on' : ''}" href="${href}"><span class="ico">${ico}</span>${label}${n ? html`<span class="count">${n}</span>` : ''}</a>`;
  return html`<div class="layout"><aside class="side">
    <div class="side-sec"><div class="side-label">Account</div>${items.map(link)}</div>
    ${biz.length ? html`<div class="side-sec"><div class="side-label">Business</div>${biz.map(link)}</div>` : ''}
    <div class="side-sec"><div class="side-label">Shop</div>${[['/catalog', '▪', 'Catalog'], ['/cart', '▤', 'Cart'], ['/services', '⚡', 'Services']].map(link)}</div>
  </aside><div class="main">${inner}</div></div>`;
}
const head = (title, meta) => html`<div class="section-head"><h1 class="title">${title}</h1>${meta ? html`<div class="meta">${meta}</div>` : ''}</div>`;

/* ── session / cart / auth actions ──────────────────────── */
async function loadSession() {
  const r = await api('/api/v1/auth/me');
  App.user = r && r.success ? r.user : null;
  if (!App.user) { App.token = ''; localStorage.removeItem('hc_token'); }
}
async function refreshCart() {
  const r = await api('/api/v1/cart');
  App.cartCount = r && r.success ? (r.rows || []).filter((x) => Number(x.quantity) !== 0).length : 0;
  const el = $('#cart-count'); if (el) el.textContent = App.cartCount;
}
function setSession(user, token) {
  App.user = user; if (token) { App.token = token; localStorage.setItem('hc_token', token); }
}
function safeNext(raw) { return typeof raw === 'string' && /^\/(?![\/\\])/.test(raw) ? raw : '/dashboard'; }
act('logout', async () => { await api('/logout'); App.user = null; App.token = ''; localStorage.removeItem('hc_token'); App.cartCount = 0; toast('Signed out', 'ok'); nav('/'); });

/* ── ambient behaviour: consent banner, heartbeat ───────── */
function consent() {
  if (document.cookie.split('; ').some((c) => c.startsWith('cookie_consent='))) return;
  const b = document.createElement('div'); b.className = 'consent';
  b.innerHTML = '<span>We use cookies for analytics and session continuity.</span><button class="btn btn-red btn-sm" id="cc-ok">Accept</button>';
  document.body.appendChild(b);
  $('#cc-ok').onclick = () => { document.cookie = 'cookie_consent=1; path=/; max-age=31536000; SameSite=Lax'; b.remove(); api('/api/v1/telemetry/beacon', { method: 'POST', body: { e: 'consent', v: 1 } }); };
}
setInterval(() => { if (App.user && document.visibilityState === 'visible') api('/api/v1/session/heartbeat'); }, 60000);

/* ── boot (called by app.js after pages register) ───────── */
async function boot() {
  renderTicker(); renderTopbar(); renderFooter();
  await loadSession(); await refreshCart();
  renderTopbar();
  await Router.resolve();
  consent();
}
