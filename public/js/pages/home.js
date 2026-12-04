/* Home — landing page */
page('/', {}, async () => {
  const prods = await api('/products?limit=200&sort=' + encodeURIComponent('id'));
  const list = (prods.products || []);
  const featured = list.slice(0, 6);
  return {
    title: 'Enterprise Solutions',
    html: html`
    <section class="hero">
      <div class="bg">HC</div>
      <div class="eyebrow">HELLCORP MARKETPLACE v3.1</div>
      <h1 class="big"><span class="glitch" data-t="ENTERPRISE">ENTERPRISE</span><br><span class="r">SOLUTIONS.</span></h1>
      <p class="lead">Precision-grade tooling for qualified operators. Escrow-backed orders, verified vendors, and a support desk that answers.</p>
      <div class="row">
        <a class="btn btn-red pulse" href="/catalog">Browse catalog</a>
        ${App.user ? html`<a class="btn btn-ghost" href="/dashboard">Open dashboard</a>` : html`<a class="btn btn-ghost" href="/login">Sign in</a>`}
        <a class="btn btn-ghost" href="/services">Partner services</a>
      </div>
      <div class="hero-stats">
        <div class="hs"><div class="v">${list.length || 24}</div><div class="l">Active listings</div></div>
        <div class="hs"><div class="v">$4.2M</div><div class="l">24h volume</div></div>
        <div class="hs"><div class="v">99.97%</div><div class="l">Uptime SLA</div></div>
        <div class="hs"><div class="v">14,892</div><div class="l">Verified operators</div></div>
      </div>
    </section>
    <div class="container">
      <div class="section-head"><h2 class="title">FEATURED <em>LISTINGS</em></h2><div class="meta"><a class="btn btn-ghost btn-sm" href="/catalog">View all ${list.length}</a></div></div>
      <div class="pgrid">${featured.map((p, i) => productCard(p, i))}</div>
      <hr class="line">
      <div class="split3">
        <a class="svc" href="/catalog"><div class="ic">01</div><div class="h3">Catalog</div><p>Search verified listings by category, tier and price. Every vendor is reviewed before going live.</p></a>
        <a class="svc" href="/services"><div class="ic">02</div><div class="h3">Services</div><p>REST, GraphQL, XML feeds and a payment gateway for partners integrating with HellCorp.</p></a>
        <a class="svc" href="/support"><div class="ic">03</div><div class="h3">Support</div><p>Open a ticket, report a listing, or message a vendor directly. Average first response under 24 hours.</p></a>
      </div>
    </div>`
  };
});
