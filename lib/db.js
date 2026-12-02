// Tiny storage layer.
//  • Production (Vercel): Upstash Redis over REST. Add "Upstash for Redis" from the
//    Vercel Marketplace and it injects KV_REST_API_URL / KV_REST_API_TOKEN automatically.
//  • Local dev: falls back to ./.data/db.json so you can run `npm run dev` with zero setup.
import { promises as fs } from 'fs';
import path from 'path';

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const PREFIX = (process.env.TRIP_KEY || 'trip') + ':';
export const usingRedis = Boolean(URL_ && TOKEN);

async function redis(cmd) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
    cache: 'no-store',
  });
  const j = await res.json();
  if (j.error) throw new Error('Redis: ' + j.error);
  return j.result;
}

// ── local file fallback ─────────────────────────────────────
const FILE = path.join(process.cwd(), '.data', 'db.json');
let lock = Promise.resolve();
async function readFile() {
  try { return JSON.parse(await fs.readFile(FILE, 'utf8')); } catch { return {}; }
}
async function withFile(fn) {
  if (process.env.VERCEL) throw new Error('No database connected. Add Upstash Redis from the Vercel Marketplace (see README).');
  const run = lock.then(async () => {
    const db = await readFile();
    const out = await fn(db);
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(db));
    return out;
  });
  lock = run.catch(() => {});
  return run;
}

// ── API used by the app ─────────────────────────────────────
export async function getJSON(key) {
  if (usingRedis) { const v = await redis(['GET', PREFIX + key]); return v ? JSON.parse(v) : null; }
  return withFile((db) => db[key] ?? null);
}
export async function setJSON(key, val, ttlSec) {
  if (usingRedis) return redis(ttlSec ? ['SET', PREFIX + key, JSON.stringify(val), 'EX', ttlSec] : ['SET', PREFIX + key, JSON.stringify(val)]);
  return withFile((db) => { db[key] = val; });
}
export async function hgetall(key) {
  if (usingRedis) {
    const arr = (await redis(['HGETALL', PREFIX + key])) || [];
    const out = {};
    for (let i = 0; i < arr.length; i += 2) out[arr[i]] = JSON.parse(arr[i + 1]);
    return out;
  }
  return withFile((db) => ({ ...(db[key] || {}) }));
}
export async function hget(key, field) {
  if (usingRedis) { const v = await redis(['HGET', PREFIX + key, field]); return v ? JSON.parse(v) : null; }
  return withFile((db) => (db[key] || {})[field] ?? null);
}
export async function hset(key, field, val) {
  if (usingRedis) return redis(['HSET', PREFIX + key, field, JSON.stringify(val)]);
  return withFile((db) => { db[key] = db[key] || {}; db[key][field] = val; });
}
export async function lpushTrim(key, val, max = 300) {
  if (usingRedis) { await redis(['LPUSH', PREFIX + key, JSON.stringify(val)]); return redis(['LTRIM', PREFIX + key, 0, max - 1]); }
  return withFile((db) => { db[key] = [val, ...(db[key] || [])].slice(0, max); });
}
export async function lrange(key, n = 300) {
  if (usingRedis) return ((await redis(['LRANGE', PREFIX + key, 0, n - 1])) || []).map((s) => JSON.parse(s));
  return withFile((db) => (db[key] || []).slice(0, n));
}
export async function incrEx(key, ttlSec) {
  if (usingRedis) { const v = await redis(['INCR', PREFIX + key]); if (v === 1) await redis(['EXPIRE', PREFIX + key, ttlSec]); return v; }
  return withFile((db) => {
    const now = Date.now(); const cur = db[key];
    if (!cur || cur.exp < now) db[key] = { v: 1, exp: now + ttlSec * 1000 }; else cur.v++;
    return db[key].v;
  });
}
export async function getCount(key) {
  if (usingRedis) return Number(await redis(['GET', PREFIX + key])) || 0;
  return withFile((db) => { const c = db[key]; return c && c.exp > Date.now() ? c.v : 0; });
}
export async function del(key) {
  if (usingRedis) return redis(['DEL', PREFIX + key]);
  return withFile((db) => { delete db[key]; });
}
