import { TRIP } from '../../../trip.config.js';
import { hasPin, checkPin, createPin, setSession, json, handle } from '../../../lib/auth.js';
import { incrEx, getCount, del } from '../../../lib/db.js';

export const dynamic = 'force-dynamic';

export const POST = handle(async (req) => {
  const { id, pin, create } = await req.json();
  const member = TRIP.members.find((m) => m.id === id);
  if (!member) return json({ error: 'Unknown person' }, 400);
  const exists = await hasPin(id);
  if (pin == null) return json({ hasPin: exists }); // step 1: does this person have a PIN yet?
  if (!/^\d{4}$/.test(String(pin))) return json({ error: 'PIN must be 4 digits' }, 400);
  if (create) {
    if (exists) return json({ error: 'A PIN already exists. Ask the admin to reset it.' }, 409);
    await createPin(id, pin);
    await setSession(id);
    return json({ ok: true });
  }
  if (!exists) return json({ hasPin: false });
  const fails = await getCount('fail:' + id);
  if (fails >= 6) return json({ error: 'Too many wrong tries. Wait 15 minutes.' }, 429);
  if (!(await checkPin(id, pin))) {
    const n = await incrEx('fail:' + id, 15 * 60);
    return json({ error: n >= 6 ? 'Locked for 15 minutes' : `Wrong PIN · ${6 - n} tries left` }, 401);
  }
  await del('fail:' + id);
  await setSession(id);
  return json({ ok: true });
});
