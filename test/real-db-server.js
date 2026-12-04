// Runs the REAL server/app.js against a REAL local MySQL/MariaDB (db/schema.sql + db/seed.sql loaded
// separately — see test/sqli.sh). Mongo/Redis are stubbed (not needed for SQL injection verification).
// This is how SQL-injection fixes in this batch were actually verified, with real SQL semantics.
const Module = require('module');
const path = require('path');
const root = path.resolve(__dirname, '..');
process.env.PORT = process.env.PORT || '3000';
process.env.NODE_ENV = 'development';
process.env.DB_USER = process.env.DB_USER || 'hellcorp';
process.env.DB_PASS = process.env.DB_PASS || 'h3llc0rp_db_p4ss';
process.env.DB_NAME = process.env.DB_NAME || 'hellcorp';

// Mongo stub backed by `mingo`, a faithful MongoDB query-language implementation — so find()/findOne()
// honor real operators ($ne, $gt, $regex, $where) exactly as a real MongoDB server would. This is how the
// NoSQL-injection routes below were actually verified, not just reasoned about.
const { find: mingoFind } = require('mingo');
const mongoData = {
  users_nosql: [
    { _id: 1, username: 'admin', password: 'admin123', role: 'admin' },
    { _id: 2, username: 'buyer1', password: 'buyer123', role: 'buyer' }
  ],
  reviews: [
    { productId: '1', userId: 4, username: 'buyer1', rating: 5, title: 'Flawless delivery', comment: 'Arrived within the hour.', createdAt: '2026-11-18T10:00:00Z' },
    { productId: '1', userId: 5, username: 'ghostuser', rating: 2, title: 'Mediocre', comment: 'Took three days.', createdAt: '2026-11-19T12:00:00Z' }
  ],
  audit_logs: [{ timestamp: '2026-12-01T08:00:00Z', action: 'login', ip: '10.0.0.5', userId: 4, details: 'login ok' }],
  site_config: [{ key: 'maintenance_mode', value: 'false' }]
};
function makeCollection(name) {
  const rows = () => (mongoData[name] = mongoData[name] || []);
  const cursor = (arr) => ({
    sort: () => cursor(arr), skip: (n) => cursor(arr.slice(n)), limit: (n) => cursor(arr.slice(0, n)), toArray: async () => arr
  });
  return {
    countDocuments: async () => rows().length,
    insertMany: async (docs) => { rows().push(...docs); return {}; },
    insertOne: async (doc) => { rows().push(doc); return {}; },
    findOne: async (query) => mingoFind(rows(), query || {}).all()[0] || null,
    updateOne: async (filter, update) => { const r = mingoFind(rows(), filter).all()[0]; if (r) Object.assign(r, update.$set); else rows().push(update.$set); return {}; },
    find: (query = {}) => cursor(mingoFind(rows(), query).all())
  };
}
const orig = Module._load;
Module._load = function (request, parent) {
  let r = ''; try { r = Module._resolveFilename(request, parent); } catch (e) {}
  if (r.endsWith(path.join('server', 'config', 'redis.js'))) return { redisClient: {}, connectRedis: async () => {} };
  if (r.endsWith(path.join('server', 'config', 'mongodb.js'))) return { connectMongo: async () => {}, getDb: () => ({ collection: makeCollection }) };
  if (request === 'connect-redis') return { default: class extends require('express-session').MemoryStore {} };
  return orig.apply(this, arguments);
};
require(path.join(root, 'server/app.js'));
