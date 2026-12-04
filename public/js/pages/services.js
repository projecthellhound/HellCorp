/* Services hub + API reference */
page('/services', {}, async () => ({
  title: 'Services',
  html: html`<div class="container">
    <div class="eyebrow">PARTNERS & DEVELOPERS</div>
    <h1 class="title" style="font-size:84px">HELLCORP <em>SERVICES</em></h1>
    <p class="lead mt16 mb32">Integrate with the marketplace using our public interfaces, or reach the people behind it.</p>
    <div class="split3">
      <a class="svc" href="/api-docs"><div class="ic">REST</div><div class="h3">REST API</div><p>JSON endpoints for listings, orders and your profile. Cookie or bearer-token authentication.</p><span class="btn btn-ghost btn-sm">Read the docs</span></a>
      <a class="svc" href="/graphql"><div class="ic">GQL</div><div class="h3">GraphQL explorer</div><p>Query listings and users with a single request. Interactive explorer included.</p><span class="btn btn-ghost btn-sm">Open explorer</span></a>
      <a class="svc" href="/xml/products"><div class="ic">XML</div><div class="h3">Partner product feed</div><p>Full catalog as XML for aggregators and reseller partners.</p><span class="btn btn-ghost btn-sm">Open feed</span></a>
      <a class="svc" href="/services/payment?wsdl"><div class="ic">SOAP</div><div class="h3">Payment gateway</div><p>SOAP payment service for merchant integrations. WSDL available.</p><span class="btn btn-ghost btn-sm">View WSDL</span></a>
      <a class="svc" href="/support"><div class="ic">24/7</div><div class="h3">Support desk</div><p>Tickets, listing reports and vendor messaging, answered round the clock.</p><span class="btn btn-ghost btn-sm">Get help</span></a>
      <a class="svc" href="/login?tab=sso"><div class="ic">SSO</div><div class="h3">Staff & partner sign-in</div><p>Directory single sign-on for HellCorp staff and vendor teams.</p><span class="btn btn-ghost btn-sm">Sign in with SSO</span></a>
    </div>
    <hr class="line">
    <div class="section-head"><h2 class="title">PARTNER <em>PORTAL</em></h2><div class="meta">XML partner accounts</div></div>
    <div class="panel" style="max-width:720px"><p class="muted mb24">Registered partners sign in here to manage their feed credentials.</p><div class="alert" id="pt-msg" style="display:none"></div>
      <form data-form="partner"><div class="field"><label>Partner username</label><input class="input" name="username" required></div><div class="field"><label>Partner password</label><input class="input" type="password" name="password" required></div><button class="btn btn-red" type="submit">Partner sign in</button></form></div>
  </div>`
}));
form('partner', async (f, v) => { const r = await api('/xml/partner-login', { method: 'POST', body: { username: v.username, password: v.password } }); showAlert($('#pt-msg'), r, r.message || 'Partner authenticated.'); });

const EP = [
  ['get', '/products', 'List listings. Params: search, category, sort, page, limit.'],
  ['get', '/api/v1/products', 'Public product list (JSON).'],
  ['get', '/api/v1/products/:id', 'One listing by numeric ID or listing code (HC-001).'],
  ['get', '/api/v1/reviews/:productId', 'Reviews for a listing.'],
  ['post', '/api/v1/reviews', 'Post a review. Auth required.'],
  ['post', '/login', 'Sign in with username and password. Returns a session cookie and token.'],
  ['post', '/register', 'Create an account.'],
  ['get', '/api/v1/auth/me', 'Current session.'],
  ['get', '/api/v1/cart', 'Cart contents and totals.'],
  ['post', '/api/v1/cart/add', 'Add a listing to the cart.'],
  ['post', '/checkout/confirm', 'Create an order from the cart. Auth required.'],
  ['get', '/api/v1/orders', 'Your orders. Auth required.'],
  ['get', '/api/v1/profile', 'Your profile. Auth required.'],
  ['put', '/api/v1/profile', 'Update your profile. Auth required.'],
  ['get', '/messages/inbox', 'Private messages. Auth required.'],
  ['post', '/messages/send', 'Send a private message. Auth required.'],
  ['get', '/export/orders.csv', 'CSV export of your orders. Auth required.'],
  ['get', '/xml/products', 'Partner XML feed.']
];
page('/api-docs', {}, async () => ({
  title: 'API reference',
  html: html`<div class="container">
    <div class="eyebrow">DEVELOPERS</div><h1 class="title" style="font-size:84px">API <em>REFERENCE</em></h1>
    <p class="lead mt16 mb32">Base URL: <code>${location.origin}</code>. Send <code>Content-Type: application/json</code> for request bodies. Authenticated endpoints accept the session cookie or <code>Authorization: Bearer &lt;token&gt;</code>.</p>
    <div class="code mb32"><span class="c"># example</span>
<span class="k">curl</span> ${location.origin}/api/v1/products/1
<span class="k">curl</span> -X POST ${location.origin}/login -H 'Content-Type: application/json' \\
  -d '{"username":"you","password":"••••••••"}'</div>
    <div class="list">${EP.map(([m, p, d]) => html`<div class="endpoint"><span class="m ${m}">${m.toUpperCase()}</span><div><code>${p}</code><small>${d}</small></div></div>`)}</div>
  </div>`
}));
