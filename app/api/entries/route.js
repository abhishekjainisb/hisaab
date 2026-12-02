import { requireUser, json, handle } from '../../../lib/auth.js';
import { saveEntry, deleteEntry, confirmSettle } from '../../../lib/store.js';
export const dynamic = 'force-dynamic';
// Upsert (id is generated on the phone, so offline retries are safe/idempotent)
export const PUT = handle(async (req) => json({ entry: await saveEntry(await requireUser(), await req.json()) }));
export const DELETE = handle(async (req) => {
  const me = await requireUser();
  const id = new URL(req.url).searchParams.get('id');
  return json(await deleteEntry(me, id));
});
export const PATCH = handle(async (req) => {
  const me = await requireUser();
  const { id, action } = await req.json();
  if (action === 'confirm') return json({ entry: await confirmSettle(me, id) });
  return json({ error: 'Unknown action' }, 400);
});
