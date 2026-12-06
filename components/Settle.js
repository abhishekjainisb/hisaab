'use client';
import { useState } from 'react';
import { fmt } from '../lib/money.js';
import { Avatar, Icon, Seg } from './ui.js';
import { EntryRow } from './Home.js';

export default function Settle({ ctx }) {
  const { L, me, base, state } = ctx;
  const [mode, setMode] = useState('simple');
  const list = (mode === 'simple' ? ctx.simple : L.detailed).filter((t) => ctx.isAdmin || t.from === me || t.to === me).slice().sort((a, b) => (b.from === me || b.to === me) - (a.from === me || a.to === me) || b.amount - a.amount);
  const payments = state.entries.filter((e) => e.type === 'settle');
  const name = (id) => (id === me ? 'You' : ctx.m(id)?.name);

  const share = async () => {
    const lines = (ctx.isAdmin ? L.simplified : ctx.simple).map((t) => `• ${ctx.m(t.from)?.name} → ${ctx.m(t.to)?.name}: ${fmt(t.amount, base)}`);
    const text = `${state.trip.appName} · ${state.trip.name} — settle up\n${lines.length ? lines.join('\n') : 'All settled 🎉'}${ctx.isAdmin ? `\n\nGroup spend: ${fmt(L.groupTotal, base)}` : ''}`;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); ctx.showToast('Copied — paste in WhatsApp'); } } catch {}
  };

  return (
    <div className="page">
      <div className="topbar">
        <div><h1>Settle up</h1><div className="sub">Everything converted to {base}</div></div>
        <button className="icon-btn" onClick={share} aria-label="Share summary"><Icon n="download" s={20} /></button>
      </div>

      <Seg value={mode} onChange={setMode} options={[{ value: 'simple', label: 'Simplified' }, { value: 'detailed', label: 'Who owes whom' }]} />
      <p className="small muted" style={{ margin: '10px 4px 12px' }}>
        {!ctx.isAdmin ? (mode === 'simple'
          ? 'Fewest payments for the whole group. You may be asked to pay someone you never split with directly — it nets out across everyone.'
          : 'Direct debts with each person, from the expenses you shared with them.') : mode === 'simple'
          ? `Fewest payments to clear everything${L.detailed.length > L.simplified.length ? ` — ${L.simplified.length} instead of ${L.detailed.length}` : ''}.`
          : 'Direct debts between each pair, netted. Use this if people prefer to pay back exactly who covered them.'}
      </p>

      {list.length === 0 ? (
        <div className="card empty"><div className="e">🎉</div><h3>All settled</h3><p>Nobody owes anybody.</p></div>
      ) : (
        <div className="card list">
          {list.map((t, i) => {
            const mine = t.from === me || t.to === me;
            return (
              <div key={i} className={`xfer ${mine ? 'mine' : ''}`}>
                <Avatar m={ctx.m(t.from)} />
                <span className="arrow"><Icon n="arrow" s={18} /></span>
                <Avatar m={ctx.m(t.to)} />
                <div className="grow" style={{ marginLeft: 4 }}>
                  <div style={{ fontWeight: 650, fontSize: 14.5, lineHeight: 1.25 }}>{name(t.from)} {t.from === me ? 'pay' : 'pays'} {t.to === me ? 'you' : name(t.to)}</div>
                  <div className={`num ${t.from === me ? 'neg' : t.to === me ? 'pos' : ''}`} style={{ fontWeight: 750, fontSize: 17 }}>{fmt(t.amount, base)}</div>
                </div>
                <button className="btn sm ghost" onClick={() => ctx.open('settle', { from: t.from, to: t.to, amount: t.amount })}>Record</button>
              </div>
            );
          })}
        </div>
      )}

      <div className="section-h"><h2>{ctx.isAdmin ? 'Balances' : 'Your totals'}</h2></div>
      <div className="card list">
        {ctx.members.filter((m) => ctx.isAdmin || m.id === me).map((m) => (
          <div key={m.id} className="xfer">
            <Avatar m={m} />
            <div className="grow">
              <div style={{ fontWeight: 650 }}>{m.id === me ? 'You' : m.name}</div>
              <div className="tiny faint num">paid {fmt(L.paid[m.id], base)} · share {fmt(L.share[m.id], base)}</div>
            </div>
            <div className={`num ${L.net[m.id] > 0.5 ? 'pos' : L.net[m.id] < -0.5 ? 'neg' : 'faint'}`} style={{ fontWeight: 750 }}>
              {Math.abs(L.net[m.id]) < 0.5 ? 'settled' : fmt(L.net[m.id], base, { sign: true })}
            </div>
          </div>
        ))}
      </div>

      <div className="section-h"><h2>Payments made</h2><button onClick={() => ctx.open('settle', {})}>+ Record</button></div>
      {payments.length ? <div className="card list">{payments.map((e) => <EntryRow key={e.id} e={e} ctx={ctx} />)}</div> : <p className="small muted" style={{ margin: '0 4px' }}>No payments recorded yet.</p>}
    </div>
  );
}
