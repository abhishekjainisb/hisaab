'use client';
import { useEffect, useState } from 'react';

function b64ToU8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export function pushSupport() {
  if (typeof window === 'undefined') return 'ssr';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (ios && !standalone) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.permission === 'granted' ? 'granted' : 'default';
}

export async function enablePush(ctx) {
  try {
    const key = ctx.state.push.publicKey;
    if (!key) { ctx.showToast('Notifications not configured on the server yet'); return false; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { ctx.showToast('Notifications blocked — enable in iPhone Settings'); return false; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
    const r = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'subscribe', subscription: sub.toJSON() }) });
    if (!r.ok) throw new Error('save failed');
    await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'test' }) });
    ctx.load();
    ctx.showToast('Notifications on 🔔');
    return true;
  } catch (e) {
    ctx.showToast('Couldn’t turn on notifications');
    return false;
  }
}

export default function NotifyBanner({ ctx }) {
  const [support, setSupport] = useState('ssr');
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    setSupport(pushSupport());
    setHidden(localStorage.getItem('ts_notify_dismiss') === '1');
  }, []);
  if (hidden || !ctx.state.push.enabled) return null;
  if (support === 'needs-install')
    return (
      <div className="card banner">
        <span className="e">📲</span>
        <div className="grow small"><b>Install the app</b><div className="muted">Tap <b>Share</b> <span aria-hidden>⬆︎</span> → <b>Add to Home Screen</b>, then open it from there to get notifications.</div></div>
        <button className="small faint" onClick={() => { localStorage.setItem('ts_notify_dismiss', '1'); setHidden(true); }}>✕</button>
      </div>
    );
  if (support === 'default' || (support === 'granted' && !ctx.state.push.subscribed))
    return (
      <div className="card banner">
        <span className="e">🔔</span>
        <div className="grow small"><b>Get pinged</b><div className="muted">when someone adds or edits an expense</div></div>
        <button className="btn sm" onClick={() => enablePush(ctx)}>Turn on</button>
      </div>
    );
  return null;
}
