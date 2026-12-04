/* Catalog + product detail */
const CATEGORIES = [['exploit', '⚡', 'Exploits'], ['malware', '☣', 'Malware'], ['botnet', '⌖', 'Botnets'], ['credential', '⚿', 'Credentials'], ['tool', '⚙', 'Tools']];
const SORTS = [['id', 'Newest listings'], ['price ASC', 'Price: low to high'], ['price DESC', 'Price: high to low'], ['name ASC', 'Name: A to Z']];
const PAGE_SIZE = 12;

function productCard(p, i = 0) {
  return html`<article class="card" style="animation-delay:${Math.min(i, 12) * 30}ms">
    <div class="num">${String(i + 1).padStart(2, '0')}</div>
    <span class="tag ${tierClass(p.tier)}">${p.tier}</span>
    <div class="cat">${p.category} · ${p.product_id}</div>
    <h3 class="name"><a href="/catalog/${p.id}">${p.name}</a></h3>
    <p class="desc">${p.description}</p>
    <div class="foot"><div class="price"><em>$</em>${money(p.price)}</div>
      <div class="row" style="gap:8px"><a class="btn btn-ghost btn-sm" href="/catalog/${p.id}">View</a>
      <button class="btn btn-red btn-sm" data-action="add-cart" data-id="${p.id}" data-price="${p.price}">Add</button></div></div>
  </article>`;
}

page('/catalog', {}, async ({ query }) => {
  const search = query.get('search') || '', category = query.get('category') || '', sort = query.get('sort') || 'id';
  const pg = Math.max(1, parseInt(query.get('page')) || 1);
  const qs = new URLSearchParams({ search, category, sort, page: pg, limit: PAGE_SIZE });
  const [res, all] = await Promise.all([api('/products?' + qs), api('/products?limit=200')]);
  const counts = {}; (all.products || []).forEach((p) => { counts[p.category] = (counts[p.category] || 0) + 1; });
  const total = (all.products || []).length;
  const items = res.products || [];
  const url = (over) => '/catalog?' + new URLSearchParams(Object.fromEntries(Object.entries({ search, category, sort, page: pg, ...over }).filter(([k, v]) => v !== '' && !(k === 'page' && Number(v) === 1) && !(k === 'sort' && v === 'id')))).toString();
  return {
    title: 'Catalog',
    html: html`<div class="layout">
      <aside class="side">
        <div class="side-sec"><div class="side-label">Categories</div>
          <a class="side-item${category ? '' : ' on'}" href="${url({ category: '', page: 1 })}"><span class="ico">▪</span>All listings<span class="count">${total}</span></a>
          ${CATEGORIES.map(([k, ico, label]) => html`<a class="side-item${category === k ? ' on' : ''}" href="${url({ category: k, page: 1 })}"><span class="ico">${ico}</span>${label}<span class="count">${counts[k] || 0}</span></a>`)}
        </div>
        <div class="side-sec"><div class="side-label">Tiers</div><div style="padding:0 28px;font-size:15px;color:var(--off);line-height:2"><span class="badge red">TIER-S</span> verified, escrow only<br><span class="badge yellow">TIER-A</span> verified<br><span class="badge dim">TIER-B</span> standard</div></div>
      </aside>
      <div class="main">
        <div class="section-head"><h1 class="title">${category ? CATEGORIES.find((c) => c[0] === category)?.[2] || category : 'FULL'} <em>CATALOG</em></h1>
          <div class="meta">${search ? html`Results for “${search}”<br>` : ''}${items.length} shown${items.length === PAGE_SIZE ? ' · more on next page' : ''}</div></div>
        <form class="searchbar" data-form="catalog-search" role="search">
          <input class="input" name="search" value="${search}" placeholder="Search listings by name or description…" aria-label="Search">
          <input type="hidden" name="category" value="${category}">
          <select class="select" name="sort" style="max-width:260px;border-right:none" aria-label="Sort">${SORTS.map(([v, l]) => html`<option value="${v}" ${sort === v ? raw('selected') : ''}>${l}</option>`)}</select>
          <button class="btn btn-red" type="submit">Search</button>
        </form>
        ${res.success === false ? html`<div class="alert err">${res.error}<small>${res.detail || ''}</small></div>` : ''}
        ${items.length ? html`<div class="pgrid">${items.map((p, i) => productCard(p, i))}</div>` : html`<div class="empty"><div class="big">NO RESULTS</div><p>Nothing matched your filters. Try a broader search.</p></div>`}
        <div class="pager">${pg > 1 ? html`<a class="btn btn-ghost btn-sm" href="${url({ page: pg - 1 })}">← Previous</a>` : ''}<span>Page ${pg}</span>${items.length === PAGE_SIZE ? html`<a class="btn btn-ghost btn-sm" href="${url({ page: pg + 1 })}">Next →</a>` : ''}</div>
      </div></div>`
  };
});
form('catalog-search', (f, v) => {
  const q = new URLSearchParams(); ['search', 'category', 'sort'].forEach((k) => { if (v[k] && !(k === 'sort' && v[k] === 'id')) q.set(k, v[k]); });
  nav('/catalog' + (q.toString() ? '?' + q : ''));
});

act('add-cart', async (el) => {
  el.disabled = true;
  const r = await api('/api/v1/cart/add', { method: 'POST', body: { product_id: Number(el.dataset.id), quantity: Number(el.dataset.qty || 1), price: Number(el.dataset.price) } });
  el.disabled = false;
  if (r.success) { toast('Added to cart', 'ok'); refreshCart(); } else toast(r.error || 'Could not add to cart', 'err');
});

const parseSpecs = (s) => { try { return typeof s === 'string' ? JSON.parse(s) : s || {}; } catch (e) { return {}; } };

page('/catalog/:id', {}, async ({ params }) => {
  const [pr, rv] = await Promise.all([api('/api/v1/products/' + encodeURIComponent(params.id)), api('/api/v1/reviews/' + encodeURIComponent(params.id))]);
  if (!pr.success) return { title: 'Not found', html: html`<div class="container"><div class="empty"><div class="big">LISTING NOT FOUND</div><p>${pr.error}</p><p class="mt24"><a class="btn btn-red" href="/catalog">Back to catalog</a></p></div></div>` };
  const p = pr.data; const specs = parseSpecs(p.specs); const reviews = rv.reviews || [];
  const avg = reviews.length ? reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviews.length : 0;
  return {
    title: p.name,
    html: html`<div class="container">
      <div class="crumbs"><a href="/catalog">Catalog</a> / <a href="/catalog?category=${p.category}">${p.category}</a> / ${p.product_id}</div>
      <div class="split" style="grid-template-columns:1.4fr 1fr;align-items:start">
        <div>
          <span class="tag badge ${p.tier === 'TIER-S' ? 'red' : p.tier === 'TIER-A' ? 'yellow' : 'dim'}">${p.tier}</span>
          <h1 class="title mt16">${p.name}</h1>
          <p class="lead mt16" style="max-width:none">${p.description}</p>
          <div class="specs">${Object.entries(specs).map(([k, v]) => html`<div class="spec"><div class="l">${k}</div><div class="v">${typeof v === 'object' ? JSON.stringify(v) : v}</div></div>`)}</div>
        </div>
        <div class="panel">
          <div class="price" style="font-size:64px"><em style="font-size:32px">$</em>${money(p.price)}</div>
          <div class="muted sm mt8 mb24">${reviews.length ? html`<span class="stars">${stars(avg)}</span> ${avg.toFixed(1)} · ${reviews.length} review${reviews.length > 1 ? 's' : ''}` : 'No reviews yet'}</div>
          <button class="btn btn-red btn-block pulse" data-action="add-cart" data-id="${p.id}" data-price="${p.price}">Add to cart</button>
          <div class="row mt16"><button class="btn btn-ghost grow" data-action="contact-seller" data-seller="${p.seller_id}" data-name="${p.name}">Contact vendor</button><a class="btn btn-ghost grow" href="/support?tab=report&product=${p.id}">Report listing</a></div>
          <button class="btn btn-ghost btn-block mt16" data-action="price-match" data-id="${p.id}" data-price="${p.price}">Request price match</button>
          <dl class="kv mt24"><dt>Listing ID</dt><dd>${p.product_id}</dd><dt>Category</dt><dd>${p.category}</dd><dt>Vendor</dt><dd>#${p.seller_id}</dd><dt>Listed</dt><dd>${fdate(p.created_at)}</dd></dl>
        </div>
      </div>
      <hr class="line">
      <div class="section-head"><h2 class="title">BUYER <em>REVIEWS</em></h2><div class="meta">${reviews.length} total</div></div>
      <div class="split" style="grid-template-columns:1.4fr 1fr;align-items:start">
        <div class="list" id="reviews">${reviews.length ? reviews.map((r) => html`<div class="list-item"><div><div class="stars">${stars(r.rating)}</div><div class="t mt8">${r.title || '(no title)'}</div><div class="s">${r.comment}</div></div><div class="s right nowrap">${r.username}<br>${fdate(r.createdAt)}</div></div>`) : html`<div class="empty">Be the first to review this listing.</div>`}</div>
        <div class="panel"><div class="panel-head"><div class="h3">Write a review</div></div>
          ${App.user ? html`<div class="alert" id="rv-msg" style="display:none"></div>
          <form data-form="review"><input type="hidden" name="productId" value="${p.id}">
            <div class="field"><label>Rating</label><select class="select" name="rating"><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Average</option><option value="2">2 — Poor</option><option value="1">1 — Bad</option></select></div>
            <div class="field"><label>Title</label><input class="input" name="title" maxlength="120" required></div>
            <div class="field"><label>Review</label><textarea class="textarea" name="comment" required></textarea></div>
            <button class="btn btn-red btn-block" type="submit">Post review</button></form>`
          : html`<p class="muted">Sign in to review this listing.</p><a class="btn btn-red mt16" href="/login?next=${'/catalog/' + p.id}">Sign in</a>`}
        </div>
      </div></div>`
  };
});
form('review', async (f, v) => {
  const r = await api('/api/v1/reviews', { method: 'POST', body: { productId: v.productId, rating: Number(v.rating), title: v.title, comment: v.comment } });
  showAlert($('#rv-msg'), r, 'Review posted.');
  if (r.success) Router.resolve();
});
act('contact-seller', (el) => {
  if (!App.user) return nav('/login?next=' + encodeURIComponent(location.pathname));
  openModal('Contact vendor', html`<div class="alert" id="cs-msg" style="display:none"></div>
    <form data-form="contact-seller"><input type="hidden" name="seller_id" value="${el.dataset.seller}">
      <div class="field"><label>Your email</label><input class="input" name="from_email" type="text" value="${App.user.email || ''}" required></div>
      <div class="field"><label>Subject</label><input class="input" name="subject" value="Question about ${el.dataset.name}" required></div>
      <div class="field"><label>Message</label><textarea class="textarea" name="message" required></textarea></div>
      <button class="btn btn-red btn-block" type="submit">Send message</button></form>`);
});
form('contact-seller', async (f, v) => {
  const r = await api('/contact-seller', { method: 'POST', body: { seller_id: v.seller_id, subject: v.subject, message: v.message, from_email: v.from_email } });
  showAlert($('#cs-msg'), r, 'Message sent to the vendor.');
});

act('price-match', (el) => {
  if (!App.user) return nav('/login?next=' + encodeURIComponent(location.pathname));
  openModal('Request a price match', html`<p class="muted mb24">Found this listing cheaper elsewhere? Tell us where and our pricing team will review it.</p>
    <div class="alert" id="pm-msg" style="display:none"></div>
    <form data-form="price-match"><input type="hidden" name="product_id" value="${el.dataset.id}">
      <div class="field"><label>Price you found</label><input class="input" name="requested_price" type="number" step="0.01" min="0" max="${el.dataset.price}" required></div>
      <div class="field"><label>Where / details</label><textarea class="textarea" name="justification" placeholder="e.g. link or vendor name" required></textarea></div>
      <button class="btn btn-red btn-block" type="submit">Submit request</button></form>`);
});
form('price-match', async (f, v) => {
  const r = await api('/api/v1/price-match', { method: 'POST', body: { product_id: Number(v.product_id), requested_price: Number(v.requested_price), justification: v.justification } });
  showAlert($('#pm-msg'), r, r.approved ? r.message : r.message);
  if (r.success) { toast(r.approved ? 'Price match applied to your cart' : 'Request submitted for review', r.approved ? 'ok' : 'info'); refreshCart(); if (r.approved) setTimeout(closeModal, 1200); }
});
