'use client';
import { useEffect, useState } from 'react';
import { METHODS } from '../trip.config.js';
import { fmt, fmtRate, curMeta } from '../lib/money.js';
import { Sheet, Avatar, NumIn, Icon, catOf, uid, relTime } from './ui.js';
import { enablePush, pushSupport } from './NotifyBanner.js';

export default function Settings({ ctx }) {
  const { state, me, base } = ctx;
  const s = state.settings;
  const [upi, setUpi] = useState(s.upi?.[me] || '');
  const [markup, setMarkup] = useState(String(s.markupPct ?? 0));
  const [budget, setBudget] = useState(s.budgetPerPerson ? String(s.budgetPerPerson) : '');
  const [fixed, setFixed] = useState(s.fixedRates.map((r) => ({ ...r, rate: String(r.rate) })));
  const [support, setSupport] = useState('ssr');
  useEffect(() => setSupport(pushSupport()), []);
  const foreign = state.trip.currencies.filter((c) => c !== base);
  const isAdmin = me === state.trip.admin;
  const adminName = ctx.m(state.trip.admin)?.name;

  const saveRates = () => ctx.saveSettings({ markupPct: Number(markup) || 0, budgetPerPerson: Number(budget) || 0, fixedRates: fixed.map((r) => ({ ...r, rate: Number(r.rate) })) });

  const exportCsv = () => {
    const name = (id) => ctx.m(id)?.name || id;
    const head = ['Date', 'Type', 'Title', 'Category', 'Place', 'Amount', 'Currency', 'Rate', `Amount ${base}`, 'Method', 'Paid by', ...ctx.members.map((m) => `${m.name} share ${base}`), 'Added by', 'Reference', 'Note', 'Confirmed by'];
    const rows = state.entries.map((e) => [
      e.date, e.type === 'settle' ? 'Payment' : e.personal ? 'Personal' : 'Group', e.type === 'settle' ? `${name(e.from)} → ${name(e.to)}` : e.title,
      e.type === 'settle' ? '' : catOf(e.category).label, e.place || '', e.amount, e.currency, e.rate, (e.amount * e.rate).toFixed(2), e.method,
      e.type === 'settle' ? name(e.from) : Object.entries(e.paidBy).map(([k, v]) => `${name(k)} ${v}`).join(' + '),
      ...ctx.members.map((m) => (e.type === 'expense' && e.owed?.[m.id] ? (e.owed[m.id] * e.rate).toFixed(2) : '')), name(e.createdBy), e.reference || '', e.note || '', e.confirmedBy ? name(e.confirmedBy) : '',
    ]);
    const csv = [head, ...rows].map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `${state.trip.appName}-${state.trip.name.replace(/\s+/g, '-')}-expenses.csv`; a.click();
  };

  const logout = async () => { await fetch('/api/logout', { method: 'POST' }); localStorage.removeItem('ts_state_v1'); location.reload(); };

  return (
    <Sheet title="Settings" onClose={ctx.close}>
      <div className="card pad row">
        <Avatar m={ctx.m(me)} size="lg" />
        <div className="grow"><div className="display" style={{ fontSize: 22, fontWeight: 560 }}>{ctx.m(me)?.name}</div><div className="small muted">{isAdmin ? 'Admin · ' : ''}Logged in on this phone</div></div>
        <button className="btn sm ghost" onClick={logout}>Log out</button>
      </div>

      <div className="section-h"><h2>Your UPI ID</h2></div>
      <div className="card pad">
        <p className="small muted" style={{ margin: '0 0 8px' }}>So friends can pay you back from the Settle screen.</p>
        <div className="row">
          <input className="title-in grow" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@okhdfc" inputMode="email" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
          <button className="btn sm" onClick={() => ctx.saveSettings({ myUpi: upi })}>Save</button>
        </div>
      </div>

      <div className="section-h"><h2>Notifications</h2></div>
      <div className="card pad">
        {!state.push.enabled ? <p className="small muted" style={{ margin: 0 }}>Not configured on the server yet (add VAPID keys — see README).</p>
          : support === 'needs-install' ? <p className="small" style={{ margin: 0 }}>On iPhone, notifications only work from the installed app: <b>Share → Add to Home Screen</b>, then open it from your home screen.</p>
          : support === 'denied' ? <p className="small" style={{ margin: 0 }}>Blocked. Turn on in iPhone <b>Settings → Notifications → {state.trip.appName}</b>.</p>
          : state.push.subscribed && support === 'granted'
            ? <div className="row"><span className="grow small"><b className="pos">On</b> for this phone</span><button className="btn sm ghost" onClick={() => fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'test' }) }).then(() => ctx.showToast('Test sent'))}>Send test</button></div>
            : <div className="row"><span className="grow small">Get a ping for every add, edit and delete.</span><button className="btn sm" onClick={() => enablePush(ctx)}>Turn on</button></div>}
      </div>

      <div className="section-h"><h2>Exchange rates</h2><button onClick={ctx.refreshRates}><Icon n="refresh" s={16} /> Refresh</button></div>
      <div className="card pad">
        <div className="caps">Live mid-market · {state.rates.source}{state.rates.fetchedAt ? ` · ${relTime(state.rates.fetchedAt)}` : ''}</div>
        {foreign.map((c) => (
          <div key={c} className="kv"><span className="k">{curMeta(c).flag} 1 {c}</span><span className="v num">{state.rates.inrPer?.[c] ? fmt(state.rates.inrPer[c], base, { decimals: 4 }) : '—'}{c === 'LKR' && state.rates.inrPer?.[c] ? <span className="faint"> · ₹100 = Rs {Math.round(100 / state.rates.inrPer[c])}</span> : null}</span></div>
        ))}
        <hr className="sep" />
        {!isAdmin ? (
          <>
            <div className="kv"><span className="k">Markup on live rate</span><span className="v num">{s.markupPct || 0}%</span></div>
            {s.fixedRates.map((r) => (
              <div key={r.id} className="kv"><span className="k">🔒 {r.label}</span><span className="v num">1 {r.currency} = {fmt(r.rate, base, { decimals: 4 })}</span></div>
            ))}
            {s.budgetPerPerson > 0 && <div className="kv"><span className="k">Budget per person</span><span className="v num">{fmt(s.budgetPerPerson, base)}</span></div>}
            <p className="tiny faint" style={{ marginBottom: 0 }}>Only {adminName} (admin) can change these. You can still pick any rate on an individual expense.</p>
          </>
        ) : (<>
        <div className="row">
          <div className="grow"><div style={{ fontWeight: 650 }}>Default markup on live rate</div><div className="small muted">e.g. 3.5 for a typical Indian credit card's forex fee</div></div>
          <NumIn value={markup} onChange={setMarkup} style={{ width: 80 }} /><span className="muted">%</span>
        </div>
        <hr className="sep" />
        <div style={{ fontWeight: 650 }}>Locked rates</div>
        <div className="small muted" style={{ marginBottom: 6 }}>Rates you actually got at a money changer. Cash expenses in that currency use it. Any currency without a locked rate (or paid by card/UPI) uses the live rate at the moment it's added.</div>
        {fixed.map((r, i) => (
          <div key={r.id} className="row" style={{ marginTop: 8, gap: 6 }}>
            <select value={r.currency} onChange={(e) => setFixed(fixed.map((x, j) => (j === i ? { ...x, currency: e.target.value } : x)))} className="split-in" style={{ width: 78, textAlign: 'left', padding: '0 8px' }}>
              {[...new Set([r.currency, ...foreign, ...Object.keys(state.rates.inrPer || {}).sort()])].filter((c) => c !== base).map((c) => <option key={c}>{c}</option>)}
            </select>
            <input className="split-in grow" style={{ textAlign: 'left', width: 'auto', minWidth: 0 }} value={r.label} onChange={(e) => setFixed(fixed.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Label" />
            <NumIn value={r.rate} onChange={(v) => setFixed(fixed.map((x, j) => (j === i ? { ...x, rate: v } : x)))} style={{ width: 84 }} placeholder="₹" />
            <button className="faint" onClick={() => setFixed(fixed.filter((_, j) => j !== i))} aria-label="Remove"><Icon n="close" s={18} /></button>
          </div>
        ))}
        {fixed.some((r) => r.currency === 'LKR' && Number(r.rate)) && (
          <div className="tiny faint" style={{ marginTop: 6 }}>Tip: if ₹10,000 got you Rs 34,500, the rate is 10000 ÷ 34500 = 0.2899</div>
        )}
        <button className="btn sm ghost" style={{ marginTop: 10 }} onClick={() => setFixed([...fixed, { id: 'fx-' + uid().slice(-6), currency: foreign[0], label: 'Cash', rate: '' }])}>+ Add locked rate</button>
        <hr className="sep" />
        <div className="row">
          <div className="grow"><div style={{ fontWeight: 650 }}>Budget per person</div><div className="small muted">in {base}, optional</div></div>
          <NumIn value={budget} onChange={setBudget} decimal={false} style={{ width: 110 }} placeholder="0" />
        </div>
        <button className="btn" style={{ marginTop: 14 }} onClick={saveRates}>Save trip settings</button>
        <p className="tiny faint" style={{ marginBottom: 0 }}>Changing rates never alters expenses already saved — each one keeps the rate it was added with.</p>
        </>)}
      </div>

      {isAdmin && (
        <>
          <div className="section-h"><h2>People & PINs</h2></div>
          <div className="card list">
            {ctx.members.map((m) => <PinRow key={m.id} ctx={ctx} m={m} pin={state.pins?.[m.id]} me={me} />)}
          </div>
          <p className="tiny faint" style={{ margin: '8px 4px 0' }}>Share each PIN with that person. Setting a new PIN signs them out. One phone per person — logging in on a new phone signs out the old one.</p>
        </>
      )}

      <div className="section-h"><h2>Data</h2></div>
      <button className="btn ghost" onClick={exportCsv}><Icon n="download" s={19} /> Export all to CSV</button>
      <p className="tiny faint" style={{ textAlign: 'center', marginTop: 16 }}>Methods: {METHODS.map((m) => m.label).join(' · ')} · Rates: 1 unit = {base}</p>
    </Sheet>
  );
}

function PinRow({ ctx, m, pin, me }) {
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState('');
  const save = async () => {
    if (!/^\d{4}$/.test(val)) { ctx.showToast('PIN must be 4 digits'); return; }
    const ok = await ctx.saveSettings({ setPin: { id: m.id, pin: val } });
    if (ok) { setEdit(false); setVal(''); if (m.id === me) location.reload(); else ctx.load(); }
  };
  return (
    <div className="xfer">
      <Avatar m={m} />
      <div className="grow">
        <div style={{ fontWeight: 650 }}>{m.name}{m.id === me ? ' (you)' : ''}</div>
        <div className="small num" style={{ letterSpacing: '0.12em', fontWeight: 700, color: pin ? 'var(--ink)' : 'var(--neg)' }}>{pin || 'no PIN yet'}</div>
      </div>
      {edit ? (
        <>
          <NumIn value={val} onChange={(v) => setVal(v.slice(0, 4))} decimal={false} style={{ width: 80, textAlign: 'center' }} placeholder="0000" autoFocus />
          <button className="btn sm" onClick={save}>Save</button>
        </>
      ) : (
        <button className="btn sm ghost" onClick={() => setEdit(true)}>{pin ? 'Change' : 'Set PIN'}</button>
      )}
    </div>
  );
}
