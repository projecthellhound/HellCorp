/* Shared: generic data table for back-office views */
function genTable(rows, cols) {
  if (!rows || !rows.length) return html`<div class="empty">No records.</div>`;
  const keys = cols || Object.keys(rows[0]).filter((k) => !/password|private_key|^_id$|custom_/.test(k)).slice(0, 7);
  const cell = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : v == null ? '—' : String(v).length > 140 ? String(v).slice(0, 140) + '…' : v);
  return html`<div class="table-wrap"><table class="table"><thead><tr>${keys.map((k) => html`<th>${k.replace(/_/g, ' ')}</th>`)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr>${keys.map((k) => html`<td>${/created|date|time/i.test(k) ? fdate(r[k]) : cell(r[k])}</td>`)}</tr>`)}</tbody></table></div>`;
}
function tabsNav(base, tabs, active) {
  return html`<div class="tabs">${tabs.map(([k, l]) => html`<a class="tab${active === k ? ' on' : ''}" href="${base}?tab=${k}" style="display:inline-block">${l}</a>`)}</div>`;
}
