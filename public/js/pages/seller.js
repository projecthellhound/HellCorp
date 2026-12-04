/* Seller portal */
const SELLER_TABS = [['inventory', 'Inventory'], ['sales', 'Sales'], ['templates', 'Email templates'], ['tools', 'Delivery tools'], ['notes', 'Listing notes'], ['store', 'Store profile']];
const DEFAULT_TPL = 'Hi {{ buyer_name }},\n\nThanks for ordering {{ product_name }}.\nYour order reference is {{ order_id }}.\n\n— HellCorp vendor team';

page('/seller', { auth: true, roles: ['seller', 'admin'] }, async ({ query }) => {
  const tab = query.get('tab') || 'inventory';
  let body = '';
  if (tab === 'inventory') {
    const r = await api('/seller/inventory'); const items = r.products || [];
    body = html`${r.success === false ? html`<div class="alert err">${r.error}</div>` : ''}${items.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>ID</th><th>Listing</th><th>Category</th><th>Tier</th><th class="right">Price</th><th>Visible</th></tr></thead><tbody>${items.map((p) => html`<tr><td>${p.product_id}</td><td><a href="/catalog/${p.id}">${p.name}</a></td><td>${p.category}</td><td>${p.tier}</td><td class="num">$${money(p.price)}</td><td>${p.is_hidden ? statusBadge('hidden') : statusBadge('live')}</td></tr>`)}</tbody></table></div>` : html`<div class="empty"><div class="big">NO LISTINGS</div><p>You have no active listings.</p></div>`}`;
  } else if (tab === 'sales') {
    const f = query.get('filter') || '', from = query.get('from') || '', to = query.get('to') || '';
    const r = await api('/seller/sales?' + new URLSearchParams({ filter: f, from, to }));
    const rows = r.sales || [];
    body = html`<form class="row mb24" method="get" action="/seller" data-form="sales-filter"><input type="hidden" name="tab" value="sales">
      <input class="input" name="filter" value="${f}" placeholder="Product or order ID" style="max-width:320px"><input class="input" type="text" name="from" value="${from}" placeholder="From (YYYY-MM-DD)" style="max-width:240px"><input class="input" name="to" value="${to}" placeholder="To (YYYY-MM-DD)" style="max-width:240px"><button class="btn btn-red" type="submit">Filter</button></form>
      ${r.success === false ? html`<div class="alert err">${r.error}</div>` : ''}${rows.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>Product</th><th>Buyer</th><th>Qty</th><th>Status</th><th>Date</th><th class="right">Price</th></tr></thead><tbody>${rows.map((s) => html`<tr><td>${s.order_id}</td><td>${s.product_name}</td><td>${s.buyer}</td><td>${s.quantity}</td><td>${statusBadge(s.status)}</td><td>${fdate(s.created_at)}</td><td class="num">$${money(s.item_price)}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">No sales match.</div>`}`;
  } else if (tab === 'templates') {
    const r = await api('/seller/templates'); const t = r.templates || [];
    body = html`<div class="split" style="align-items:start"><div class="panel"><div class="panel-head"><div class="h3">Order email template</div></div>
      <p class="muted mb24">Sent to buyers after purchase. Variables: <code>{{ buyer_name }}</code>, <code>{{ product_name }}</code>, <code>{{ order_id }}</code>.</p>
      <form data-form="template"><div class="field"><label>Template name</label><input class="input" name="name" placeholder="order-confirmation"></div><div class="field"><label>Template body</label><textarea class="textarea" name="template" style="min-height:240px">${DEFAULT_TPL}</textarea></div><button class="btn btn-red" type="submit">Preview & save</button></form></div>
      <div><div class="panel"><div class="panel-head"><div class="h3">Preview</div></div><div class="code" id="tpl-out" style="min-height:120px">Submit the form to render a preview.</div></div>
      <div class="panel"><div class="panel-head"><div class="h3">Saved templates</div></div>${t.length ? html`<div class="list">${t.map((x) => html`<div class="list-item click" data-action="tpl-preview" data-id="${x.id}"><div><div class="t">${x.template_name}</div><div class="s">${fdate(x.created_at)}</div></div><span class="badge dim">Preview</span></div>`)}</div>` : html`<div class="empty">No saved templates.</div>`}</div></div></div>`;
  } else if (tab === 'tools') {
    body = html`<div class="split" style="align-items:start"><div class="panel"><div class="panel-head"><div class="h3">Delivery webhook check</div></div>
      <p class="muted mb24">Verify that your fulfilment server is reachable from HellCorp before enabling automatic delivery.</p>
      <form data-form="ping"><div class="field"><label>Hostname or IP</label><input class="input" name="host" placeholder="fulfil.example.com" required></div><button class="btn btn-red" type="submit">Run check</button></form>
      <div class="code mt24" id="ping-out" style="min-height:120px">Results appear here.</div></div>
      <div class="panel"><div class="panel-head"><div class="h3">Sample file analyser</div></div>
      <p class="muted mb24">Upload a sample of your product. We extract readable strings so buyers can preview contents.</p>
      <form data-form="upload"><div class="field"><label>Sample file</label><input class="input" type="file" name="sample" required></div><button class="btn btn-red" type="submit">Analyse</button></form>
      <div class="code mt24" id="up-out" style="min-height:120px">Results appear here.</div></div></div>`;
  } else if (tab === 'notes') {
    body = html`<div class="panel" style="max-width:820px"><div class="panel-head"><div class="h3">Private listing note</div></div><div class="alert" id="sn-msg" style="display:none"></div>
      <form data-form="note"><div class="field"><label>Listing ID (database ID)</label><input class="input" name="product_id" type="number" required></div><div class="field"><label>Note</label><textarea class="textarea" name="note" required></textarea></div><button class="btn btn-red" type="submit">Save note</button></form></div>`;
  } else {
    const me = await api('/api/v1/profile'); const u = me.user || {};
    body = html`<div class="panel" style="max-width:820px"><div class="panel-head"><div class="h3">Store profile</div></div><div class="alert" id="sp2-msg" style="display:none"></div>
      <form data-form="store"><div class="field"><label>Store name</label><input class="input" name="nickname" value="${u.nickname || ''}"></div><div class="field"><label>About your store</label><textarea class="textarea" name="bio">${u.bio || ''}</textarea></div><div class="field"><label>Business address</label><input class="input" name="address" value="${u.address || ''}"></div><button class="btn btn-red" type="submit">Save profile</button></form></div>`;
  }
  return { title: 'Seller portal', html: accountShell('/seller', html`${head(html`SELLER <em>PORTAL</em>`, html`${App.user.username}`)}${tabsNav('/seller', SELLER_TABS, tab)}${body}`) };
});
form('sales-filter', (f, v) => nav('/seller?' + new URLSearchParams({ tab: 'sales', filter: v.filter || '', from: v.from || '', to: v.to || '' })));
form('template', async (f, v) => {
  const r = await api('/seller/template', { method: 'POST', body: { template: v.template, name: v.name } });
  const out = $('#tpl-out'); out.textContent = r.preview ? (r.preview.success ? r.preview.output : 'Template error: ' + r.preview.error) : (r.error || 'Failed');
  if (r.success && v.name) toast('Template saved', 'ok');
});
act('tpl-preview', async (el) => { const r = await api('/seller/template/preview?id=' + encodeURIComponent(el.dataset.id)); $('#tpl-out') && ($('#tpl-out').textContent = r.preview ? (r.preview.success ? r.preview.output : r.preview.error) : r.error || 'Failed'); });
form('ping', async (f, v) => {
  const out = $('#ping-out'); out.textContent = 'Running…';
  const r = await api('/seller/ping', { method: 'POST', body: { host: v.host } });
  out.textContent = r.success === false && r.error && !r.output ? r.error : (r.output || '') + (r.error ? '\n' + r.error : '');
});
form('upload', async (f) => {
  const out = $('#up-out'); out.textContent = 'Analysing…';
  const r = await api('/seller/upload-sample', { method: 'POST', body: new FormData(f) });
  out.textContent = r.analysis ? r.analysis.strings : r.error || 'Failed';
});
form('note', async (f, v) => showAlert($('#sn-msg'), await api('/seller/note', { method: 'POST', body: { product_id: Number(v.product_id), note: v.note } }), 'Note saved.'));
form('store', async (f, v) => showAlert($('#sp2-msg'), await api('/seller/profile', { method: 'PUT', body: { nickname: v.nickname, bio: v.bio, address: v.address } }), 'Store profile updated.'));
