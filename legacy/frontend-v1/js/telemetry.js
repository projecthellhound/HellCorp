// Ambient client behaviour: consent banner, analytics beacons, polling.
(function () {
  const hasCookie = (n) => document.cookie.split('; ').some((c) => c.startsWith(n + '='));
  const post = (u, d) => { try { navigator.sendBeacon(u, JSON.stringify(d)); } catch (e) {} };
  const get = (u) => fetch(u, { credentials: 'same-origin' }).catch(() => {});

  function banner() {
    if (hasCookie('cookie_consent')) return;
    const b = document.createElement('div');
    b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:900;background:var(--slab);border-top:1px solid var(--edge);padding:12px 24px;display:flex;gap:16px;align-items:center;justify-content:space-between;font-family:var(--mono);font-size:11px;color:var(--off)';
    b.innerHTML = '<span>We use cookies for analytics and session continuity.</span><button class="btn btn-sm" id="cc-ok">ACCEPT</button>';
    document.body.appendChild(b);
    b.querySelector('#cc-ok').onclick = () => {
      document.cookie = 'cookie_consent=1; path=/; max-age=31536000; SameSite=Lax';
      b.remove();
      post('/api/v1/telemetry/beacon', { e: 'consent', v: 1 });
    };
  }

  function pageview() {
    post('/api/v1/telemetry/beacon', { e: 'pageview', path: location.hash || '/', ref: document.referrer, uid: (document.cookie.match(/_hc_uid=([^;]+)/) || [])[1] });
    get('/pixel.gif?r=' + Math.random().toString(36).slice(2));
  }

  window.addEventListener('load', () => {
    banner();
    get('/api/v1/config/flags');
    get('/api/v1/rates');
    pageview();
    if (performance && performance.timing) {
      const t = performance.timing;
      setTimeout(() => post('/collect', { e: 'perf', ttfb: t.responseStart - t.requestStart, load: t.loadEventEnd - t.navigationStart }), 1500);
    }
    get('/manifest.json');
  });
  window.addEventListener('hashchange', pageview);
  setInterval(() => get('/api/v1/session/heartbeat'), 30000);
  setInterval(() => get('/api/v1/notifications/poll'), 20000);
  setInterval(() => get('/api/v1/rates'), 45000);
  setInterval(() => get('/api/v1/stats/live'), 60000);
})();
