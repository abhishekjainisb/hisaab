import { requireUser, json, handle } from '../../../lib/auth.js';
import { saveSubscription, removeSubscription, sendPush } from '../../../lib/push.js';
export const dynamic = 'force-dynamic';
export const POST = handle(async (req) => {
  const me = await requireUser();
  const { action, subscription, endpoint } = await req.json();
  if (action === 'subscribe') { await saveSubscription(me, subscription); return json({ ok: true }); }
  if (action === 'unsubscribe') { await removeSubscription(me, endpoint); return json({ ok: true }); }
  if (action === 'test') { await sendPush([{ to: me, title: 'Notifications are on ✅', body: 'You’ll get a ping whenever someone adds or edits an expense.', tag: 'test' }]); return json({ ok: true }); }
  return json({ error: 'Unknown action' }, 400);
});
