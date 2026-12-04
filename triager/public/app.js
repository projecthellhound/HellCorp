const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = (u, o) => fetch(u, o && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(o) }).then((r) => r.json());
const money = (n) => '$' + Number(n || 0).toLocaleString();
const LABEL = { vague_title: 'Vague title', missing_impact: 'Missing impact', weak_repro_steps: 'Weak repro steps', missing_evidence: 'Missing evidence', no_poc_request: 'No PoC request', wrong_severity: 'Wrong severity', no_remediation: 'No remediation', over_claiming: 'Over-claiming', off_topic: 'Off topic', unclear_writing: 'Unclear writing', other: 'Other' };
let poll = null;

async function head() { const me = await api('/api/me'); $('#bal').innerHTML = `<small>${esc(me.handle)} · SIMULATED BALANCE</small>${money(me.balance)}`; return me; }

async function home() {
  const [me, st, list] = await Promise.all([head(), api('/api/stats'), api('/api/reports')]);
  const max = Math.max(1, ...Object.values(st.mistakes));
  const valid = st.outcomes.valid || 0;
  $('#root').innerHTML = `
    <h1>HUNTER <em>DASHBOARD</em></h1><div class="sub">TRIAGE MODEL: ${esc(me.model)} · TARGET: ${esc(me.target)}</div>
    <div class="grid">
      <div class="tile"><b>${money(st.balance)}</b><span>Simulated earnings</span></div>
      <div class="tile"><b>${st.reports}</b><span>Reports submitted</span></div>
      <div class="tile"><b>${valid}</b><span>Valid findings</span></div>
      <div class="tile"><b>${st.scores.length ? Math.round(st.scores.reduce((a, s) => a + s.score, 0) / st.scores.length) : '—'}</b><span>Avg report quality</span></div>
    </div>
    <div style="margin-bottom:16px"><a class="btn" href="#/new">SUBMIT A REPORT</a></div>
    <div class="two">
      <div class="card"><h3>REPORTS</h3>${list.length ? `<table><tr><th>#</th><th>TITLE</th><th>STATUS</th><th>PAID</th></tr>${list.map((r) => `<tr class="row" onclick="location.hash='#/report/${r.id}'"><td>${r.id}</td><td>${esc(r.title)}</td><td><span class="tag ${esc(r.severity || r.outcome || '')}">${esc(r.outcome ? (r.outcome === 'valid' ? r.severity : r.outcome) : r.status)}</span></td><td>${money(r.paid)}</td></tr>`).join('')}</table>` : '<p class="note">No reports yet. Find a bug, write it up, submit it.</p>'}</div>
      <div class="card"><h3>WHERE YOUR REPORTS LOSE POINTS</h3>${Object.entries(st.mistakes).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="bar"><span>${esc(LABEL[k] || k)}</span><i style="width:${(n / max) * 200}px"></i>${n}</div>`).join('') || '<p class="note">Mistake trends appear after your first triaged report.</p>'}
        <h3 style="margin-top:20px">QUALITY OVER TIME</h3><div class="spark">${st.scores.map((s) => `<i title="#${s.id}: ${s.score}" style="height:${Math.max(4, s.score * .6)}px"></i>`).join('')}</div></div>
    </div>
    <div class="card"><h3>LEDGER</h3>${st.ledger.length ? `<table><tr><th>WHEN</th><th>REPORT</th><th>REASON</th><th>AMOUNT</th></tr>${st.ledger.map((l) => `<tr><td>${esc(l.at.slice(0, 16).replace('T', ' '))}</td><td>#${l.report_id}</td><td>${esc(l.reason)}</td><td class="ok">+${money(l.amount)}</td></tr>`).join('')}</table>` : '<p class="note">No payouts yet.</p>'}</div>`;
}

function newReport() {
  $('#root').innerHTML = `<h1>NEW <em>REPORT</em></h1><div class="sub">WRITE IT LIKE A REAL PROGRAM WOULD EXPECT: SUMMARY · STEPS · IMPACT · SEVERITY · REMEDIATION</div>
    <div class="card"><label>Title</label><input id="t" maxlength="200" placeholder="e.g. SQL injection in /products search parameter">
    <label>Report (markdown)</label><textarea id="m" placeholder="## Summary\n\n## Steps to Reproduce\n1. ...\n\n## Impact\n\n## Remediation"></textarea>
    <p class="note" style="margin:10px 0">The triager reads your lab's source code and replays your requests against it. Be specific.</p>
    <button id="go">SUBMIT</button> <a class="btn g" style="background:none;color:var(--white);border:1px solid var(--edge)" href="#/">CANCEL</a></div>`;
  $('#go').onclick = async () => {
    $('#go').disabled = true;
    const r = await api('/api/reports', { title: $('#t').value, markdown: $('#m').value });
    if (r.error) { alert(r.error); $('#go').disabled = false; return; }
    location.hash = '#/report/' + r.id;
  };
}

async function report(id) {
  await head();
  const r = await api('/api/reports/' + id);
  if (r.error) { $('#root').innerHTML = '<h1>NOT FOUND</h1>'; return; }
  const busy = r.status === 'queued' || r.status === 'triaging';
  const v = r.verdict;
  let body = '';
  if (busy) body = `<div class="card"><h3>TRIAGE IN PROGRESS</h3><p class="note">The triager is reading the source and replaying your requests… (${esc(r.status)})</p></div>`;
  else if (r.status === 'error') body = `<div class="card"><h3>TRIAGE FAILED</h3><p class="bad">${esc(r.error)}</p></div>`;
  if (v) body += `
    <div class="grid">
      <div class="tile"><b>${esc(v.outcome.replace('_', ' ').toUpperCase())}</b><span>Outcome</span></div>
      <div class="tile"><b>${esc(v.severity.toUpperCase())}</b><span>Severity · CVSS ${v.cvss_estimate}</span></div>
      <div class="tile"><b>${money(r.paid)}</b><span>Simulated bounty</span></div>
      <div class="tile"><b>${v.report_quality.score}/100</b><span>Report quality</span></div>
    </div>
    <div class="card"><h3>HOW THE TRIAGER CHECKED IT</h3>
      <p>Code citation verified: <span class="${v.checks.code_citation_verified ? 'ok' : 'bad'}">${v.checks.code_citation_verified ? 'YES' : 'NO'}</span> · Reproduced at runtime: <span class="${v.checks.replay_confirmed ? 'ok' : 'bad'}">${v.checks.replay_confirmed ? 'YES' : 'NO'}</span></p>
      ${v.root_cause.file ? `<p class="note">Root cause: <code>${esc(v.root_cause.file)}:${v.root_cause.lines.join('-')}</code></p><div class="md"><pre><code>${esc(v.root_cause.snippet)}</code></pre><p>${esc(v.root_cause.explanation)}</p></div>` : ''}
      ${v.checks.notes.map((n) => `<p class="bad">⚠ ${esc(n)}</p>`).join('')}
      ${(r.replay || []).length ? `<details style="margin-top:10px"><summary class="note">Replayed requests (${r.replay.length})</summary>${r.replay.map((x) => `<pre class="md" style="background:#000;padding:10px;overflow:auto;margin:6px 0">${esc(x.request.method)} ${esc(x.request.path)}  →  ${esc(x.status || x.error)}\n${esc((x.body || '').slice(0, 500))}</pre>`).join('')}</details>` : ''}
    </div>
    <div class="card"><h3>WHAT TO IMPROVE</h3>
      ${v.report_quality.strengths.map((s) => `<p class="ok">+ ${esc(s)}</p>`).join('')}
      ${v.report_quality.mistakes.map((m) => `<div class="mist"><b>${esc(LABEL[m.tag] || m.tag)}</b>${m.quote ? `<q>“${esc(m.quote)}”</q>` : ''}<div>${esc(m.advice)}</div></div>`).join('') || '<p class="note">No mistakes flagged.</p>'}
      ${v.remediation ? `<h3 style="margin-top:18px">REMEDIATION THE TRIAGER WOULD EXPECT</h3><p>${esc(v.remediation)}</p>` : ''}</div>`;
  body += `<div class="card"><h3>CONVERSATION</h3>${r.thread.map((m) => `<div class="msg ${esc(m.role)}"><b>${esc(m.role.toUpperCase())} · ${esc(m.at.slice(0, 16).replace('T', ' '))}</b>${esc(m.text)}</div>`).join('') || '<p class="note">No messages yet.</p>'}
    ${!busy ? `<label>Reply / dispute / add details</label><textarea id="rp" style="min-height:90px"></textarea><p style="margin-top:10px"><button id="send">SEND &amp; RE-TRIAGE</button></p>` : ''}</div>`;
  $('#root').innerHTML = `<h1>REPORT <em>#${r.id}</em></h1><div class="sub">${esc(r.title)}</div>
    <div style="margin-bottom:16px"><a class="btn g" style="background:none;color:var(--white);border:1px solid var(--edge)" href="#/">← DASHBOARD</a>
    ${v ? ` <a class="btn g" style="background:none;color:var(--white);border:1px solid var(--edge)" target="_blank" href="/share/${r.id}.svg">SHARE CARD (SVG)</a>` : ''}</div>
    ${body}
    <div class="two"><div class="card"><h3>YOUR REPORT</h3><div class="md">${renderMd(r.markdown)}</div></div>
    <div class="card"><h3>MODEL REPORT FOR COMPARISON</h3><div class="md">${v && v.ideal_report_md ? renderMd(v.ideal_report_md) : '<p class="note">Available once triage completes.</p>'}</div></div></div>`;
  const s = $('#send');
  if (s) s.onclick = async () => { s.disabled = true; await api(`/api/reports/${id}/reply`, { text: $('#rp').value }); route(); };
  if (busy) poll = setTimeout(route, 2500);
}

function route() {
  clearTimeout(poll);
  const h = location.hash.replace(/^#/, '') || '/';
  let m;
  if (h === '/new') return newReport();
  if ((m = h.match(/^\/report\/(\d+)$/))) return report(+m[1]);
  return home();
}
window.addEventListener('hashchange', route);
route();
