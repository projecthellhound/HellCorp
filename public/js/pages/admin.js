/* Admin console */
const ADMIN_TABS = [['users', 'Users'], ['orders', 'Orders'], ['reports', 'Reports'], ['announcements', 'Announcements'], ['pricing', 'Pricing rules'], ['settings', 'Settings'], ['logs', 'Audit log'], ['directory', 'Staff directory']];

page('/admin', { auth: true, roles: ['admin'] }, async ({ query }) => {
  const tab = query.get('tab') || 'users';
  const q = query.get('q') || '';
  let body = '';
  const err = (r) => (r && r.success === false ? html`<div class="alert err">${r.error}${r.detail ? html`<small>${r.detail}</small>` : ''}</div>` : '');
  if (tab === 'users') {
    const r = await api('/admin/users?search=' + encodeURIComponent(q)); const u = r.users || [];
    body = html`<form class="searchbar" data-form="admin-search" ><input type="hidden" name="tab" value="users"><input class="input" name="q" value="${q}" placeholder="Search users by name or email"><button class="btn btn-red" type="submit">Search</button></form>${err(r)}
      ${u.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>ID</th><th>Username</th><th>Email</th><th>Role</th><th>Verified</th><th class="right">Balance</th><th></th></tr></thead><tbody>${u.map((x) => html`<tr><td>${x.id}</td><td>${x.username}</td><td>${x.email}</td><td>${x.role}</td><td>${x.is_verified ? 'yes' : 'no'}</td><td class="num">$${money(x.balance)}</td><td><button class="btn btn-ghost btn-sm" data-action="user-detail" data-id="${x.id}">Details</button></td></tr>`)}</tbody></table></div>` : html`<div class="empty">No users found.</div>`}`;
  } else if (tab === 'orders') {
    const r = await api('/admin/transactions?filter=' + encodeURIComponent(q));
    body = html`<form class="searchbar" data-form="admin-search"><input type="hidden" name="tab" value="orders"><input class="input" name="q" value="${q}" placeholder="Filter by status (paid, pending…)"><button class="btn btn-red" type="submit">Filter</button></form>${err(r)}${genTable(r.transactions, ['order_id', 'username', 'total', 'status', 'payment_method', 'created_at'])}`;
  } else if (tab === 'reports') {
    const r = await api('/admin/reports');
    body = html`${err(r)}<div class="panel"><div class="panel-head"><div class="h3">Support tickets</div></div>${(r.tickets || []).length ? html`<div class="list">${r.tickets.map((t) => html`<div class="list-item"><div><div class="t">#${t.id} · ${t.subject}</div><div class="s">${t.reporter || 'unknown'} — ${t.description}</div></div>${statusBadge(t.status)}</div>`)}</div>` : html`<div class="empty">No tickets.</div>`}</div>
      <div class="split"><div class="panel"><div class="panel-head"><div class="h3">Listing reports</div></div>${genTable(r.reports, ['id', 'reporter', 'product_id', 'reason', 'created_at'])}</div><div class="panel"><div class="panel-head"><div class="h3">Feedback</div></div>${genTable(r.feedback, ['user', 'message', 'created_at'])}</div></div>`;
  } else if (tab === 'announcements') {
    const r = await api('/admin/announcements');
    body = html`<div class="split" style="align-items:start"><div class="panel"><div class="panel-head"><div class="h3">Publish announcement</div></div><div class="alert" id="an-msg" style="display:none"></div>
      <form data-form="announce"><div class="field"><label>Title</label><input class="input" name="title" required></div><div class="field"><label>Content</label><textarea class="textarea" name="content" required></textarea></div><button class="btn btn-red" type="submit">Publish</button></form></div>
      <div class="panel"><div class="panel-head"><div class="h3">Published</div></div>${(r.announcements || []).length ? html`<div class="list">${r.announcements.map((n) => html`<div class="list-item"><div><div class="t">${n.title}</div><div class="s">${n.content}</div></div><div class="s nowrap">${fdate(n.created_at)}</div></div>`)}</div>` : html`<div class="empty">None yet.</div>`}</div></div>`;
  } else if (tab === 'pricing') {
    body = html`<div class="split" style="align-items:start"><div class="panel"><div class="panel-head"><div class="h3">Discount rule</div></div>
      <p class="muted mb24">Define a pricing formula using <code>price</code> and <code>quantity</code>, e.g. <code>price * quantity * 0.9</code>.</p>
      <form data-form="discount"><div class="field"><label>Rule name</label><input class="input" name="name" placeholder="bulk-10"></div><div class="field"><label>Formula</label><input class="input" name="formula" value="price * quantity * 0.9" required></div>
      <div class="split"><div class="field"><label>Test price</label><input class="input" name="price" type="number" value="100"></div><div class="field"><label>Test quantity</label><input class="input" name="quantity" type="number" value="3"></div></div><button class="btn btn-red" type="submit">Test & save</button></form><div class="code mt24" id="dc-out">Result appears here.</div></div>
      <div class="panel"><div class="panel-head"><div class="h3">Expression tester</div></div><p class="muted mb24">Evaluate an expression against the pricing engine for debugging.</p>
      <form data-form="eval"><div class="field"><label>Expression</label><input class="input" name="expression" placeholder="1 + 2 * 3" required></div><button class="btn btn-ghost" type="submit">Evaluate</button></form><div class="code mt24" id="ev-out">Result appears here.</div></div></div>`;
  } else if (tab === 'settings') {
    body = html`<div class="panel" style="max-width:820px"><div class="panel-head"><div class="h3">Site setting</div></div><div class="alert" id="cf-msg" style="display:none"></div>
      <form data-form="config"><div class="split"><div class="field"><label>Key</label><input class="input" name="key" placeholder="maintenance_mode" required></div><div class="field"><label>Value</label><input class="input" name="value" placeholder="false" required></div></div><button class="btn btn-red" type="submit">Save setting</button></form><div class="code mt24" id="cf-out">Current configuration appears after saving.</div></div>`;
  } else if (tab === 'logs') {
    const r = await api('/admin/logs?limit=50');
    body = html`${err(r)}${genTable(r.logs, ['timestamp', 'action', 'ip', 'userId', 'details'])}`;
  } else {
    const r = await api('/internal/staff?search=' + encodeURIComponent(q || '*'));
    body = html`<form class="searchbar" data-form="admin-search"><input type="hidden" name="tab" value="directory"><input class="input" name="q" value="${q}" placeholder="Search by name (use * for everyone)"><button class="btn btn-red" type="submit">Search</button></form>${err(r)}${genTable(r.results, ['uid', 'cn', 'mail', 'title', 'departmentNumber'])}${r.filter ? html`<div class="hint mt16">Directory filter: <code>${r.filter}</code></div>` : ''}`;
  }
  return { title: 'Admin console', html: accountShell('/admin', html`${head(html`ADMIN <em>CONSOLE</em>`, html`${App.user.username}${App.user.sso ? ' · SSO' : ''}`)}${tabsNav('/admin', ADMIN_TABS, tab)}${body}`) };
});
form('admin-search', (f, v) => nav('/admin?' + new URLSearchParams({ tab: v.tab, q: v.q || '' })));
act('user-detail', async (el) => {
  const r = await api('/admin/user/' + encodeURIComponent(el.dataset.id));
  if (!r.success) return toast(r.error || 'Not found', 'err');
  const u = r.user;
  openModal(u.username, html`<dl class="kv"><dt>ID</dt><dd>${u.id}</dd><dt>Email</dt><dd>${u.email}</dd><dt>Role</dt><dd>${u.role}</dd><dt>Nickname</dt><dd>${u.nickname}</dd><dt>Balance</dt><dd>$${money(u.balance)}</dd><dt>Joined</dt><dd>${fdate(u.created_at)}</dd></dl>
    <h3 class="h3 mt24 mb16">Recent activity</h3>${r.logError ? html`<div class="alert err">${r.logError}</div>` : ''}${genTable(r.recentLogs, ['action', 'ip_address', 'details', 'created_at'])}`);
});
form('announce', async (f, v) => { const r = await api('/admin/announcement', { method: 'POST', body: { title: v.title, content: v.content } }); showAlert($('#an-msg'), r, 'Announcement published.'); if (r.success) setTimeout(() => Router.resolve(), 800); });
form('discount', async (f, v) => { const r = await api('/admin/discount', { method: 'POST', body: { name: v.name, formula: v.formula, price: v.price, quantity: v.quantity } }); $('#dc-out').textContent = r.testResult ? (r.testResult.success ? 'Result: ' + r.testResult.result : 'Error: ' + r.testResult.error) : r.error || 'Failed'; });
form('eval', async (f, v) => { const r = await api('/admin/el-eval', { method: 'POST', body: { expression: v.expression } }); $('#ev-out').textContent = r.success === false && r.error ? r.error : r.result !== undefined ? String(r.result) : r.error || JSON.stringify(r, null, 2); });
form('config', async (f, v) => { const r = await api('/admin/config', { method: 'POST', body: { [v.key]: v.value } }); showAlert($('#cf-msg'), r, 'Setting saved.'); if (r.config) $('#cf-out').textContent = JSON.stringify(r.config, null, 2); });
