import crypto from 'crypto';
import { cookies } from 'next/headers';
import { TRIP } from '../trip.config.js';
import { getJSON, setJSON, hget, hset } from './db.js';

const COOKIE = 'ts_session';
const MAX_AGE = 60 * 60 * 24 * 90; // 90 days — log in once for the whole trip

// PINs: TRIP_PINS env var (optional override) → otherwise each person creates their own on first login.
export function envPins() {
  const map = {};
  (process.env.TRIP_PINS || '').split(',').map((x) => x.trim()).filter(Boolean).forEach((pair) => {
    const [id, pin] = pair.split(':').map((x) => x.trim());
    if (id && pin) map[id.toLowerCase()] = pin;
  });
  return map;
}
const hashPin = (id, pin, salt) => crypto.createHash('sha256').update(`${salt}|${id}|${pin}`).digest('hex');

export async function hasPin(id) {
  if (envPins()[id]) return true;
  return Boolean(await hget('pins', id));
}
export async function checkPin(id, pin) {
  const env = envPins();
  if (env[id]) return String(pin) === env[id];
  const rec = await hget('pins', id);
  return Boolean(rec && rec.hash === hashPin(id, String(pin), rec.salt));
}
export async function createPin(id, pin) {
  const salt = crypto.randomBytes(8).toString('hex');
  await hset('pins', id, { salt, hash: hashPin(id, String(pin), salt), at: Date.now() });
}
export async function resetPin(id) { await hset('pins', id, null); }

let cachedSecret = null;
async function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (cachedSecret) return cachedSecret;
  let v = await getJSON('session_secret');
  if (!v) { v = crypto.randomBytes(32).toString('hex'); await setJSON('session_secret', v); }
  return (cachedSecret = v);
}
async function sign(payload) {
  return crypto.createHmac('sha256', await secret()).update(payload).digest('base64url');
}

export async function makeToken(id) {
  const payload = `${id}.${Date.now() + MAX_AGE * 1000}`;
  return `${payload}.${await sign(payload)}`;
}

export async function readToken(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const payload = `${parts[0]}.${parts[1]}`;
  const good = await sign(payload);
  if (good.length !== parts[2].length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(parts[2]))) return null;
  if (Number(parts[1]) < Date.now()) return null;
  if (!TRIP.members.some((m) => m.id === parts[0])) return null;
  return parts[0];
}

export async function currentUser() {
  const jar = await cookies();
  try { return await readToken(jar.get(COOKIE)?.value); } catch { return null; }
}

export async function setSession(id) {
  const jar = await cookies();
  jar.set(COOKIE, await makeToken(id), { httpOnly: true, sameSite: 'lax', secure: Boolean(process.env.VERCEL), path: '/', maxAge: MAX_AGE });
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function requireUser() {
  const me = await currentUser();
  if (!me) throw Object.assign(new Error('Not logged in'), { status: 401 });
  return me;
}

export function handle(fn) {
  return async (req, ctx) => {
    try { return await fn(req, ctx); }
    catch (e) { console.error(e); return json({ error: e.message || 'Something went wrong' }, e.status || 500); }
  };
}
