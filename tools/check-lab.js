#!/usr/bin/env node
// Isolation invariants for a learner-local lab. Fails loudly if a change weakens the sandbox.
const fs = require('fs'), path = require('path');
const YAML = require('yaml');
const root = path.resolve(__dirname, '..');
const c = YAML.parse(fs.readFileSync(path.join(root, 'docker-compose.yml'), 'utf8'), { merge: true });
const env = Object.fromEntries(fs.readFileSync(path.join(root, 'lab/exposed.env'), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const bad = [];
const svc = c.services;
const nets = (s) => (!s ? ['<missing>'] : Array.isArray(s.networks) ? s.networks : Object.keys(s.networks || {}));

for (const [n, s] of Object.entries(svc)) {
  for (const p of s.ports || []) if (!String(p).startsWith('127.0.0.1:')) bad.push(`${n}: port ${p} is not loopback-only`);
  if (s.privileged) bad.push(`${n}: privileged`);
  if (s.network_mode) bad.push(`${n}: network_mode ${s.network_mode}`);
  if (s.pid || s.ipc) bad.push(`${n}: shares host pid/ipc`);
  for (const v of s.volumes || []) {
    const src = String(v).split(':')[0];
    if (/docker\.sock/.test(String(v))) bad.push(`${n}: mounts the Docker socket`);
    if (/^(\.|\/|~)/.test(src)) bad.push(`${n}: host bind mount ${v} (bake files into the image instead)`);
  }
  if (!(s.security_opt || []).some((o) => /no-new-privileges/.test(o))) bad.push(`${n}: missing no-new-privileges`);
  if (!s.mem_limit) bad.push(`${n}: no memory limit`);
  if (!s.pids_limit) bad.push(`${n}: no pids limit`);
}
if (!c.networks || !c.networks.lab || c.networks.lab.internal !== true) bad.push('network "lab" must be internal: true');
for (const n of ['app', 'mysql', 'mongodb', 'redis', 'metadata', 's3'])
  if (nets(svc[n]).join() !== 'lab') bad.push(`${n} must be on the lab network only (got ${nets(svc[n]).join()})`);
if (!svc.triager) bad.push('triager service missing'); else if (nets(svc.triager).includes('lab')) bad.push('triager must not be on the lab network');
if (!svc.app || svc.app.cap_drop?.[0] !== 'ALL') bad.push('app must drop all capabilities');

const my = (svc.mysql && svc.mysql.environment) || {};
const pairs = [[my.MYSQL_USER, env.DB_USER, 'DB_USER'], [my.MYSQL_PASSWORD, env.DB_PASS, 'DB_PASS'], [my.MYSQL_DATABASE, env.DB_NAME, 'DB_NAME'], [my.MYSQL_ROOT_PASSWORD, env.DB_ROOT_PASS, 'DB_ROOT_PASS']];
for (const [a, b, k] of pairs) if (a !== b) bad.push(`compose mysql ${k} (${a}) != lab/exposed.env (${b})`);
if (!/^\.env$/m.test(fs.readFileSync(path.join(root, '.dockerignore'), 'utf8'))) bad.push('.dockerignore must exclude .env (host LLM key must never enter an image)');
if (/NVIDIA|LLM_/.test(JSON.stringify(env))) bad.push('lab/exposed.env contains triager/LLM settings');

console.log(`[lab] ${Object.keys(svc).length} services checked`);
bad.forEach((b) => console.log('  !', b));
process.exit(bad.length ? 1 : 0);
