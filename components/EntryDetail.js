'use client';
import { useState } from 'react';
import { METHODS } from '../trip.config.js';
import { PAY_METHODS } from './SettleForm.js';
import { looksLikePayback } from '../lib/payback.js';
import { fmt, fmtRate } from '../lib/money.js';
import { Sheet, Avatar, Icon, catOf, dayLabel, relTime } from './ui.js';

export default function EntryDetail({ ctx, entry: e }) {
  const { base, me } = ctx;
  const [confirm, setConfirm] = useState(false);
  const isSettle = e.type === 'settle';
  const c = catOf(e.category);
  const canEdit = !e.personal || e.createdBy === me;

  const footer = canEdit && (
    <div className="row">
      <button className={`btn ${confirm ? 'danger' : 'ghost'}`} style={{ flex: confirm ? 2 : 1 }} onClick={() => (confirm ? (ctx.close(), ctx.remove(e)) : setConfirm(true))}>
        <Icon n="trash" s={19} /> {confirm ? 'Tap again to delete' : 'Delete'}
      </button>
      {!confirm && <button className="btn" style={{ flex: 2 }} onClick={() => ctx.open(isSettle ? 'settle' : 'add', e)}><Icon n="edit" s={19} /> Edit</button>}
    </div>
  );

  return (
    <Sheet title="" onClose={ctx.close} footer={footer}>
      <div style={{ textAlign: 'center', padding: '0 0 14px' }}>
        <div className="cat" style={{ width: 64, height: 64, fontSize: 32, borderRadius: 20, margin: '0 auto 10px' }}>{isSettle ? '💸' : c.emoji}</div>
        <div className="display" style={{ fontSize: 24, fontWeight: 560 }}>{isSettle ? `${ctx.m(e.from)?.name} paid ${ctx.m(e.to)?.name}` : e.title}</div>
        <div className="display num" style={{ fontSize: 40, fontWeight: 500, marginTop: 6 }}>{fmt(e.amount, e.currency)}</div>
        {e.currency !== base && (
          <div className="small muted num" style={{ marginTop: 4 }}>
            = {fmt(e.amount * e.rate, base)} · {e.rateLabel || 'rate'} {fmtRate(e.rate)}
            {e.liveRate && e.rateMode !== 'live' ? <> · live was {fmtRate(e.liveRate)}</> : null}
          </div>
        )}
        {e.personal && <span className="pill sm" style={{ marginTop: 10 }}>🙋 Personal{e.createdBy !== ctx.me ? ` · ${ctx.m(e.createdBy)?.name}'s` : ''} — not split, doesn't affect balances</span>}
      </div>

      {isSettle && (
        <div className="card pad" style={{ marginBottom: 12 }}>
          <div className="row" style={{ justifyContent: 'center', gap: 14, padding: '4px 0 10px' }}>
            <div style={{ textAlign: 'center' }}><Avatar m={ctx.m(e.from)} size="lg" /><div className="small" style={{ fontWeight: 650, marginTop: 4 }}>{e.from === me ? 'You' : ctx.m(e.from)?.name}</div><div className="tiny faint">paid</div></div>
            <Icon n="arrow" s={26} />
            <div style={{ textAlign: 'center' }}><Avatar m={ctx.m(e.to)} size="lg" /><div className="small" style={{ fontWeight: 650, marginTop: 4 }}>{e.to === me ? 'You' : ctx.m(e.to)?.name}</div><div className="tiny faint">received</div></div>
          </div>
          {e.confirmedBy ? (
            <div className="remain" style={{ background: 'var(--pos-soft)', color: 'var(--pos)' }}>✓ Confirmed received by {ctx.m(e.confirmedBy)?.name} · {relTime(e.confirmedAt)}</div>
          ) : e.to === me ? (
            <button className="btn" onClick={() => { ctx.close(); ctx.confirmPayment(e); }}>✓ Confirm I received this</button>
          ) : (
            <div className="remain" style={{ background: 'var(--neg-soft)', color: 'var(--neg)' }}>Waiting for {ctx.m(e.to)?.name} to confirm</div>
          )}
        </div>
      )}

      {!isSettle && !e.personal && (
        <button className={`btn ${looksLikePayback(e) ? '' : 'ghost'}`} style={{ marginBottom: 12 }} onClick={() => ctx.open('convert', e)}>
          🔁 This was a payment, not an expense
        </button>
      )}

      {!isSettle && !e.personal && (
        <div className="card pad" style={{ marginBottom: 12 }}>
          <div className="caps" style={{ marginBottom: 6 }}>Paid by</div>
          {Object.entries(e.paidBy).map(([id, a]) => (
            <div key={id} className="row" style={{ padding: '6px 0' }}>
              <Avatar m={ctx.m(id)} size="sm" /><span className="grow" style={{ fontWeight: 600 }}>{id === me ? 'You' : ctx.m(id)?.name}</span>
              <span className="num" style={{ fontWeight: 650 }}>{fmt(a, e.currency)}</span>
            </div>
          ))}
          <hr className="sep" />
          <div className="caps" style={{ marginBottom: 6 }}>Split {e.split?.mode === 'equal' ? 'equally' : e.split?.mode === 'exact' ? 'by amount' : e.split?.mode === 'percent' ? 'by %' : 'by shares'}</div>
          {Object.entries(e.owed).map(([id, o]) => (
            <div key={id} className="row" style={{ padding: '6px 0' }}>
              <Avatar m={ctx.m(id)} size="sm" /><span className="grow" style={{ fontWeight: 600 }}>{id === me ? 'You' : ctx.m(id)?.name}</span>
              <span className="num small muted">{e.currency !== base ? fmt(o, e.currency) + ' · ' : ''}</span>
              <span className="num" style={{ fontWeight: 650 }}>{fmt(o * e.rate, base)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card pad">
        {!isSettle && <div className="kv"><span className="k">Category</span><span className="v">{c.emoji} {c.label}</span></div>}
        <div className="kv"><span className="k">{isSettle ? 'Paid via' : 'Paid with'}</span><span className="v">{(isSettle ? PAY_METHODS : METHODS).find((x) => x.id === e.method)?.label || e.method}</span></div>
        {isSettle && e.reference && <div className="kv"><span className="k">{e.method === 'upi' ? 'UPI ref no.' : e.method === 'bank' ? 'UTR' : 'Reference'}</span><span className="v num" style={{ userSelect: 'all' }}>{e.reference}</span></div>}
        {isSettle && e.owedBefore != null && <div className="kv"><span className="k">Owed before this</span><span className="v num">{fmt(e.owedBefore, base)}{Math.abs(e.owedBefore - e.amount * e.rate) < 1 ? ' · cleared ✓' : e.owedBefore > e.amount * e.rate ? ` · ${fmt(e.owedBefore - e.amount * e.rate, base)} left` : ''}</span></div>}
        <div className="kv"><span className="k">Date</span><span className="v">{dayLabel(e.date)}</span></div>
        {e.place && <div className="kv"><span className="k">Place</span><span className="v">{e.place}</span></div>}
        {e.note && <div className="kv"><span className="k">Note</span><span className="v" style={{ fontWeight: 500 }}>{e.note}</span></div>}
        <div className="kv"><span className="k">Added</span><span className="v">{ctx.m(e.createdBy)?.name} · {relTime(e.createdAt)}</span></div>
        {e.updatedBy && e.updatedAt - e.createdAt > 5000 && <div className="kv"><span className="k">Edited</span><span className="v">{ctx.m(e.updatedBy)?.name} · {relTime(e.updatedAt)}</span></div>}
      </div>
    </Sheet>
  );
}
