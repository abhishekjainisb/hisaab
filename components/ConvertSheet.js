'use client';
import { useState } from 'react';
import { fmt } from '../lib/money.js';
import { suggestedPair } from '../lib/payback.js';
import { Sheet, Avatar, Icon, Check, catOf } from './ui.js';

/** Turn a mis-logged expense into a settlement (X paid Y back). */
export default function ConvertSheet({ ctx, entry: e }) {
  const { members, me, base } = ctx;
  const g = suggestedPair(e);
  const [from, setFrom] = useState(g.from);
  const [to, setTo] = useState(g.to || members.find((m) => m.id !== g.from)?.id);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  const name = (id) => (id === me ? 'You' : ctx.m(id)?.name);
  const exact = g.exact && from === g.from && to === g.to;
  const base_ = e.amount * e.rate;

  const Person = ({ id, label, onClick }) => (
    <button onClick={onClick} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flex: 1 }}>
      <Avatar m={ctx.m(id)} size="lg" />
      <span style={{ fontWeight: 700 }}>{name(id)}</span>
      <span className="tiny faint">{label} ▾</span>
    </button>
  );

  return (
    <Sheet title="Make it a payment" onClose={ctx.close}
      footer={<button className="btn" disabled={busy || !from || !to || from === to} onClick={async () => { setBusy(true); const ok = await ctx.convert(e, from, to); setBusy(false); if (ok) ctx.close(); }}>
        {busy ? 'Converting…' : `Convert to payment · ${fmt(e.amount, e.currency)}`}
      </button>}>
      <div className="card pad row" style={{ marginBottom: 14 }}>
        <span className="cat">{catOf(e.category).emoji}</span>
        <div className="grow"><div style={{ fontWeight: 650 }}>{e.title}</div><div className="small muted num">expense · {fmt(e.amount, e.currency)}{e.currency !== base ? ` (${fmt(base_, base)})` : ''}</div></div>
      </div>
      <div className="caps" style={{ textAlign: 'center' }}>Who paid whom back?</div>
      <div className="row" style={{ justifyContent: 'center', gap: 4, margin: '12px 0' }}>
        <Person id={from} label="paid" onClick={() => setPick('from')} />
        <button className="icon-btn" onClick={() => { setFrom(to); setTo(from); }} aria-label="Swap"><Icon n="swap" s={20} /></button>
        <Person id={to} label="received" onClick={() => setPick('to')} />
      </div>
      <div className="remain" style={{ background: exact ? 'var(--pos-soft)' : 'var(--neg-soft)', color: exact ? 'var(--pos)' : 'var(--neg)', textAlign: 'left', padding: 12 }}>
        {exact
          ? <>Balances stay exactly the same. It just stops counting as trip spending, so totals and charts become correct.</>
          : <>Balances will change: it becomes <b>{name(from)} paid {to === me ? 'you' : name(to)} {fmt(base_, base)}</b>, replacing the old split between {Object.keys(e.owed).map((id) => name(id)).join(', ')}.</>}
      </div>
      <p className="tiny faint" style={{ marginTop: 10 }}>The original expense is removed, the payment keeps the same amount, rate and date, and everyone involved is notified.</p>

      {pick && (
        <Sheet title={pick === 'from' ? 'Who paid?' : 'Who received?'} onClose={() => setPick(null)}>
          {members.map((m) => (
            <button key={m.id} className="chk" onClick={() => { pick === 'from' ? setFrom(m.id) : setTo(m.id); setPick(null); }}>
              <Avatar m={m} /><span className="grow" style={{ fontWeight: 650 }}>{name(m.id)}</span>
              <Check on={(pick === 'from' ? from : to) === m.id} radio />
            </button>
          ))}
        </Sheet>
      )}
    </Sheet>
  );
}
