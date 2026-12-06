import { requireUser, json, handle } from '../../../lib/auth.js';
import { saveEntry, deleteEntry, confirmSettle, convertToSettle } from '../../../lib/store.js';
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
  const body = await req.json();
  const { id, action } = body;
  if (action === 'confirm') return json({ entry: await confirmSettle(me, id) });
  if (action === 'convert') return json({ entry: await convertToSettle(me, body) });
  return json({ error: 'Unknown action' }, 400);
});
