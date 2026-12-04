/* Cart, checkout, orders & wallet */
page('/cart', {}, async () => {
  const c = await api('/api/v1/cart');
  const rows = (c.rows || []).filter((r) => Number(r.quantity) !== 0);
  return {
    title: 'Cart',
    html: html`<div class="container">
      <div class="section-head"><h1 class="title">YOUR <em>CART</em></h1><div class="meta">${rows.length} item${rows.length === 1 ? '' : 's'}</div></div>
      ${!c.success ? html`<div class="alert err">${c.error}</div>` : ''}
      ${rows.length ? html`<div class="split" style="grid-template-columns:1.7fr 1fr;align-items:start">
        <div class="table-wrap"><table class="table"><thead><tr><th>Item</th><th>Unit</th><th>Qty</th><th class="right">Total</th><th></th></tr></thead><tbody>
          ${rows.map((r) => html`<tr><td><a href="/catalog/${r.product_id}">${r.name}</a></td><td class="nowrap">$${money(r.price)}</td>
            <td><div class="qty"><button data-action="qty" data-id="${r.id}" data-q="${Number(r.quantity) - 1}" aria-label="Decrease">−</button><span>${r.quantity}</span><button data-action="qty" data-id="${r.id}" data-q="${Number(r.quantity) + 1}" aria-label="Increase">+</button></div></td>
            <td class="num">$${money(Number(r.price) * Number(r.quantity))}</td><td><button class="btn btn-danger btn-sm" data-action="qty" data-id="${r.id}" data-q="0">Remove</button></td></tr>`)}
        </tbody></table></div>
        <div class="panel"><div class="panel-head"><div class="h3">Order summary</div></div>
          <form class="inline-form mb24" data-form="coupon"><input class="input" name="code" placeholder="Coupon code" aria-label="Coupon code"><button class="btn btn-ghost" type="submit" style="border-left:none">Apply</button></form>
          <div class="alert" id="cp-msg" style="display:none"></div>
          <dl class="kv" style="grid-template-columns:1fr auto"><dt>Subtotal</dt><dd class="right">$${money(c.subtotal)}</dd>
            <dt>Discount${(c.applied || []).length ? ' (' + c.applied.map((a) => a.code).join(', ') + ')' : ''}</dt><dd class="right green">−$${money(c.discount)}</dd>
            <dt style="font-size:17px;color:var(--white)">Total</dt><dd class="right price"><em>$</em>${money(c.total)}</dd></dl>
          <form data-form="checkout" class="mt24"><div class="field"><label>Payment method</label><select class="select" name="payment_method"><option>XMR</option><option>BTC</option><option>ETH</option><option>USDT</option></select></div>
          <button class="btn btn-red btn-block pulse" type="submit">Proceed to payment</button></form>
          <div class="hint mt16">Payments settle through multisig escrow. Digital goods are released when the order is marked paid.</div>
        </div>
      </div>` : html`<div class="empty"><div class="big">YOUR CART IS EMPTY</div><p>Add something from the catalog to get started.</p><p class="mt24"><a class="btn btn-red" href="/catalog">Browse catalog</a></p></div>`}
    </div>`
  };
});
act('qty', async (el) => {
  const r = await api('/cart/update', { method: 'POST', body: { item_id: Number(el.dataset.id), quantity: Number(el.dataset.q) } });
  if (!r.success) toast(r.error || 'Update failed', 'err');
  await refreshCart(); Router.resolve();
});
form('coupon', async (f, v) => {
  const r = await api('/api/coupon/validate', { method: 'POST', body: { code: v.code } });
  if (r.success) { toast('Coupon ' + r.code + ' applied (' + r.percent_off + '% off)', 'ok'); Router.resolve(); } else showAlert($('#cp-msg'), r);
});
form('checkout', async (f, v) => {
  if (!App.user) return nav('/login?next=/cart');
  const r = await api('/checkout/confirm', { method: 'POST', body: { payment_method: v.payment_method } });
  if (!r.success) return toast(r.error || 'Checkout failed', 'err');
  await refreshCart(); nav('/checkout?order_id=' + encodeURIComponent(r.order_id));
});

page('/checkout', { auth: true }, async ({ query }) => {
  const id = query.get('order_id') || '';
  const r = await api('/checkout/payment?order_id=' + encodeURIComponent(id));
  if (!r.success) return { title: 'Checkout', html: html`<div class="container"><div class="alert err">${r.error}</div><a class="btn btn-ghost" href="/orders">My orders</a></div>` };
  const o = r.order; const paid = String(o.status).toLowerCase() === 'paid';
  let files = [];
  if (paid) { const d = await api('/checkout/complete?order_id=' + encodeURIComponent(o.order_id)); files = d.downloads || []; }
  return {
    title: 'Checkout',
    html: html`<div class="container" style="max-width:860px">
      <div class="section-head"><h1 class="title">${paid ? 'ORDER' : 'PAY FOR'} <em>${paid ? 'COMPLETE' : 'ORDER'}</em></h1><div class="meta">${o.order_id}</div></div>
      <div class="panel"><dl class="kv"><dt>Order</dt><dd>${o.order_id}</dd><dt>Amount due</dt><dd class="price"><em>$</em>${money(o.total)}</dd><dt>Status</dt><dd>${statusBadge(o.status)}</dd></dl></div>
      ${paid ? html`<div class="panel"><div class="panel-head"><div class="h3">Downloads</div></div>
        <div class="list">${files.map((f) => html`<div class="list-item"><div class="t">${f.split('?')[0].split('/').pop()}</div><a class="btn btn-red btn-sm" href="${f}" download>Download</a></div>`)}</div></div>
        <a class="btn btn-ghost" href="/orders">View all orders</a>`
      : html`<div class="alert info">Sandbox gateway: press “Pay now” to simulate the payment provider confirming this order.</div>
        <div class="alert" id="pay-msg" style="display:none"></div>
        <button class="btn btn-red pulse" data-action="pay" data-order="${o.order_id}" data-amount="${o.total}">Pay now — $${money(o.total)}</button>`}
    </div>`
  };
});
act('pay', async (el) => {
  el.disabled = true;
  const r = await api('/payment/callback', { method: 'POST', body: { order_id: el.dataset.order, status: 'paid', amount: Number(el.dataset.amount) } });
  if (r.success) { toast('Payment confirmed', 'ok'); Router.resolve(); } else { el.disabled = false; showAlert($('#pay-msg'), r); }
});

page('/orders', { auth: true }, async () => {
  const [o, me] = await Promise.all([api('/api/v1/orders'), api('/api/v1/profile')]);
  const orders = o.data || []; const u = me.user || {};
  return {
    title: 'Orders & wallet',
    html: accountShell('/orders', html`
      ${head(html`ORDERS & <em>WALLET</em>`, `${orders.length} orders`)}
      <div class="stat-strip"><div class="tile"><div class="v">$${money(u.balance || 0)}</div><div class="l">Wallet balance</div></div><div class="tile"><div class="v">${orders.length}</div><div class="l">Orders</div></div>
        <div class="tile"><div class="v">${orders.filter((x) => x.status === 'paid').length}</div><div class="l">Paid</div></div><div class="tile"><div class="v" style="font-size:36px;padding-top:12px">${u.referral_code || '—'}</div><div class="l">Your referral code</div></div></div>
      <div class="panel"><div class="panel-head"><div class="h3">Order history</div></div>
        ${orders.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>Items</th><th>Method</th><th>Status</th><th>Date</th><th class="right">Total</th><th></th></tr></thead><tbody>
          ${orders.map((r) => html`<tr><td class="nowrap">${r.order_id}</td><td>${r.products || '—'}</td><td>${r.payment_method}</td><td>${statusBadge(r.status)}</td><td class="nowrap">${fdate(r.created_at)}</td><td class="num">$${money(r.total)}</td>
            <td class="nowrap"><a class="btn btn-ghost btn-sm" href="/checkout?order_id=${r.order_id}">Open</a> <button class="btn btn-danger btn-sm" data-action="refund" data-order="${r.order_id}">Refund</button></td></tr>`)}</tbody></table></div>`
        : html`<div class="empty">No orders yet. <a href="/catalog" class="red">Browse the catalog</a>.</div>`}</div>
      <div class="split">
        <div class="panel"><div class="panel-head"><div class="h3">Wallet</div></div><div class="alert" id="wl-msg" style="display:none"></div>
          <div class="row mb24"><button class="btn btn-ghost" data-action="bonus">Claim daily bonus</button></div>
          <form data-form="withdraw"><div class="field"><label>Withdraw amount</label><input class="input" name="amount" type="number" step="0.01" min="0" required></div>
            <div class="field"><label>Destination address</label><input class="input" name="address" placeholder="wallet address" required></div><button class="btn btn-red" type="submit">Withdraw</button></form></div>
        <div class="panel"><div class="panel-head"><div class="h3">Transfers & referrals</div></div><div class="alert" id="wl2-msg" style="display:none"></div>
          <form data-form="transfer" class="mb24"><div class="field"><label>Recipient user ID</label><input class="input" name="to" type="number" required></div>
            <div class="field"><label>Amount</label><input class="input" name="amount" type="number" step="0.01" min="0" required></div><button class="btn btn-ghost" type="submit">Send funds</button></form>
          <form data-form="referral"><div class="field"><label>Referral code</label><input class="input" name="referral_code" placeholder="REF0001" required></div><button class="btn btn-ghost" type="submit">Redeem code</button></form></div>
      </div>`)
  };
});
const wl = (r, ok, id = 'wl-msg') => { showAlert($('#' + id), r, ok); if (r.success) setTimeout(() => Router.resolve(), 900); };
act('bonus', async () => wl(await api('/api/v1/bonus/daily', { method: 'POST', body: {} }), 'Daily bonus credited.'));
act('refund', async (el) => {
  if (!confirm('Request a refund for ' + el.dataset.order + '?')) return;
  const r = await api('/orders/refund', { method: 'POST', body: { order_id: el.dataset.order } });
  r.success ? (toast('Refund approved: $' + money(r.refunded), 'ok'), Router.resolve()) : toast(r.error || 'Refund failed', 'err');
});
form('withdraw', async (f, v) => wl(await api('/api/v1/wallet/withdraw', { method: 'POST', body: { amount: Number(v.amount), address: v.address } }), 'Withdrawal queued.'));
form('transfer', async (f, v) => wl(await api('/api/v1/wallet/transfer?to=' + encodeURIComponent(v.to) + '&amount=' + encodeURIComponent(v.amount)), 'Funds sent.', 'wl2-msg'));
form('referral', async (f, v) => wl(await api('/api/v1/referral/claim', { method: 'POST', body: { referral_code: v.referral_code } }), 'Referral bonus credited.', 'wl2-msg'));
