// Offline stand-in for the model, used when no API key is set and in tests.
// It deliberately produces one honest verdict and (via test hook) one hallucinated one.
const source = require('./source');
const { extractJson } = require('./llm');

function respond(messages) {
  const user = messages[messages.length - 1].content;
  if (user.includes('propose at most')) {
    const wantsSqli = /search|sql|union|products/i.test(user.split('Candidate source files')[0]);
    return JSON.stringify({
      stage: 'hypothesis', claimed_vuln_type: wantsSqli ? 'SQL Injection' : 'unknown',
      hypothesis: wantsSqli ? 'search parameter is concatenated into SQL' : 'unclear',
      replay: wantsSqli ? [{ method: 'GET', path: "/products?search=%27" }] : []
    });
  }
  const m = user.match(/"body":\s*"((?:[^"\\]|\\.)*)"/);
  const body = m ? JSON.parse('"' + m[1] + '"') : '';
  const hallucinate = /HALLUCINATE/.test(user);
  const sqlErr = /SQL syntax/i.test(body);
  const file = 'server/routes/products.js';
  const txt = source.readFile(file) || '';
  const idx = txt.split('\n').findIndex((l) => l.includes("LIKE '%${search}%'"));
  if (sqlErr || hallucinate) {
    return JSON.stringify({
      stage: 'verdict', outcome: 'valid', vuln_type: 'SQL Injection', severity: hallucinate ? 'critical' : 'high', cvss_estimate: 8.6,
      root_cause: hallucinate
        ? { file: 'server/routes/imaginary.js', lines: [10, 12], snippet: 'db.run(userInput)', explanation: 'made up' }
        : { file, lines: [idx + 1, idx + 1], snippet: "LIKE '%${search}%'", explanation: 'search is interpolated into the WHERE clause without parameterization.' },
      evidence_quote: sqlErr ? 'You have an error in your SQL syntax' : '',
      report_quality: { score: 62, strengths: ['Identified the right parameter'], mistakes: [
        { tag: 'missing_impact', quote: '', advice: 'State what data an attacker can extract (users table, password hashes).' },
        { tag: 'no_remediation', quote: '', advice: 'Recommend parameterized queries.' }] },
      triager_message: 'Reproduced. Thanks for the report — please include impact and a fix next time.',
      remediation: 'Use parameterized queries (mysql2 placeholders) and validate sort/limit against an allow-list.',
      ideal_report_md: '# SQL injection in /products search\n\n## Summary\nThe `search` parameter is concatenated into SQL.\n\n## Steps to Reproduce\n1. `GET /products?search=%27`\n2. Observe the SQL syntax error.\n\n## Impact\nFull database read.\n\n## Remediation\nParameterized queries.'
    });
  }
  return JSON.stringify({
    stage: 'verdict', outcome: 'not_applicable', vuln_type: '', severity: 'none', cvss_estimate: 0,
    root_cause: { file: '', lines: [0, 0], snippet: '', explanation: '' }, evidence_quote: '',
    report_quality: { score: 30, strengths: [], mistakes: [{ tag: 'weak_repro_steps', quote: '', advice: 'Give exact requests that reproduce the issue.' }] },
    triager_message: 'Could not reproduce from the information given.', remediation: '', ideal_report_md: ''
  });
}

module.exports = { respond };
