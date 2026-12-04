// Tiny JSON-file store. Single local learner, so no database is needed.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');

let db = null;
function load() {
  if (db) return db;
  try { db = JSON.parse(fs.readFileSync(cfg.dataFile, 'utf8')); }
  catch (e) { db = { profile: { handle: cfg.handle, balance: 0, created: new Date().toISOString() }, reports: [], ledger: [], seq: 0 }; }
  return db;
}
function save() {
  fs.mkdirSync(path.dirname(cfg.dataFile), { recursive: true });
  const tmp = cfg.dataFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, cfg.dataFile);
}
module.exports = { load, save };
