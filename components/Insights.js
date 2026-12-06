'use client';
import { useMemo, useState } from 'react';
import { CATEGORIES, METHODS } from '../trip.config.js';
import { fmt, curMeta } from '../lib/money.js';
import { Seg, Avatar, catOf, dayLabel, todayISO } from './ui.js';
import { EntryRow } from './Home.js';

const SERIES = ['#257de0', '#f47230', '#00b894', '#d28e05']; // categorical slots 1–4

export default function Insights({ ctx }) {
  const { state, me, L, base } = ctx;
  const [scope, setScope] = useState('group');
  const [selDay, setSelDay] = useState(null);

  const rows = useMemo(() => {
    // Each row: { e, v } — v = base-currency value that counts for this scope
    const out = [];
    for (const e of state.entries) {
      if (e.type !== 'expense') continue;
      if (scope === 'group') { if (!e.personal) out.push({ e, v: e.amount * e.rate }); }
      else if (e.personal) { if (e.createdBy === me) out.push({ e, v: e.amount * e.rate }); }
      else if (e.owed?.[me]) out.push({ e, v: e.owed[me] * e.rate });
    }
    return out;
  }, [state.entries, scope, me]);

  const total = rows.reduce((s, r) => s + r.v, 0);
  const sumBy = (key) => {
    const m = {};
    rows.forEach((r) => { const k = key(r.e); m[k] = (m[k] || 0) + r.v; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  const byCat = sumBy((e) => e.category);
  const byMethod = sumBy((e) => e.method);
  const byPlace = sumBy((e) => e.place || '—').filter(([k]) => k !== '—');
  const byCurrency = {};
  rows.forEach(({ e }) => { byCurrency[e.currency] = (byCurrency[e.currency] || 0) + (scope === 'group' ? e.amount : e.personal ? e.amount : e.owed[me]); });

  // daily series across the trip window (or the span of entries)
  const days = useMemo(() => {
    // Trip window (up to today once the trip is under way), plus a "Before" bar for pre-trip bookings and "After" for late entries
    const start = state.trip.startDate;
    let end = state.trip.endDate;
    const t = todayISO();
    if (t >= start && t < end) end = t;
    const sum = (f) => rows.filter((r) => f(r.e.date)).reduce((s, r) => s + r.v, 0);
    const out = [];
    const pre = sum((d) => d < start);
    if (pre) out.push({ iso: 'pre', label: 'Before', v: pre });
    for (let d = new Date(start + 'T12:00:00'); d <= new Date(end + 'T12:00:00') && out.length < 40; d.setDate(d.getDate() + 1)) {
      const iso = d.toISOString().slice(0, 10);
      out.push({ iso, label: String(d.getDate()), v: sum((x) => x === iso) });
    }
    const post = sum((d) => d > end);
    if (post) out.push({ iso: 'post', label: 'Later', v: post });
    return out;
  }, [rows, state.trip]);
  const activeDays = days.filter((d) => d.v > 0 && d.iso.length === 10).length || 1;
  const maxDay = Math.max(1, ...days.map((d) => d.v));
  const top = [...rows].sort((a, b) => b.v - a.v).slice(0, 5);
  const maxPP = Math.max(1, ...ctx.members.map((m) => Math.max(L.paid[m.id], L.share[m.id])));

  return (
    <div className="page">
      <div className="topbar"><div><h1>Insights</h1><div className="sub">All amounts in {base}</div></div></div>
      <Seg value={scope} onChange={setScope} options={[{ value: 'group', label: ctx.seeAll ? 'Whole group' : 'Shared with me' }, { value: 'me', label: 'My spending' }]} />

      <div className="stats">
        <div className="card stat"><div className="k">{scope === 'group' ? (ctx.seeAll ? 'Group total' : 'Shared total') : 'My trip cost'}</div><div className="v num">{fmt(total, base)}</div><div className="s">{rows.length} expenses</div></div>
        <div className="card stat"><div className="k">Per spending day</div><div className="v num">{fmt(total / activeDays, base)}</div><div className="s">{scope === 'group' && ctx.seeAll ? `${fmt(total / activeDays / ctx.members.length, base)} per head` : `${activeDays} day${activeDays > 1 ? 's' : ''}`}</div></div>
      </div>

      {!rows.length ? (
        <div className="empty"><div className="e">📊</div><h3>No data yet</h3><p>Charts fill in as you add expenses.</p></div>
      ) : (
        <>
          <div className="section-h"><h2>By category</h2></div>
          <div className="card pad">
            {byCat.map(([id, v]) => {
              const c = catOf(id);
              return (
                <div key={id} className="bar-row">
                  <span style={{ fontSize: 20 }}>{c.emoji}</span>
                  <div>
                    <div className="lbl"><span>{c.label}</span><span className="num muted">{Math.round((v / total) * 100)}%</span></div>
                    <div className="track"><div className="fill" style={{ width: `${(v / byCat[0][1]) * 100}%` }} /></div>
                  </div>
                  <span className="num" style={{ fontWeight: 700, fontSize: 14, minWidth: 70, textAlign: 'right' }}>{fmt(v, base)}</span>
                </div>
              );
            })}
          </div>

          <div className="section-h"><h2>Day by day</h2>{selDay && <span className="small muted">{selDay.iso === 'pre' ? 'Before trip' : selDay.iso === 'post' ? 'Later' : dayLabel(selDay.iso)}: <b className="num" style={{ color: 'var(--ink)' }}>{fmt(selDay.v, base)}</b></span>}</div>
          <div className="card pad">
            <div className="vbars">
              {days.map((d, i) => (
                <button key={d.iso} className={`vbar ${selDay?.iso === d.iso ? 'sel' : ''}`} onClick={() => setSelDay(selDay?.iso === d.iso ? null : d)} aria-label={`${d.iso}: ${fmt(d.v, base)}`}>
                  {selDay?.iso === d.iso && <span className="tip num" style={{ top: `${100 - (d.v / maxDay) * 100 - 8}%` }}>{fmt(d.v, base, { compact: true })}</span>}
                  <span className="b" style={{ height: `${(d.v / maxDay) * 100}%`, animationDelay: `${i * 25}ms`, opacity: d.v ? 1 : 0.25 }} />
                  <span className="d">{d.label}</span>
                </button>
              ))}
            </div>
          </div>

          {scope === 'group' && ctx.seeAll && (
            <>
              <div className="section-h"><h2>Paid vs used</h2></div>
              <div className="card pad">
                <div className="legend" style={{ marginTop: 0, marginBottom: 6 }}><span><i style={{ background: 'var(--accent)' }} />Paid out of pocket</span><span><i style={{ background: 'var(--saffron)' }} />Their share of costs</span></div>
                {ctx.members.map((m) => (
                  <div key={m.id} className="pp">
                    <Avatar m={m} size="sm" />
                    <div>
                      <div className="row small" style={{ justifyContent: 'space-between', fontWeight: 650, marginBottom: 4 }}><span>{m.id === me ? 'You' : m.name}</span><span className="num muted">{fmt(L.paid[m.id], base)} / {fmt(L.share[m.id], base)}</span></div>
                      <div className="bars">
                        <div className="track"><div className="fill" style={{ width: `${(L.paid[m.id] / maxPP) * 100}%` }} /></div>
                        <div className="track"><div className="fill" style={{ width: `${(L.share[m.id] / maxPP) * 100}%`, background: 'var(--saffron)' }} /></div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="section-h"><h2>Cash vs card</h2></div>
          <div className="card pad">
            <div className="stack">
              {byMethod.map(([id, v], i) => <span key={id} style={{ width: `${(v / total) * 100}%`, background: SERIES[i % 4] }} />)}
            </div>
            <div className="legend">
              {byMethod.map(([id, v], i) => <span key={id}><i style={{ background: SERIES[i % 4] }} />{METHODS.find((x) => x.id === id)?.label} <b className="num" style={{ color: 'var(--ink)' }}>{fmt(v, base, { compact: true })}</b> · {Math.round((v / total) * 100)}%</span>)}
            </div>
            <hr className="sep" />
            <div className="caps" style={{ marginBottom: 6 }}>Spent in each currency</div>
            {Object.entries(byCurrency).map(([c, a]) => (
              <div key={c} className="kv"><span className="k">{curMeta(c).flag} {c}</span><span className="v num">{fmt(a, c)}</span></div>
            ))}
          </div>

          {byPlace.length > 0 && (
            <>
              <div className="section-h"><h2>By place</h2></div>
              <div className="card pad">
                {byPlace.map(([p, v]) => (
                  <div key={p} className="bar-row" style={{ gridTemplateColumns: '1fr auto' }}>
                    <div><div className="lbl"><span>{p}</span><span className="num muted">{Math.round((v / total) * 100)}%</span></div><div className="track"><div className="fill" style={{ width: `${(v / byPlace[0][1]) * 100}%` }} /></div></div>
                    <span className="num" style={{ fontWeight: 700, fontSize: 14, minWidth: 70, textAlign: 'right' }}>{fmt(v, base)}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="section-h"><h2>Biggest spends</h2></div>
          <div className="card list">{top.map(({ e }) => <EntryRow key={e.id} e={e} ctx={ctx} />)}</div>
        </>
      )}
    </div>
  );
}
