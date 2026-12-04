#!/usr/bin/env node
// Static route-contract check: (1) no mount prefix is doubled by a route file that already declares
// full paths, (2) every API path the frontend calls is served by some route.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'server/app.js'), 'utf8');
const varFile = Object.fromEntries([...app.matchAll(/const (\w+) = require\('\.\/routes\/([\w-]+)'\)/g)].map((m) => [m[1], m[2]]));
const routes = [];
for (const [, mp, v] of [...app.matchAll(/app\.use\('([^']*)',\s*(\w+)\)/g)]) {
  const f = varFile[v]; if (!f) continue;
  const src = fs.readFileSync(path.join(root, 'server/routes', f + '.js'), 'utf8');
  for (const m of src.matchAll(/router\.(get|post|put|patch|delete|all)\(\s*['"`]([^'"`]+)['"`]/g))
    routes.push({ method: m[1].toUpperCase(), full: (mp.replace(/\/$/, '') + '/' + m[2].replace(/^\//, '')).replace(/\/$/, '') || '/', file: f, mount: mp });
}
for (const m of app.matchAll(/app\.(get|post|put|patch|delete)\('(\/[^']*)'/g)) routes.push({ method: m[1].toUpperCase(), full: m[2], file: 'app.js', mount: '' });

const problems = [];
for (const r of routes) {
  const seg = r.mount.replace(/^\//, '');
  if (seg && r.full.startsWith('/' + seg + '/' + seg + '/')) problems.push(`doubled prefix: ${r.method} ${r.full} (${r.file}.js mounted at ${r.mount})`);
}
const rx = (p) => new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:\w+/g, '[^/]+') + '/?$');
const matchers = routes.map((r) => rx(r.full));
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : /\.(js|html)$/.test(e.name) && files.push(p); } })(path.join(root, 'public'));
const prefixes = '(?:api|admin|seller|messages|support|export|xml|services|graphql|internal|reset|redirect|login|register|logout|orders|wallet|downloads|payment|forgot|contact|products)';
const seen = new Set();
const spa = new Set();
for (const f of files) for (const m of fs.readFileSync(f, 'utf8').matchAll(/router\.on\('(\/[^']*)'/g)) spa.add(m[1]);
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/(?:fetch|api)\(\s*[`'"](\/[^`'"?\s]*)/g)) seen.add(m[1].replace(/\$\{[^}]*\}/g, '1').replace(/\/$/, ''));
  for (const m of s.matchAll(new RegExp('[`\'"](/' + prefixes + '/[^`\'"\\s?]*)', 'g'))) seen.add(m[1].replace(/\$\{[^}]*\}/g, '1').replace(/\/$/, ''));
}
for (const p of seen) if (!spa.has(p) && !matchers.some((r) => r.test(p) || r.test(p + '/1'))) problems.push(`frontend calls ${p} but no route serves it`);
console.log(`[routes] ${routes.length} routes, ${seen.size} frontend paths checked`);
problems.forEach((p) => console.log('  !', p));
process.exit(problems.length ? 1 : 0);
