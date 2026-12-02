import { clearSession, json, handle } from '../../../lib/auth.js';
export const dynamic = 'force-dynamic';
export const POST = handle(async () => { await clearSession(); return json({ ok: true }); });
