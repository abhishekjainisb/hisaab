'use client';
import { useState } from 'react';
import CurrencyPicker from './CurrencyPicker.js';
import { evalExpr, fmt, fmtRate, round2, curMeta } from '../lib/money.js';
import Keypad, { applyKey } from './Keypad.js';
import { Sheet, Avatar, Icon, Check, uid, todayISO, dayLabel } from './ui.js';

export const PAY_METHODS = [
  { id: 'upi', label: 'UPI', emoji: '📲' },
  { id: 'cash', label: 'Cash', emoji: '💵' },
  { id: 'bank', label: 'Bank transfer', emoji: '🏦' },
  { id: 'card', label: 'Card', emoji: '💳' },
  { id: 'other', label: 'Other', emoji: '•' },
];
const group = (s) => s.replace(/^(\d+)/, (d) => Number(d).toLocaleString('en-IN'));

export default function SettleForm({ ctx, prefill }) {
  const { state, me, members, base, L } = ctx;
  const editing = prefill?.id ? prefill : null;
  const [from, setFrom] = useState(prefill?.from || me);
  const [to, setTo] = useState(prefill?.to || members.find((m) => m.id !== me)?.id);
  const [currency, setCurrency] = useState(editing?.currency || prefill?.currency || base);
  const [expr, setExpr] = useState(editing ? String(editing.amount) : prefill?.amount ? String(prefill.nudge ? prefill.amount : Math.round(prefill.amount)) : '');
  const [method, setMethod] = useState(editing?.method || (prefill?.method && ['upi', 'cash', 'card'].includes(prefill.method) ? prefill.method : 'upi'));
  const [date, setDate] = useState(editing?.date || todayISO());
  const [reference, setReference] = useState(editing?.reference || '');
  const [note, setNote] = useState(editing?.note || '');
  const [rateSel, setRateSel] = useState(editing && editing.currency !== base ? { mode: 'locked', rate: editing.rate, label: editing.rateLabel }
    : prefill?.rate && prefill.currency && prefill.currency !== base ? { mode: 'locked', rate: prefill.rate, label: prefill.rateLabel || 'Same rate' } : { mode: 'live' });
  const [sub, setSub] = useState(null);

  const amount = evalExpr(expr);
  const fixed = state.settings.fixedRates.filter((r) => r.currency === currency);
  let rate = 1, rateLabel = '';
  if (currency !== base) {
    if (rateSel.mode === 'locked') { rate = rateSel.rate; rateLabel = rateSel.label || 'Saved rate'; }
    else if (rateSel.mode === 'fixed') { const f = fixed.find((x) => x.id === rateSel.id); rate = f?.rate || 0; rateLabel = f?.label || ''; }
    else { rate = state.rates.inrPer?.[currency] || 0; rateLabel = 'Live'; }
  }
  const baseAmt = amount * rate;

  // What `from` owes `to` directly right now (excluding this payment if we're editing it)
  const direct = L.detailed.find((t) => t.from === from && t.to === to)?.amount || 0;
  const reverse = L.detailed.find((t) => t.from === to && t.to === from)?.amount || 0;
  let owedBefore = direct - reverse;
  if (editing && editing.from === from && editing.to === to) owedBefore += editing.amount * editing.rate;
  // Opened from a "Simplified" suggestion: measure against that suggestion (it routes debts through others)
  const suggested = !editing && !prefill?.nudge && prefill?.amount && prefill.from === from && prefill.to === to ? prefill.amount : null;
  if (suggested) owedBefore = suggested;
  const after = owedBefore - baseAmt;

  const can = amount > 0 && rate > 0 && from && to && from !== to;
  const upiId = state.settings.upi?.[to];
  const name = (id) => (id === me ? 'You' : ctx.m(id)?.name);

  const save = () => {
    if (!can) return;
    ctx.close();
    ctx.save({
      id: editing?.id || uid(), type: 'settle', from, to, amount: round2(amount), currency, rate,
      rateMode: currency === base ? 'base' : rateSel.mode === 'fixed' ? 'fixed' : rateSel.mode === 'locked' ? (editing?.rateMode || 'custom') : 'live',
      rateLabel, liveRate: state.rates.inrPer?.[currency] || null, method, date, reference: reference.trim(), note: note.trim(),
      owedBefore: round2(owedBefore),
      confirmedBy: to === me ? me : editing && editing.amount === round2(amount) && editing.from === from && editing.to === to ? editing.confirmedBy || null : null,
      createdBy: editing?.createdBy || me, createdAt: editing?.createdAt || Date.now(), updatedAt: Date.now(),
    });
    ctx.showToast(to === me ? 'Payment recorded ✓' : `Recorded · ${ctx.m(to)?.name} will be asked to confirm`);
  };

  const upiLink = upiId && amount > 0 && currency === 'INR'
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(ctx.m(to)?.name || '')}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(state.trip.appName + ' · ' + state.trip.name)}`
    : null;
  const pm = PAY_METHODS.find((x) => x.id === method);

  const Person = ({ id, label, onClick }) => (
    <button onClick={onClick} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flex: 1 }}>
      <Avatar m={ctx.m(id)} size="lg" />
      <span style={{ fontWeight: 700 }}>{name(id)}</span>
      <span className="tiny faint">{label} ▾</span>
    </button>
  );

  return (
    <Sheet full onClose={ctx.close}>
      <div className="add">
        <div className="sheet-h">
          <button className="icon-btn" onClick={ctx.close} aria-label="Close"><Icon n="close" /></button>
          <h3>{editing ? 'Edit payment' : 'Record a payment'}</h3>
          <span style={{ width: 40 }} />
        </div>
        <div className="add-top">
          <div className="row" style={{ justifyContent: 'center', gap: 4 }}>
            <Person id={from} label="paid" onClick={() => setSub('from')} />
            <button className="icon-btn" onClick={() => { setFrom(to); setTo(from); }} aria-label="Swap"><Icon n="swap" s={20} /></button>
            <Person id={to} label="received" onClick={() => setSub('to')} />
          </div>

          <div className="amount-box" style={{ marginTop: 6 }}>
            <div className="amount-line">
              <button className="cur-btn" onClick={() => setSub('cur')}>{curMeta(currency).flag} {currency}</button>
              <span className={`amount num ${expr ? '' : 'ph'}`}>{/[+−×÷]/.test(expr) ? amount.toLocaleString('en-IN') : group(expr || '0')}</span>
              <span className="caret" />
            </div>
            {currency !== base && (
              <button className={`conv ${rate > 0 ? '' : 'warn'}`} onClick={() => setSub('rate')}>
                {rate > 0 ? <>≈ {fmt(baseAmt, base)} · {rateLabel} {fmtRate(rate)}</> : 'Set an exchange rate'} <Icon n="chev" s={14} w={2.5} />
              </button>
            )}
            <div className="small" style={{ marginTop: 8, fontWeight: 600 }}>
              {owedBefore > 0.5 ? (
                <span className="muted">
                  {suggested ? 'Settle-up says ' : ''}{name(from)} {suggested ? (from === me ? 'pay' : 'pays') : from === me ? 'owe' : 'owes'} {to === me ? 'you' : name(to)} <b style={{ color: 'var(--ink)' }}>{fmt(owedBefore, base)}</b>
                  {amount > 0 && (Math.abs(after) < 1 ? <b className="pos"> · clears it ✓</b> : after > 0 ? <> · <b>{fmt(after, base)}</b> left after this</> : <b className="neg"> · {fmt(-after, base)} more than owed</b>)}
                </span>
              ) : (
                <span className="faint">{name(from)} {from === me ? "don't" : "doesn't"} owe {to === me ? 'you' : name(to)} anything directly</span>
              )}
            </div>
          </div>

          <div className="opts" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <button className="opt" onClick={() => setSub('method')}><div className="grow"><div className="k">Paid via</div><div className="v ellip">{pm?.emoji} {pm?.label}</div></div></button>
            <button className="opt" onClick={() => setSub('date')}><div className="grow"><div className="k">Date</div><div className="v ellip">{dayLabel(date)}</div></div></button>
            <button className="opt" onClick={() => setSub('details')}><div className="grow"><div className="k">{method === 'upi' ? 'UPI ref' : method === 'bank' ? 'UTR' : 'Ref'}</div><div className={`v ellip num ${reference ? '' : 'faint'}`}>{reference || 'Add'}</div></div></button>
            <button className="opt" style={{ gridColumn: 'span 3' }} onClick={() => setSub('details')}><div className="grow"><div className="k">Note</div><div className={`v ellip ${note ? '' : 'faint'}`}>{note || 'What is this for? e.g. Ella hotel + safari'}</div></div></button>
          </div>

          {from === me && method === 'upi' && (
            <div style={{ textAlign: 'center', marginTop: 10 }}>
              {upiLink ? (
                <a className="btn ghost sm" href={upiLink} style={{ textDecoration: 'none' }}>Open UPI app · pay {upiId}</a>
              ) : upiId ? (
                <button className="btn ghost sm" onClick={() => { navigator.clipboard?.writeText(upiId); ctx.showToast('UPI ID copied'); }}><Icon n="copy" s={16} /> Copy {upiId}</button>
              ) : (
                <span className="small faint">{ctx.m(to)?.name} hasn't added a UPI ID in Settings yet</span>
              )}
            </div>
          )}
        </div>
        <Keypad onKey={(k) => setExpr((x) => applyKey(x, k))} onSave={save} canSave={can} saveLabel={editing ? 'Save changes' : `Record ${amount > 0 ? fmt(amount, currency) : 'payment'}`} />
      </div>

      {(sub === 'from' || sub === 'to') && (
        <Sheet title={sub === 'from' ? 'Who paid?' : 'Who received?'} onClose={() => setSub(null)}>
          {members.map((m) => {
            const other = sub === 'from' ? to : from;
            return (
              <button key={m.id} className="chk" disabled={other === m.id} style={{ opacity: other === m.id ? 0.35 : 1 }}
                onClick={() => { sub === 'from' ? setFrom(m.id) : setTo(m.id); setSub(null); }}>
                <Avatar m={m} /><span className="grow" style={{ fontWeight: 650 }}>{name(m.id)}</span>
                <Check on={(sub === 'from' ? from : to) === m.id} radio />
              </button>
            );
          })}
        </Sheet>
      )}

      {sub === 'cur' && (
        <CurrencyPicker title="Paid in which currency?" value={currency} base={base} rates={state.rates} quick={state.trip.currencies} fixedRates={state.settings.fixedRates}
          onPick={(c) => { setCurrency(c); const f = state.settings.fixedRates.find((r) => r.currency === c && /cash/i.test(r.label)); setRateSel(f && method === 'cash' ? { mode: 'fixed', id: f.id } : { mode: 'live' }); }}
          onClose={() => setSub(null)} note={`Paying back in another currency? Pick it — it's converted to ${base} at the rate you choose (locked cash rate if there is one, otherwise live).`} />
      )}

      {sub === 'rate' && (
        <Sheet title={`Rate for ${currency}`} onClose={() => setSub(null)}>
          <button className={`rate-opt ${rateSel.mode === 'live' ? 'on' : ''}`} onClick={() => { setRateSel({ mode: 'live' }); setSub(null); }}>
            <div className="grow"><div className="t">Live market rate</div><div className="s num">1 {currency} = {fmt(state.rates.inrPer?.[currency] || 0, base, { decimals: 4 })}</div></div>
          </button>
          {fixed.map((f) => (
            <button key={f.id} className={`rate-opt ${rateSel.mode === 'fixed' && rateSel.id === f.id ? 'on' : ''}`} onClick={() => { setRateSel({ mode: 'fixed', id: f.id }); setSub(null); }}>
              <span style={{ fontSize: 20 }}>🔒</span>
              <div className="grow"><div className="t">{f.label}</div><div className="s num">1 {currency} = {fmt(f.rate, base, { decimals: 4 })}</div></div>
            </button>
          ))}
          {editing && editing.currency === currency && (
            <button className={`rate-opt ${rateSel.mode === 'locked' ? 'on' : ''}`} onClick={() => { setRateSel({ mode: 'locked', rate: editing.rate, label: editing.rateLabel }); setSub(null); }}>
              <span style={{ fontSize: 20 }}>📌</span><div className="grow"><div className="t">Keep saved rate</div><div className="s num">{fmtRate(editing.rate)}</div></div>
            </button>
          )}
        </Sheet>
      )}

      {sub === 'method' && (
        <Sheet title="Paid via" onClose={() => setSub(null)}>
          <div className="opts">
            {PAY_METHODS.map((x) => (
              <button key={x.id} className={`rate-opt ${method === x.id ? 'on' : ''}`} style={{ marginTop: 0 }} onClick={() => { setMethod(x.id); setSub(null); }}>
                <span style={{ fontSize: 24 }}>{x.emoji}</span><span className="t">{x.label}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {sub === 'date' && (
        <Sheet title="When was it paid?" onClose={() => setSub(null)} footer={<button className="btn" onClick={() => setSub(null)}>Done</button>}>
          <div className="chips">
            {[0, 1, 2].map((d) => {
              const iso = new Date(Date.now() - d * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              return <button key={d} className={`chip-b ${date === iso ? 'on' : ''}`} onClick={() => setDate(iso)}>{dayLabel(iso)}</button>;
            })}
          </div>
          <div className="field"><label>Pick a date</label><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
        </Sheet>
      )}

      {sub === 'details' && (
        <Sheet title="Payment details" onClose={() => setSub(null)} footer={<button className="btn" onClick={() => setSub(null)}>Done</button>}>
          <div className="field">
            <label>{method === 'upi' ? 'UPI reference no. (12 digits, from the payment screen)' : method === 'bank' ? 'UTR / transaction ID' : 'Reference (optional)'}</label>
            <input value={reference} onChange={(e) => setReference(method === 'upi' ? e.target.value.replace(/\D/g, '').slice(0, 12) : e.target.value.slice(0, 40))}
              inputMode={method === 'upi' ? 'numeric' : 'text'} pattern={method === 'upi' ? '[0-9]*' : undefined} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
              placeholder={method === 'upi' ? '432198765012' : method === 'bank' ? 'HDFCR52026120212345' : 'Receipt no., who handed over cash…'} enterKeyHint="next" />
          </div>
          <div className="field">
            <label>Note</label>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder="What does this cover? e.g. my share of Ella hotel + Yala safari" />
          </div>
          <p className="small muted">{ctx.m(to)?.name} gets a notification and can tap <b>Confirm received</b>, so there's a record that both sides agree.</p>
        </Sheet>
      )}
    </Sheet>
  );
}
