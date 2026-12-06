'use client';
import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { ledger } from '../lib/money.js';
import { Icon } from './ui.js';
import Home from './Home.js';
import Activity from './Activity.js';
import Insights from './Insights.js';
import Settle from './Settle.js';
import AddExpense from './AddExpense.js';
import EntryDetail from './EntryDetail.js';
import SettleForm from './SettleForm.js';
import Settings from './Settings.js';
import FrontSeat from './FrontSeat.js';
import ConvertSheet from './ConvertSheet.js';

const CACHE = 'ts_state_v1';
const OUTBOX = 'ts_outbox_v1';
const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export default function App({ initial, me }) {
  const [state, setState] = useState(initial);
  const [tab, setTab] = useState('home');
  const [sheet, setSheet] = useState(null); // {kind, data}
  const [toast, setToast] = useState(null);
  const [pending, setPending] = useState(0);
  const [seenAt, setSeenAt] = useState(0);
  const toastTimer = useRef();

  const showToast = useCallback((msg, action) => {
    clearTimeout(toastTimer.current);
    setToast({ msg, action });
    toastTimer.current = setTimeout(() => setToast(null), action ? 5000 : 2600);
  }, []);

  // ── Sync ──────────────────────────────────────────
  const applyOutbox = useCallback((s) => {
    const box = readLS(OUTBOX, []);
    if (!s || !box.length) return s;
    let entries = [...s.entries];
    for (const op of box) {
      entries = entries.filter((e) => e.id !== (op.entry?.id || op.id));
      if (op.op === 'put') entries.unshift(op.entry);
    }
    return { ...s, entries };
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/state', { cache: 'no-store' });
      if (r.status === 401) { localStorage.setItem('ts_kicked', '1'); location.reload(); return; }
      if (!r.ok) return;
      const s = await r.json();
      writeLS(CACHE, s);
      setState(applyOutbox(s));
    } catch {}
  }, [applyOutbox]);

  const flush = useCallback(async () => {
    let box = readLS(OUTBOX, []);
    setPending(box.length);
    if (!box.length) return;
    while (box.length) {
      const op = box[0];
      try {
        const r = op.op === 'put'
          ? await fetch('/api/entries', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(op.entry) })
          : await fetch('/api/entries?id=' + encodeURIComponent(op.id), { method: 'DELETE' });
        if (r.status >= 500) break; // try later
        if (!r.ok) { const j = await r.json().catch(() => ({})); showToast('Couldn’t sync: ' + (j.error || r.status)); }
      } catch { break; }
      box = box.slice(1);
      writeLS(OUTBOX, box);
    }
    setPending(box.length);
    if (!box.length) load();
  }, [load, showToast]);

  useEffect(() => {
    setSeenAt(Number(localStorage.getItem('ts_seen') || 0));
    if (!initial) { const c = readLS(CACHE, null); if (c) setState(applyOutbox(c)); }
    else { writeLS(CACHE, initial); setState(applyOutbox(initial)); }
    flush();
    if (new URLSearchParams(location.search).get('seat')) { setSheet({ kind: 'seat' }); history.replaceState(null, '', '/'); }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
      navigator.serviceWorker.addEventListener('message', (e) => e.data === 'refresh' && load());
    }
    const onVis = () => document.visibilityState === 'visible' && (flush(), load());
    const onOnline = () => flush();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onOnline);
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 30000);
    return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onOnline); clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const queue = useCallback(async (op) => {
    const box = [...readLS(OUTBOX, []), op];
    writeLS(OUTBOX, box);
    setPending(box.length);
    await flush();
    if (readLS(OUTBOX, []).length) showToast('Saved on this phone · will sync when online');
  }, [flush, showToast]);

  const save = useCallback(async (entry) => {
    setState((s) => ({ ...s, entries: [entry, ...s.entries.filter((e) => e.id !== entry.id)] }));
    await queue({ op: 'put', entry });
  }, [queue]);

  const remove = useCallback(async (entry) => {
    setState((s) => ({ ...s, entries: s.entries.filter((e) => e.id !== entry.id) }));
    showToast(`Deleted “${entry.title || 'payment'}”`, { label: 'Undo', run: () => save({ ...entry, id: entry.id + 'r' }) });
    await queue({ op: 'del', id: entry.id });
  }, [queue, save, showToast]);

  const confirmPayment = useCallback(async (entry) => {
    setState((s) => ({ ...s, entries: s.entries.map((e) => (e.id === entry.id ? { ...e, confirmedBy: me, confirmedAt: Date.now() } : e)) }));
    try {
      const r = await fetch('/api/entries', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: entry.id, action: 'confirm' }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      showToast('Confirmed — ' + (state?.members.find((m) => m.id === entry.from)?.name || '') + ' has been notified');
      load();
    } catch (e) { showToast(e.message || 'Offline — try again'); load(); }
  }, [me, load, showToast, state?.members]);

  const convert = useCallback(async (entry, from, to) => {
    try {
      const r = await fetch('/api/entries', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: entry.id, action: 'convert', from, to }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      showToast('Fixed — it\u2019s now a payment, not an expense');
      await load();
      return true;
    } catch (e) { showToast(e.message === 'Failed to fetch' ? 'Needs internet — try again when online' : e.message || 'Couldn\u2019t convert'); return false; }
  }, [load, showToast]);

  const saveSettings = useCallback(async (patch) => {
    const r = await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
    const j = await r.json();
    if (!r.ok) { showToast(j.error || 'Failed'); return false; }
    setState((s) => ({ ...s, settings: j.settings }));
    showToast('Saved');
    return true;
  }, [showToast]);

  const refreshRates = useCallback(async () => {
    try {
      const r = await fetch('/api/rates', { method: 'POST' });
      const rates = await r.json();
      if (r.ok) { setState((s) => ({ ...s, rates })); showToast('Rates updated'); }
    } catch { showToast('Offline — using last rates'); }
  }, [showToast]);

  const memberIds = useMemo(() => state?.members.map((m) => m.id) || [], [state?.members]);
  const L = useMemo(() => (state ? ledger(state.entries, memberIds) : null), [state, memberIds]);

  if (!state)
    return <div className="app"><div className="empty"><div className="e">🌴</div><h3>Can't reach the server</h3><p>Check your connection and reopen the app.</p><button className="btn sm" onClick={load}>Try again</button></div></div>;

  const ctx = {
    state, me, L, base: state.trip.base, isAdmin: me === state.trip.admin,
    // Fewest-payments plan: admin computes it locally from everything; others get their lines from the server
    seeAll: true, // open book: everyone sees all transactions; only admin powers stay with the admin
    simple: L.simplified,
    members: state.members,
    m: (id) => state.members.find((x) => x.id === id),
    save, remove, saveSettings, confirmPayment, convert, refreshRates, showToast, load,
    open: (kind, data) => setSheet({ kind, data }),
    close: () => setSheet(null),
    setTab,
  };

  const unread = state.activity.filter((a) => a.actor !== me && a.at > seenAt).length;
  const goTab = (t) => {
    if (t === 'activity') { const now = Date.now(); localStorage.setItem('ts_seen', String(now)); setTimeout(() => setSeenAt(now), 1500); }
    setTab(t); window.scrollTo(0, 0);
  };

  return (
    <div className="app">
      {tab === 'home' && <Home ctx={ctx} pending={pending} />}
      {tab === 'activity' && <Activity ctx={ctx} seenAt={seenAt} />}
      {tab === 'insights' && <Insights ctx={ctx} />}
      {tab === 'settle' && <Settle ctx={ctx} />}

      <nav className="tabbar">
        <div className="tabbar-in">
          <TabBtn id="home" icon="home" label="Trip" tab={tab} go={goTab} />
          <TabBtn id="activity" icon="bell" label="Activity" tab={tab} go={goTab} dot={unread > 0} />
          <button className="fab" onClick={() => ctx.open('add')} aria-label="Add expense"><Icon n="plus" s={28} w={2.6} /></button>
          <TabBtn id="insights" icon="chart" label="Insights" tab={tab} go={goTab} />
          <TabBtn id="settle" icon="swap" label="Settle up" tab={tab} go={goTab} />
        </div>
      </nav>

      {sheet?.kind === 'add' && <AddExpense ctx={ctx} editing={sheet.data} />}
      {sheet?.kind === 'detail' && <EntryDetail ctx={ctx} entry={sheet.data} />}
      {sheet?.kind === 'settle' && <SettleForm ctx={ctx} prefill={sheet.data} />}
      {sheet?.kind === 'settings' && <Settings ctx={ctx} />}
      {sheet?.kind === 'seat' && <FrontSeat ctx={ctx} />}
      {sheet?.kind === 'convert' && <ConvertSheet ctx={ctx} entry={sheet.data} />}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.action && <button onClick={() => { toast.action.run(); setToast(null); }}>{toast.action.label}</button>}
        </div>
      )}
    </div>
  );
}

function TabBtn({ id, icon, label, tab, go, dot }) {
  return (
    <button className={`tab ${tab === id ? 'on' : ''}`} onClick={() => go(id)}>
      <Icon n={icon} s={23} w={tab === id ? 2.3 : 1.9} />
      {label}
      {dot && <span className="dot" />}
    </button>
  );
}
