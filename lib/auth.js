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
// PINs are stored plainly (friends-only app) so the admin can see and share them.
export async function getPin(id) {
  const env = envPins();
  if (env[id]) return env[id];
  const rec = await hget('pins', id);
  return rec?.pin || null;
}
export async function hasPin(id) { return Boolean(await getPin(id)); }
export async function checkPin(id, pin) { const p = await getPin(id); return Boolean(p) && String(pin) === p; }
export async function setPin(id, pin) {
  await hset('pins', id, { pin: String(pin), at: Date.now() });
  await hset('sessions', id, null); // changing a PIN signs that person out everywhere
}
export const createPin = setPin;
export async function resetPin(id) { await hset('pins', id, null); await hset('sessions', id, null); }
export async function allPins() {
  const out = {};
  for (const m of TRIP.members) out[m.id] = await getPin(m.id);
  return out;
}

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
  const sid = crypto.randomBytes(6).toString('hex');
  await hset('sessions', id, sid); // newest login wins; older devices are signed out
  const payload = `${id}.${sid}.${Date.now() + MAX_AGE * 1000}`;
  return `${payload}.${await sign(payload)}`;
}

export async function readToken(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [id, sid, exp, sig] = parts;
  const good = await sign(`${id}.${sid}.${exp}`);
  if (good.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(sig))) return null;
  if (Number(exp) < Date.now()) return null;
  if (!TRIP.members.some((m) => m.id === id)) return null;
  if ((await hget('sessions', id)) !== sid) return null; // logged in on another device since
  return id;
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
