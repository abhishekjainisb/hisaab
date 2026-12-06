'use client';
import { useState } from 'react';
import { fmt } from '../lib/money.js';
import { Avatar, Icon, catOf, dayLabel, todayISO } from './ui.js';
import NotifyBanner from './NotifyBanner.js';
import { FrontSeatCard } from './FrontSeat.js';

export function tripDay(trip) {
  const t = new Date(todayISO() + 'T12:00:00');
  const s = new Date(trip.startDate + 'T12:00:00'), e = new Date(trip.endDate + 'T12:00:00');
  const total = Math.round((e - s) / 86400000) + 1;
  const n = Math.round((t - s) / 86400000) + 1;
  if (n < 1) return { label: `Starts in ${1 - n} day${1 - n === 1 ? '' : 's'}`, total, n: 0 };
  if (n > total) return { label: 'Trip complete', total, n: total };
  return { label: `Day ${n} of ${total}`, total, n };
}

export function myEffect(e, me) {
  if (e.type === 'settle') {
    if (e.from === me) return { cls: 'pos', a: e.amount * e.rate, t: 'you paid' };
    if (e.to === me) return { cls: 'neg', a: e.amount * e.rate, t: 'you received' };
    return { cls: 'faint', a: 0, t: '' };
  }
  if (e.personal) return e.createdBy === me ? { cls: 'faint', a: e.amount * e.rate, t: 'personal' } : { cls: 'faint', a: 0, t: 'their personal' };
  const paid = (e.paidBy?.[me] || 0) * e.rate;
  const owed = (e.owed?.[me] || 0) * e.rate;
  const d = paid - owed;
  if (d > 0.5) return { cls: 'pos', a: d, t: 'you lent' };
  if (d < -0.5) return { cls: 'neg', a: -d, t: 'you owe' };
  if (owed > 0.5) return { cls: 'faint', a: owed, t: 'your share' };
  return { cls: 'faint', a: 0, t: 'not involved' };
}

export function EntryRow({ e, ctx }) {
  const { me, base } = ctx;
  const ef = myEffect(e, me);
  if (e.type === 'settle') {
    return (
      <button className="item" onClick={() => ctx.open('detail', e)}>
        <span className="cat" style={{ background: 'var(--accent-soft)' }}>💸</span>
        <div className="grow">
          <div className="t ellip">{e.from === me ? 'You' : ctx.m(e.from)?.name} paid {e.to === me ? 'you' : ctx.m(e.to)?.name}</div>
          <div className="s ellip">{e.method === 'upi' ? 'UPI' : e.method === 'bank' ? 'Bank' : e.method[0].toUpperCase() + e.method.slice(1)}{e.reference ? ` · ${e.reference}` : ''} · {e.confirmedBy ? <span className="pos">confirmed ✓</span> : e.to === me ? <span className="neg" style={{ fontWeight: 700 }}>tap to confirm</span> : 'unconfirmed'}</div>
        </div>
        <div className="r"><div className="a num">{fmt(e.amount * e.rate, base)}</div>{e.currency !== base && <div className="b faint num">{fmt(e.amount, e.currency)}</div>}</div>
      </button>
    );
  }
  const c = catOf(e.category);
  const payers = Object.keys(e.paidBy || {});
  const who = e.personal ? (e.createdBy === me ? 'Just you' : `${ctx.m(e.createdBy)?.name} · personal`) : payers.length > 1 ? `${payers.length} people paid` : `${payers[0] === me ? 'You' : ctx.m(payers[0])?.name} paid`;
  return (
    <button className="item" onClick={() => ctx.open('detail', e)}>
      <span className="cat">{c.emoji}</span>
      <div className="grow">
        <div className="t ellip">{e.title}</div>
        <div className="s ellip num">{who} {fmt(e.amount, e.currency)}{e.place ? ` · ${e.place}` : ''}</div>
      </div>
      <div className="r">
        <div className={`b ${ef.cls}`} style={{ fontWeight: 650 }}>{ef.t}</div>
        {ef.a > 0 && <div className={`a num ${ef.cls === 'faint' ? '' : ef.cls}`}>{fmt(ef.a, base)}</div>}
      </div>
    </button>
  );
}

export function groupByDay(entries) {
  const out = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last && last.date === e.date) last.items.push(e);
    else out.push({ date: e.date, items: [e] });
  }
  return out;
}

export default function Home({ ctx, pending }) {
  const { state, me, L, base } = ctx;
  const [filter, setFilter] = useState('all');
  const meM = ctx.m(me);
  const net = L.net[me] || 0;
  const myCost = (L.share[me] || 0) + (L.personal[me] || 0);
  const day = tripDay(state.trip);
  const budget = state.settings.budgetPerPerson;
  const heroCls = net > 0.5 ? '' : net < -0.5 ? 'owe' : 'even';

  const list = state.entries.filter((e) => {
    if (filter === 'mine') return e.type === 'settle' ? e.from === me || e.to === me : e.personal ? e.createdBy === me : e.paidBy?.[me] || e.owed?.[me];
    if (filter === 'personal') return e.personal && e.createdBy === me;
    if (filter === 'group') return !e.personal;
    return true;
  });

  return (
    <div className="page">
      <div className="topbar">
        <div>
          <h1>{state.trip.appName}</h1>
          <div className="sub"><span className="pill sm accent">{state.trip.name} · {day.label}</span>{pending > 0 && <span className="sync"><Icon n="cloud" s={14} /> {pending} to sync</span>}</div>
        </div>
        <button onClick={() => ctx.open('settings')} aria-label="Settings" style={{ position: 'relative' }}>
          <Avatar m={meM} ring />
        </button>
      </div>

      <NotifyBanner ctx={ctx} />

      <div className={`hero ${heroCls}`}>
        <div className="lbl">{net > 0.5 ? 'You get back' : net < -0.5 ? 'You owe' : 'You’re all square'}</div>
        <div className="big num">{Math.abs(net) > 0.5 ? fmt(Math.abs(net), base) : '✓'}</div>
        <div className="small" style={{ opacity: 0.8, position: 'relative', zIndex: 1 }}>
          {ctx.simple.filter((t) => t.from === me || t.to === me).slice(0, 3).map((t, i) => (
            <span key={i}>{i ? ' · ' : ''}{t.from === me ? `pay ${ctx.m(t.to)?.name}` : `${ctx.m(t.from)?.name} pays you`} {fmt(t.amount, base)}</span>
          ))}
        </div>
        <div className="row2">
          <button className="chip" onClick={() => ctx.setTab('settle')}>Settle up →</button>
          <button className="chip" onClick={() => ctx.open('add', { personal: true })}>+ Personal spend</button>
        </div>
      </div>

      <FrontSeatCard ctx={ctx} />

      <div className="stats">
        <div className="card stat">
          <div className="k">Your trip cost</div>
          <div className="v num">{fmt(myCost, base)}</div>
          <div className="s">{budget ? `${Math.round((myCost / budget) * 100)}% of ${fmt(budget, base, { compact: true })} budget` : `incl. ${fmt(L.personal[me] || 0, base)} personal`}</div>
          {budget > 0 && <div className="track" style={{ marginTop: 8 }}><div className="fill" style={{ width: `${Math.min(100, (myCost / budget) * 100)}%`, background: myCost > budget ? 'var(--neg)' : 'var(--accent)' }} /></div>}
        </div>
        <div className="card stat">
          <div className="k">{ctx.seeAll ? 'Group spend' : 'Shared spends you\u2019re in'}</div>
          <div className="v num">{fmt(L.groupTotal, base)}</div>
          <div className="s">{day.n > 0 ? `${fmt(L.groupTotal / Math.max(1, day.n), base, { compact: true })} / day so far` : `${state.entries.filter((e) => e.type === 'expense' && !e.personal).length} shared expenses`}</div>
        </div>
      </div>

      <div className="section-h"><h2>{ctx.seeAll ? 'Everyone' : 'You & each friend'}</h2><button onClick={() => ctx.setTab('settle')}>Settle up</button></div>
      <div className="people">
        {ctx.seeAll ? null : ctx.members.filter((m) => m.id !== me).map((m) => {
          const owe = ctx.simple.find((t) => t.from === me && t.to === m.id)?.amount || 0;
          const get = ctx.simple.find((t) => t.from === m.id && t.to === me)?.amount || 0;
          const v = get - owe;
          return (
            <div key={m.id} className="card person">
              <div className="row"><Avatar m={m} size="sm" /><span className="ellip" style={{ fontWeight: 650, fontSize: 14 }}>{m.name}</span></div>
              <div className={`amt num ${v > 0.5 ? 'pos' : v < -0.5 ? 'neg' : 'faint'}`}>{Math.abs(v) < 0.5 ? 'settled' : fmt(Math.abs(v), base)}</div>
              <div className="tiny faint">{v > 0.5 ? 'owes you' : v < -0.5 ? 'you owe' : 'nothing due'}</div>
            </div>
          );
        })}
        {ctx.seeAll && ctx.members.map((m) => {
          const v = L.net[m.id] || 0;
          return (
            <div key={m.id} className="card person">
              <div className="row"><Avatar m={m} size="sm" /><span className="ellip" style={{ fontWeight: 650, fontSize: 14 }}>{m.id === me ? 'You' : m.name}</span></div>
              <div className={`amt num ${v > 0.5 ? 'pos' : v < -0.5 ? 'neg' : 'faint'}`}>{Math.abs(v) < 0.5 ? 'settled' : fmt(v, base, { sign: true })}</div>
              <div className="tiny faint">paid {fmt(L.paid[m.id] || 0, base, { compact: true })}</div>
            </div>
          );
        })}
      </div>

      <div className="section-h"><h2>Expenses</h2></div>
      <div className="seg" style={{ marginBottom: 4 }}>
        {[['all', 'All'], ['mine', 'Involving me'], ['group', 'Group'], ['personal', 'Personal']].map(([v, l]) => (
          <button key={v} className={filter === v ? 'on' : ''} onClick={() => setFilter(v)}>{l}</button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="empty">
          <div className="e">🛺</div>
          <h3>{filter === 'personal' ? 'No personal spends yet' : 'Nothing here yet'}</h3>
          <p>Tap <b>+</b> to add the first one. It takes about five seconds.</p>
        </div>
      ) : (
        groupByDay(list).map((g) => {
          const dayTotal = g.items.filter((e) => e.type === 'expense' && !e.personal).reduce((s, e) => s + e.amount * e.rate, 0);
          return (
            <div key={g.date}>
              <div className="day-h"><span>{dayLabel(g.date)}</span>{dayTotal > 0 && <span className="num">{fmt(dayTotal, base)}</span>}</div>
              <div className="card list">{g.items.map((e) => <EntryRow key={e.id} e={e} ctx={ctx} />)}</div>
            </div>
          );
        })
      )}
    </div>
  );
}
