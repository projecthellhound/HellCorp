/* Dashboard, profile, messages, support */
const ico = { orders: '≡', msg: '✉', tix: '?', wallet: '$' };

page('/dashboard', { auth: true }, async () => {
  const [orders, inbox, tix, ann, me] = await Promise.all([api('/api/v1/orders'), api('/messages/inbox'), api('/support/tickets'), api('/api/v1/announcements'), api('/api/v1/profile')]);
  const o = orders.data || [], msgs = inbox.messages || [], t = tix.tickets || [], u = me.user || App.user || {};
  const unread = msgs.filter((m) => !m.is_read).length;
  return {
    title: 'Dashboard',
    html: accountShell('/dashboard', html`
      ${head(html`WELCOME, <em>${(u.nickname || u.username || 'operator').toUpperCase()}</em>`, html`${u.role} account<br>${u.email || ''}`)}
      <div class="stat-strip">
        <a class="tile" href="/orders"><div class="v">$${money(u.balance || 0)}</div><div class="l">Wallet balance</div></a>
        <a class="tile" href="/orders"><div class="v">${o.length}</div><div class="l">Orders</div><div class="d">${o.filter((x) => x.status === 'pending').length} pending</div></a>
        <a class="tile" href="/messages"><div class="v">${unread}</div><div class="l">Unread messages</div></a>
        <a class="tile" href="/support"><div class="v">${t.filter((x) => x.status !== 'closed').length}</div><div class="l">Open tickets</div></a>
      </div>
      <div class="split">
        <div class="panel"><div class="panel-head"><div class="h3">Recent orders</div><a class="btn btn-ghost btn-sm" href="/orders">All orders</a></div>
          ${o.length ? html`<div class="list">${o.slice(0, 5).map((r) => html`<a class="list-item click" href="/checkout?order_id=${r.order_id}"><div><div class="t">${r.order_id}</div><div class="s">${r.products || 'No items'} · ${fdate(r.created_at)}</div></div><div class="right"><div class="t">$${money(r.total)}</div>${statusBadge(r.status)}</div></a>`)}</div>` : html`<div class="empty">No orders yet.</div>`}</div>
        <div class="panel"><div class="panel-head"><div class="h3">Notices</div></div>
          ${(ann.announcements || []).length ? html`<div class="list">${ann.announcements.slice(0, 4).map((n) => html`<div class="list-item"><div><div class="t">${n.title}</div><div class="s">${n.content}</div></div></div>`)}</div>` : html`<div class="empty">No announcements.</div>`}</div>
      </div>
      <div class="panel"><div class="panel-head"><div class="h3">Quick actions</div></div><div class="row">
        <a class="btn btn-red" href="/catalog">Browse catalog</a><a class="btn btn-ghost" href="/messages?tab=compose">New message</a><a class="btn btn-ghost" href="/support?tab=new">Open a ticket</a><a class="btn btn-ghost" href="/services">Partner services</a></div></div>`,
      { unread, tickets: t.filter((x) => x.status !== 'closed').length })
  };
});

page('/profile', { auth: true }, async () => {
  const me = await api('/api/v1/profile');
  const u = me.user || {};
  let prefs = {}; try { prefs = u.preferences ? JSON.parse(u.preferences) : {}; } catch (e) { /* ignore */ }
  return {
    title: 'Profile',
    html: accountShell('/profile', html`
      ${head(html`MY <em>PROFILE</em>`, html`Member since ${fdate(u.created_at)}`)}
      <div class="split">
        <div class="panel"><div class="panel-head"><div class="h3">Account details</div></div><div class="alert" id="pf-msg" style="display:none"></div>
          <form data-form="profile">
            <div class="field"><label>Username</label><input class="input" value="${u.username || ''}" disabled></div>
            <div class="field"><label>Display name</label><input class="input" name="nickname" value="${u.nickname || ''}"></div>
            <div class="field"><label>Email</label><input class="input" name="email" value="${u.email || ''}"></div>
            <div class="field"><label>Bio</label><textarea class="textarea" name="bio">${u.bio || ''}</textarea></div>
            <div class="field"><label>Delivery address</label><input class="input" name="address" value="${u.address || ''}"></div>
            <button class="btn btn-red" type="submit">Save changes</button></form></div>
        <div class="panel"><div class="panel-head"><div class="h3">Display preferences</div></div><div class="alert" id="pr-msg" style="display:none"></div>
          <form data-form="preferences"><div class="field"><label>Theme</label><select class="select" name="theme"><option value="dark" ${(prefs.theme||'dark')==='dark'?raw('selected'):''}>Dark</option><option value="light" ${prefs.theme==='light'?raw('selected'):''}>Light</option></select></div>
            <div class="field"><label>Locale</label><select class="select" name="locale"><option value="en-US" ${(prefs.locale||'en-US')==='en-US'?raw('selected'):''}>English (US)</option><option value="en-GB" ${prefs.locale==='en-GB'?raw('selected'):''}>English (UK)</option></select></div>
            <label class="check mb16"><input type="checkbox" name="email_notifications" ${prefs.emailNotifications?raw('checked'):''}> Email me about order updates</label>
            <button class="btn btn-ghost" type="submit">Save preferences</button></form></div>
        <div class="panel"><div class="panel-head"><div class="h3">Account summary</div></div>
          <dl class="kv"><dt>User ID</dt><dd>${u.id}</dd><dt>Role</dt><dd>${u.role}</dd><dt>Verified</dt><dd>${u.is_verified ? statusBadge('verified') : statusBadge('unverified')}</dd><dt>Balance</dt><dd>$${money(u.balance || 0)}</dd><dt>Referral code</dt><dd>${u.referral_code || '—'}</dd></dl>
          <hr class="line"><div class="h3 mb16">Session</div><p class="muted mb24">You are signed in on this browser. Sign out to end the session.</p><button class="btn btn-danger" data-action="logout">Sign out</button></div>
      </div>`)
  };
});
form('profile', async (f, v) => {
  const r = await api('/api/v1/profile', { method: 'PUT', body: { nickname: v.nickname, email: v.email, bio: v.bio, address: v.address } });
  showAlert($('#pf-msg'), r, 'Profile updated.');
});
form('preferences', async (f, v) => {
  const r = await api('/api/v1/profile', { method: 'PUT', body: { theme: v.theme, locale: v.locale, email_notifications: !!v.email_notifications } });
  showAlert($('#pr-msg'), r, 'Preferences saved.');
});

/* ── messages ── */
page('/messages', { auth: true }, async ({ query }) => {
  const tab = query.get('tab') || 'inbox';
  const [inbox, sent, users] = await Promise.all([api('/messages/inbox'), api('/messages/sent'), api('/messages/users')]);
  const box = tab === 'sent' ? sent.messages || [] : inbox.messages || [];
  const unread = (inbox.messages || []).filter((m) => !m.is_read).length;
  const tabBtn = (k, l) => html`<a class="tab${tab === k ? ' on' : ''}" href="/messages?tab=${k}" style="display:inline-block">${l}</a>`;
  return {
    title: 'Messages',
    html: accountShell('/messages', html`
      ${head(html`PRIVATE <em>MESSAGES</em>`, `${unread} unread`)}
      <div class="tabs">${tabBtn('inbox', 'Inbox')}${tabBtn('sent', 'Sent')}${tabBtn('compose', 'Compose')}</div>
      ${tab === 'compose' ? html`<div class="panel" style="max-width:820px"><div class="alert" id="ms-msg" style="display:none"></div>
        <form data-form="send"><div class="field"><label>To</label><select class="select" name="recipient" required><option value="">Select a member…</option>${(users.users || []).filter((x) => x.username !== App.user.username).map((x) => html`<option value="${x.username}" ${query.get('to') === x.username ? raw('selected') : ''}>${x.username}${x.nickname ? ' — ' + x.nickname : ''} (${x.role})</option>`)}</select></div>
        <div class="field"><label>Subject</label><input class="input" name="subject" value="${query.get('subject') || ''}" required></div>
        <div class="field"><label>Message</label><textarea class="textarea" name="body" required></textarea></div>
        <button class="btn btn-red" type="submit">Send message</button></form></div>`
      : box.length ? html`<div class="list">${box.map((m) => html`<div class="list-item click${m.is_read || tab === 'sent' ? '' : ' unread'}" data-action="open-msg" data-id="${m.id}"><div><div class="t">${m.subject || '(no subject)'}</div><div class="s">${tab === 'sent' ? 'To ' + (m.recipient_name || '#' + m.recipient_id) : 'From ' + (m.sender_nickname || m.sender_name || '#' + m.sender_id)} · ${fdate(m.created_at)}</div></div>${m.is_read || tab === 'sent' ? '' : html`<span class="badge red">New</span>`}</div>`)}</div>`
      : html`<div class="empty"><div class="big">NOTHING HERE</div><p>${tab === 'sent' ? 'You have not sent any messages.' : 'Your inbox is empty.'}</p></div>`}`,
      { unread })
  };
});
act('open-msg', async (el) => {
  const r = await api('/messages/' + encodeURIComponent(el.dataset.id));
  if (!r.success) return toast(r.error || 'Could not open message', 'err');
  const m = r.message;
  openModal(m.subject || '(no subject)', html`<dl class="kv mb24"><dt>From</dt><dd>${m.sender_nickname || m.sender_name || '#' + m.sender_id}</dd><dt>Date</dt><dd>${fdate(m.created_at)}</dd></dl>
    <div class="code" style="white-space:pre-wrap;font-family:var(--f-ui)">${m.body}</div>
    <div class="row mt24"><a class="btn btn-red" href="/messages?tab=compose&to=${encodeURIComponent(m.sender_name || '')}&subject=${encodeURIComponent('Re: ' + (m.subject || ''))}">Reply</a><button class="btn btn-danger" data-action="del-msg" data-id="${m.id}">Delete</button></div>`);
});
act('del-msg', async (el) => { const r = await api('/messages/' + el.dataset.id, { method: 'DELETE' }); closeModal(); r.success ? (toast('Message deleted', 'ok'), Router.resolve()) : toast(r.error || 'Delete failed', 'err'); });
form('send', async (f, v) => {
  const r = await api('/messages/send', { method: 'POST', body: { recipient: v.recipient, subject: v.subject, body: v.body } });
  r.success ? (toast('Message sent', 'ok'), nav('/messages?tab=sent')) : showAlert($('#ms-msg'), r);
});

/* ── support ── */
page('/support', { auth: true }, async ({ query }) => {
  const tab = query.get('tab') || 'tickets';
  const t = await api('/support/tickets');
  const tickets = t.tickets || [];
  const tabBtn = (k, l) => html`<a class="tab${tab === k ? ' on' : ''}" href="/support?tab=${k}" style="display:inline-block">${l}</a>`;
  const panel = {
    tickets: tickets.length ? html`<div class="list">${tickets.map((x) => html`<div class="list-item"><div><div class="t">#${x.id} · ${x.subject || '(no subject)'}</div><div class="s">${x.description}</div></div><div class="right">${statusBadge(x.status)}<div class="s mt8 nowrap">${fdate(x.created_at)}</div></div></div>`)}</div>` : html`<div class="empty"><div class="big">NO TICKETS</div><p>Everything running smoothly? <a class="red" href="/support?tab=new">Open a ticket</a> if you need us.</p></div>`,
    new: html`<div class="panel" style="max-width:820px"><div class="alert" id="sp-msg" style="display:none"></div><form data-form="ticket"><div class="field"><label>Subject</label><input class="input" name="subject" required></div><div class="field"><label>Describe the problem</label><textarea class="textarea" name="description" required></textarea></div><button class="btn btn-red" type="submit">Submit ticket</button></form></div>`,
    report: html`<div class="panel" style="max-width:820px"><div class="alert" id="sp-msg" style="display:none"></div><form data-form="report"><div class="field"><label>Listing ID</label><input class="input" name="product_id" type="number" value="${query.get('product') || ''}" required></div><div class="field"><label>Reason</label><textarea class="textarea" name="reason" required></textarea></div><button class="btn btn-red" type="submit">Report listing</button></form></div>`,
    feedback: html`<div class="panel" style="max-width:820px"><div class="alert" id="sp-msg" style="display:none"></div><form data-form="feedback"><div class="field"><label>Your feedback</label><textarea class="textarea" name="message" required></textarea></div><button class="btn btn-red" type="submit">Send feedback</button></form></div>`
  }[tab] || '';
  return { title: 'Support', html: accountShell('/support', html`${head(html`SUPPORT <em>DESK</em>`, 'Average response: under 24h')}<div class="tabs">${tabBtn('tickets', 'My tickets')}${tabBtn('new', 'New ticket')}${tabBtn('report', 'Report listing')}${tabBtn('feedback', 'Feedback')}</div>${panel}`, { tickets: tickets.filter((x) => x.status !== 'closed').length }) };
});
const sp = (path, body, okmsg, then) => async () => { const r = await api(path, { method: 'POST', body }); showAlert($('#sp-msg'), r, okmsg); if (r.success && then) then(); };
form('ticket', (f, v) => sp('/support/ticket', { subject: v.subject, description: v.description }, 'Ticket submitted — we reply within 24h.', () => setTimeout(() => nav('/support'), 900))());
form('report', (f, v) => sp('/support/report', { product_id: Number(v.product_id), reason: v.reason }, 'Report submitted for review.')());
form('feedback', (f, v) => sp('/support/feedback', { message: v.message }, 'Thank you for your feedback.')());
