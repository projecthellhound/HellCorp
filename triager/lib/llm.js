// OpenAI-compatible chat client with a deterministic mock for offline use/tests.
const cfg = require('./config');

async function chat(messages, { json = true, temperature = 0.1 } = {}) {
  if (cfg.llmMode === 'mock') return require('./mock').respond(messages);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), cfg.llmTimeoutMs);
  try {
    const body = { model: cfg.llmModel, messages, temperature, max_tokens: 4096 };
    const r = await fetch(cfg.llmBaseUrl.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.llmKey}` },
      body: JSON.stringify(body),
      signal: ctl.signal
    });
    if (!r.ok) throw new Error(`LLM HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const j = await r.json();
    return j.choices[0].message.content;
  } finally { clearTimeout(timer); }
}

// Pull the first balanced JSON object out of a model reply (handles ```json fences / chatter).
function extractJson(text) {
  const s = String(text).replace(/```json|```/g, '');
  const i = s.indexOf('{');
  if (i < 0) throw new Error('no JSON in model reply');
  let depth = 0, inStr = false, esc = false;
  for (let k = i; k < s.length; k++) {
    const ch = s[k];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return JSON.parse(s.slice(i, k + 1));
  }
  throw new Error('unterminated JSON in model reply');
}

module.exports = { chat, extractJson };
