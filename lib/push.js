import webpush from 'web-push';
import { hgetall, hset, getJSON, setJSON } from './db.js';

// VAPID keys: env vars if provided, otherwise generated once and kept in the database.
let keys = null;
export async function vapid() {
  if (keys) return keys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  else {
    keys = await getJSON('vapid');
    if (!keys) { keys = webpush.generateVAPIDKeys(); await setJSON('vapid', keys); }
  }
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:trip-app@example.com', keys.publicKey, keys.privateKey);
  return keys;
}
export const pushEnabled = true;

/** subs are stored per member: { [memberId]: [subscription, ...] } (one per device) */
export async function saveSubscription(memberId, sub) {
  const all = await hgetall('subs');
  const mine = (all[memberId] || []).filter((s) => s.endpoint !== sub.endpoint);
  mine.push(sub);
  await hset('subs', memberId, mine.slice(-5));
}

export async function removeSubscription(memberId, endpoint) {
  const all = await hgetall('subs');
  await hset('subs', memberId, (all[memberId] || []).filter((s) => s.endpoint !== endpoint));
}

export async function hasSubscription(memberId) {
  const all = await hgetall('subs');
  return (all[memberId] || []).length > 0;
}

/** messages: [{ to: memberId, title, body, tag, url }] */
export async function sendPush(messages) {
  if (!messages.length) return;
  await vapid();
  const all = await hgetall('subs');
  const dead = {};
  await Promise.allSettled(
    messages.flatMap((m) =>
      (all[m.to] || []).map((sub) =>
        webpush
          .sendNotification(sub, JSON.stringify({ title: m.title, body: m.body, tag: m.tag, url: m.url || '/' }), { TTL: 60 * 60 * 24, urgency: 'normal' })
          .catch((err) => {
            if (err.statusCode === 404 || err.statusCode === 410) (dead[m.to] ||= []).push(sub.endpoint);
          })
      )
    )
  );
  for (const [id, endpoints] of Object.entries(dead)) {
    await hset('subs', id, (all[id] || []).filter((s) => !endpoints.includes(s.endpoint)));
  }
}
