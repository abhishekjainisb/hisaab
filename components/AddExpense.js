'use client';
import { useMemo, useState, useEffect } from 'react';
import { CATEGORIES, METHODS } from '../trip.config.js';
import CurrencyPicker from './CurrencyPicker.js';
import { titleLooksLikePayback } from '../lib/payback.js';
import { computeOwed, checkPaidBy, effectiveRate, evalExpr, fmt, fmtRate, round2, curMeta } from '../lib/money.js';
import Keypad, { applyKey } from './Keypad.js';
import { Sheet, Seg, NumIn, Check, Avatar, AvStack, Icon, uid, todayISO, dayLabel, catOf } from './ui.js';

const group = (n) => n.replace(/^(\d+)/, (d) => Number(d).toLocaleString('en-IN'));
const pretty = (expr) => expr.split(/([+−×÷])/).map((t) => (/[+−×÷]/.test(t) ? ` ${t} ` : group(t))).join('');
const lastCur = () => { try { return localStorage.getItem('ts_last_cur'); } catch { return null; } };
const lastMethod = () => { try { return localStorage.getItem('ts_last_method'); } catch { return null; } };

/** Pick a sensible default rate for a currency + payment method. */
// Cash → the locked cash rate (what you actually got at the money changer).
// Card / UPI → live mid-market + the admin's markup (what the bank actually charges).
// Other → plain live rate.
function autoRate(currency, method, settings) {
  if (method === 'cash') {
    const fixed = settings.fixedRates.filter((r) => r.currency === currency);
    const f = fixed.find((r) => /cash/i.test(r.label)) || fixed[0];
    return f ? { mode: 'fixed', fixedId: f.id } : { mode: 'live', markupPct: 0 };
  }
  if (method === 'card' || method === 'upi') return { mode: 'live', markupPct: settings.markupPct };
  return { mode: 'live', markupPct: 0 };
}

export default function AddExpense({ ctx, editing }) {
  const { state, me, members, base } = ctx;
  const { settings, rates, trip } = state;
  const allIds = members.map((m) => m.id);
  const E = editing?.id ? editing : null;
  const preset = editing && !editing.id ? editing : {};

  const [personal, setPersonal] = useState(E ? !!E.personal : !!preset.personal);
  const [expr, setExpr] = useState(E ? String(E.amount) : '');
  const [currency, setCurrency] = useState(E?.currency || lastCur() || trip.currencies[0]);
  const [method, setMethod] = useState(E?.method || lastMethod() || 'cash');
  const [rateSel, setRateSel] = useState(() =>
    E ? { mode: E.rateMode === 'base' ? 'live' : E.rateMode, locked: E.rate, label: E.rateLabel, markupPct: E.markupPct, fixedId: settings.fixedRates.find((r) => r.label === E.rateLabel && r.currency === E.currency)?.id, customRate: E.rateMode === 'custom' ? String(E.rate) : '' }
      : autoRate(E?.currency || currency, method, settings)
  );
  const [rateTouched, setRateTouched] = useState(!!E);
  const [title, setTitle] = useState(E?.title || '');
  const [category, setCategory] = useState(E?.category || null);
  const [paidMulti, setPaidMulti] = useState(E && Object.keys(E.paidBy).length > 1 ? Object.fromEntries(Object.entries(E.paidBy).map(([k, v]) => [k, String(v)])) : null);
  const [payer, setPayer] = useState(E ? Object.keys(E.paidBy)[0] : me);
  const [split, setSplit] = useState(E?.split && !E.personal ? { ...E.split, values: Object.fromEntries(Object.entries(E.split.values || {}).map(([k, v]) => [k, String(v)])) } : { mode: 'equal', members: allIds, values: {} });
  const [date, setDate] = useState(E?.date || todayISO());
  const [place, setPlace] = useState(E?.place || '');
  const [note, setNote] = useState(E?.note || '');
  const [sub, setSub] = useState(null);
  const [typing, setTyping] = useState(false);

  // re-pick default rate when currency/method changes (unless user chose one)
  useEffect(() => {
    if (!rateTouched) setRateSel(autoRate(currency, method, settings));
  }, [currency, method]); // eslint-disable-line

  const amount = evalExpr(expr);
  const hasOp = /[+−×÷]/.test(expr);
  const liveRate = rates.inrPer?.[currency];
  const fixedObj = settings.fixedRates.find((r) => r.id === rateSel.fixedId && r.currency === currency);

  let rate, rateLabel;
  if (currency === base) { rate = 1; rateLabel = ''; }
  else if (rateSel.locked && !rateTouched) { rate = rateSel.locked; rateLabel = rateSel.label || 'Locked rate'; }
  else if (rateSel.mode === 'fixed' && fixedObj) { rate = fixedObj.rate; rateLabel = fixedObj.label; }
  else if (rateSel.mode === 'custom') { rate = Number(rateSel.customRate) || 0; rateLabel = rateSel.inrTotal ? 'Actual ₹ charged' : 'Custom'; }
  else { rate = effectiveRate({ currency, base, mode: 'live', liveRate, markupPct: rateSel.markupPct ?? settings.markupPct }); rateLabel = `Live${(rateSel.markupPct ?? settings.markupPct) ? ` +${rateSel.markupPct ?? settings.markupPct}%` : ''}`; }
  if (rateSel.mode === 'custom' && rateSel.inrTotal && amount > 0) rate = Number(rateSel.inrTotal) / amount;

  const paidBy = personal ? { [me]: amount } : paidMulti
    ? Object.fromEntries(Object.entries(paidMulti).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)]))
    : { [payer]: amount };
  const paidCheck = personal || !paidMulti ? { error: null } : checkPaidBy(amount, paidBy);
  const splitNums = { ...split, values: Object.fromEntries(Object.entries(split.values).map(([k, v]) => [k, Number(v)])) };
  const owedRes = personal ? { owed: { [me]: amount }, error: null } : computeOwed(amount, splitNums);

  const problems = [];
  if (!(amount > 0)) problems.push('amount');
  if (!(rate > 0)) problems.push('rate');
  if (paidCheck.error) problems.push('paid');
  if (owedRes.error) problems.push('split');
  const canSave = problems.length === 0;

  const save = () => {
    if (!canSave) return;
    const cat = category || 'other';
    const entry = {
      id: E?.id || uid(), type: 'expense', personal,
      title: title.trim() || catOf(cat).label, category: cat,
      amount: round2(amount), currency, rate: currency === base ? 1 : rate,
      rateMode: currency === base ? 'base' : rateSel.locked && !rateTouched ? (E?.rateMode || 'custom') : rateSel.mode,
      rateLabel, liveRate: liveRate || null, markupPct: rateSel.mode === 'live' ? (rateSel.markupPct ?? settings.markupPct) : 0,
      method, date, place, note,
      paidBy, split: personal ? { mode: 'equal', members: [me], values: {} } : splitNums, owed: owedRes.owed,
      createdBy: E?.createdBy || me, createdAt: E?.createdAt || Date.now(), updatedAt: Date.now(),
    };
    try { localStorage.setItem('ts_last_cur', currency); localStorage.setItem('ts_last_method', method); } catch {}
    ctx.close();
    ctx.save(entry);
    ctx.showToast(E ? 'Updated' : personal ? 'Personal expense added' : 'Added · everyone notified');
  };

  const myShare = (owedRes.owed?.[me] || 0) * rate;
  const splitLabel = personal ? '' : split.members.length === allIds.length && split.mode === 'equal' ? `Everyone · ${allIds.length}` : `${split.mode === 'equal' ? 'Equally' : split.mode === 'exact' ? 'By amount' : split.mode === 'percent' ? 'By %' : 'By shares'} · ${split.members.length}`;
  const meta = curMeta(currency);
  const shown = expr || '0';

  return (
    <Sheet full onClose={ctx.close}>
      <div className="add">
        <div className="sheet-h">
          <button className="icon-btn" onClick={ctx.close} aria-label="Close"><Icon n="close" /></button>
          <div style={{ width: 210 }}>
            <Seg value={personal ? 'p' : 'g'} onChange={(v) => setPersonal(v === 'p')} options={[{ value: 'g', label: 'Group' }, { value: 'p', label: 'Just me' }]} />
          </div>
          <span style={{ width: 40 }} />
        </div>

        <div className="add-top" onClick={() => typing && document.activeElement?.blur()}>
          <div className="amount-box">
            <div className="amount-line">
              <button className="cur-btn" onClick={() => setSub('cur')}>{meta.flag} {currency}</button>
              <span className={`amount num ${expr ? '' : 'ph'} ${shown.length > 9 ? 'long' : ''}`}>{hasOp ? (amount ? amount.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '0') : group(shown)}</span>
              {!typing && <span className="caret" />}
            </div>
            <div className="expr num">{hasOp ? pretty(expr) + ' =' : ''}</div>
            {currency !== base ? (
              <button className={`conv ${rate > 0 ? '' : 'warn'}`} onClick={() => setSub('rate')}>
                {rate > 0 ? <>≈ {fmt(amount * rate, base)} · {rateLabel} {fmtRate(rate)}</> : 'Set an exchange rate'} <Icon n="chev" s={14} w={2.5} />
              </button>
            ) : (
              <span className="conv" style={{ background: 'transparent', color: 'var(--ink-3)' }}>Paid in rupees</span>
            )}
          </div>

          <input
            className="title-in" placeholder={category ? `${catOf(category).label} — add a note (optional)` : 'What was it for?'}
            value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} enterKeyHint="done"
            onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onClick={(e) => e.stopPropagation()}
          />

          <div className="cats">
            {CATEGORIES.map((c) => (
              <button key={c.id} className={`cat-t ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}>
                <span className="e">{c.emoji}</span>{c.label}
              </button>
            ))}
          </div>

          <div className="opts" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {!personal && (
              <button className={`opt ${problems.includes('paid') ? 'err' : ''}`} onClick={() => setSub('paid')}>
                <div className="grow">
                  <div className="k">Paid by</div>
                  <div className="v ellip">{paidMulti ? `${Object.keys(paidBy).length} people` : payer === me ? 'You' : ctx.m(payer)?.name}</div>
                </div>
              </button>
            )}
            {!personal && (
              <button className={`opt ${problems.includes('split') ? 'err' : ''}`} onClick={() => setSub('split')}>
                <div className="grow">
                  <div className="k">Split</div>
                  <div className="v ellip">{owedRes.error ? <span className="neg">Fix split</span> : splitLabel}</div>
                </div>
              </button>
            )}
            <button className="opt" onClick={() => setSub('method')}>
              <div className="grow"><div className="k">Paid with</div><div className="v">{METHODS.find((x) => x.id === method)?.label}</div></div>
            </button>
            <button className="opt" onClick={() => setSub('date')}>
              <div className="grow"><div className="k">Date</div><div className="v ellip">{dayLabel(date)}</div></div>
            </button>
            <button className="opt" onClick={() => setSub('place')}>
              <div className="grow"><div className="k">Place</div><div className={`v ellip ${place ? '' : 'faint'}`}>{place || 'Add'}</div></div>
            </button>
            {personal && (
              <div className="opt" style={{ background: 'transparent', borderStyle: 'dashed' }}>
                <div className="grow small muted">Not split · everyone can see it</div>
              </div>
            )}
          </div>

          {!E && !personal && !paidMulti && ((split.members.length === 1 && split.members[0] !== payer) || titleLooksLikePayback(title)) && (
            <div className="card pad row" style={{ marginTop: 12, borderColor: 'var(--saffron)', gap: 10 }}>
              <span style={{ fontSize: 22 }}>🔁</span>
              <div className="grow small"><b>Paying someone back?</b><div className="muted">Record it as a payment so it doesn&rsquo;t count as trip spending.</div></div>
              <button className="btn sm" onClick={() => {
                const to = split.members.length === 1 && split.members[0] !== payer ? split.members[0] : members.find((m) => m.id !== payer)?.id;
                ctx.close(); setTimeout(() => ctx.open('settle', { from: payer, to, amount, currency, rate, rateLabel, method, nudge: true }), 50);
              }}>Payment</button>
            </div>
          )}

          {!personal && amount > 0 && rate > 0 && !owedRes.error && (
            <div className="small muted" style={{ textAlign: 'center', marginTop: 12 }}>
              Your share <b style={{ color: 'var(--ink)' }}>{fmt(myShare, base)}</b>
              {paidBy[me] ? <> · you get back <b className="pos">{fmt(paidBy[me] * rate - myShare, base)}</b></> : null}
            </div>
          )}
        </div>

        {!typing && <Keypad onKey={(k) => setExpr((x) => applyKey(x, k))} onSave={save} canSave={canSave} saveLabel={E ? 'Save changes' : personal ? 'Add personal expense' : 'Add expense'} />}
      </div>

      {sub === 'cur' && (
        <CurrencyPicker value={currency} base={base} rates={rates} quick={trip.currencies} fixedRates={settings.fixedRates}
          onPick={(c) => { setCurrency(c); setRateTouched(false); }} onClose={() => setSub(null)} />
      )}

      {sub === 'rate' && (
        <RateSheet {...{ currency, base, liveRate, settings, rateSel, amount, rates }} onPick={(sel) => { setRateSel(sel); setRateTouched(true); }} onClose={() => setSub(null)} />
      )}

      {sub === 'paid' && (
        <Sheet title="Who paid?" onClose={() => setSub(null)} footer={<button className="btn" disabled={!!paidCheck.error} onClick={() => setSub(null)}>Done</button>}>
          <div className="seg" style={{ marginBottom: 8 }}>
            <button className={!paidMulti ? 'on' : ''} onClick={() => setPaidMulti(null)}>One person</button>
            <button className={paidMulti ? 'on' : ''} onClick={() => setPaidMulti(paidMulti || { [payer]: amount ? String(amount) : '' })}>Multiple people</button>
          </div>
          {members.map((m) => (
            <div key={m.id} className="chk" onClick={() => !paidMulti && (setPayer(m.id), setSub(null))} role="button">
              <Avatar m={m} />
              <div className="grow" style={{ fontWeight: 650 }}>{m.id === me ? 'You' : m.name}</div>
              {paidMulti
                ? <NumIn value={paidMulti[m.id]} onChange={(v) => setPaidMulti({ ...paidMulti, [m.id]: v })} />
                : <Check on={payer === m.id} radio />}
            </div>
          ))}
          {paidMulti && <Remaining left={checkPaidBy(amount, paidBy).remaining} currency={currency} />}
        </Sheet>
      )}

      {sub === 'split' && <SplitSheet {...{ ctx, amount, currency, rate, split, setSplit, owedRes, base }} onClose={() => setSub(null)} />}

      {sub === 'method' && (
        <Sheet title="Paid with" onClose={() => setSub(null)}>
          <div className="opts">
            {METHODS.map((x) => (
              <button key={x.id} className={`rate-opt ${method === x.id ? 'on' : ''}`} style={{ marginTop: 0 }} onClick={() => { setMethod(x.id); setSub(null); }}>
                <span style={{ fontSize: 24 }}>{x.emoji}</span><span className="t">{x.label}</span>
              </button>
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 14 }}>Cash uses the locked cash rate. Card and UPI use the live rate + {settings.markupPct}% markup. You can still change the rate for this expense by tapping the green rate pill.</p>
        </Sheet>
      )}

      {sub === 'date' && (
        <Sheet title="When?" onClose={() => setSub(null)} footer={<button className="btn" onClick={() => setSub(null)}>Done</button>}>
          <div className="chips">
            {[0, 1, 2].map((d) => {
              const iso = new Date(Date.now() - d * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
              return <button key={d} className={`chip-b ${date === iso ? 'on' : ''}`} onClick={() => setDate(iso)}>{dayLabel(iso)}</button>;
            })}
          </div>
          <div className="field"><label>Pick a date</label><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
        </Sheet>
      )}

      {sub === 'place' && (
        <Sheet title="Where?" onClose={() => setSub(null)} footer={<button className="btn" onClick={() => setSub(null)}>Done</button>}>
          <div className="chips">
            {trip.places.map((p) => <button key={p} className={`chip-b ${place === p ? 'on' : ''}`} onClick={() => { setPlace(place === p ? '' : p); setSub(null); }}>{p}</button>)}
          </div>
          <div className="field"><label>Or type a place</label><input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Unawatuna" enterKeyHint="done" maxLength={40} /></div>
          <div className="field"><label>Note (optional)</label><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bill number, who forgot their wallet…" maxLength={200} /></div>
        </Sheet>
      )}
    </Sheet>
  );
}

function Remaining({ left, currency, suffix = '' }) {
  const ok = Math.abs(left) < 0.011;
  return (
    <div className="remain" style={{ background: ok ? 'var(--pos-soft)' : 'var(--neg-soft)', color: ok ? 'var(--pos)' : 'var(--neg)' }}>
      {ok ? 'All good — adds up ✓' : left > 0 ? `${suffix ? left + suffix : fmt(left, currency)} still to assign` : `Over by ${suffix ? -left + suffix : fmt(-left, currency)}`}
    </div>
  );
}

function SplitSheet({ ctx, amount, currency, rate, split, setSplit, owedRes, base, onClose }) {
  const { members, me } = ctx;
  const toggle = (id) => {
    const on = split.members.includes(id);
    setSplit({ ...split, members: on ? split.members.filter((x) => x !== id) : [...split.members, id] });
  };
  const setVal = (id, v) => setSplit({ ...split, values: { ...split.values, [id]: v }, members: split.members.includes(id) ? split.members : [...split.members, id] });
  const mode = split.mode;
  return (
    <Sheet title="Split" onClose={onClose} footer={<button className="btn" disabled={!!owedRes.error} onClick={onClose}>Done</button>}>
      <Seg value={mode} onChange={(v) => setSplit({ ...split, mode: v, values: v === 'shares' ? Object.fromEntries(split.members.map((id) => [id, '1'])) : {} })}
        options={[{ value: 'equal', label: 'Equally' }, { value: 'exact', label: 'Amounts' }, { value: 'percent', label: '%' }, { value: 'shares', label: 'Shares' }]} />
      <div className="row" style={{ justifyContent: 'space-between', margin: '12px 4px 0' }}>
        <span className="small muted">{split.members.length} of {members.length} people</span>
        <button className="small" style={{ color: 'var(--accent)', fontWeight: 700 }} onClick={() => setSplit({ ...split, members: split.members.length === members.length ? [me] : members.map((m) => m.id) })}>
          {split.members.length === members.length ? 'Only me' : 'Select all'}
        </button>
      </div>
      {members.map((m) => {
        const on = split.members.includes(m.id);
        const owed = owedRes.owed?.[m.id];
        return (
          <div key={m.id} className="chk">
            <button className="row grow" onClick={() => toggle(m.id)} style={{ textAlign: 'left' }}>
              <Check on={on} />
              <Avatar m={m} />
              <div className="grow">
                <div style={{ fontWeight: 650 }}>{m.id === me ? 'You' : m.name}</div>
                {on && owed != null && !owedRes.error && <div className="small muted num">{fmt(owed, currency)}{currency !== base && rate ? ` · ${fmt(owed * rate, base)}` : ''}</div>}
              </div>
            </button>
            {mode !== 'equal' && (
              <div className="row" style={{ gap: 6 }}>
                <NumIn value={split.values[m.id] ?? (mode === 'shares' && on ? '1' : '')} onChange={(v) => setVal(m.id, v)} decimal={mode !== 'shares'} disabled={!on} />
                <span className="small muted" style={{ width: 22 }}>{mode === 'percent' ? '%' : mode === 'shares' ? '×' : ''}</span>
              </div>
            )}
          </div>
        );
      })}
      {mode === 'exact' && <Remaining left={owedRes.remaining ?? 0} currency={currency} />}
      {mode === 'percent' && <Remaining left={owedRes.remaining ?? 0} currency={currency} suffix="%" />}
      {!(amount > 0) && <p className="small muted" style={{ textAlign: 'center' }}>Enter the amount first to see each share.</p>}
    </Sheet>
  );
}

function RateSheet({ currency, base, liveRate, settings, rateSel, amount, rates, onPick, onClose }) {
  const [markup, setMarkup] = useState(rateSel.markupPct ?? settings.markupPct ?? 0);
  const [custom, setCustom] = useState(rateSel.mode === 'custom' && !rateSel.inrTotal ? rateSel.customRate || '' : '');
  const [inrTotal, setInrTotal] = useState(rateSel.inrTotal || '');
  const fixed = settings.fixedRates.filter((r) => r.currency === currency);
  const sel = rateSel.locked && rateSel.mode !== 'live' && !rateSel.fixedId ? 'locked' : rateSel.mode === 'fixed' ? rateSel.fixedId : rateSel.mode;
  const liveEff = liveRate ? liveRate * (1 + markup / 100) : 0;
  const age = rates.fetchedAt ? Math.round((Date.now() - rates.fetchedAt) / 60000) : null;

  return (
    <Sheet title={`Rate for ${currency}`} onClose={onClose}>
      <p className="small muted" style={{ margin: '0 2px 4px' }}>How many {base === 'INR' ? 'rupees' : base} is 1 {currency} worth for this expense? It's locked in once saved.</p>

      <div className={`rate-opt ${sel === 'live' ? 'on' : ''}`} role="button" onClick={() => liveRate && (onPick({ mode: 'live', markupPct: markup }), onClose())}>
        <div className="grow">
          <div className="t">Live market rate {markup ? `+ ${markup}%` : ''}</div>
          <div className="s num">{liveRate ? <>1 {currency} = {fmt(liveEff, base, { decimals: 4 })}{age != null && ` · ${age < 60 ? age + 'm' : Math.round(age / 60) + 'h'} old`}</> : 'Not available offline'}</div>
        </div>
        <div className="stepper" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => setMarkup((x) => Math.max(0, Math.round((x - 0.5) * 10) / 10))}>−</button>
          <span className="small num" style={{ width: 38, textAlign: 'center', fontWeight: 700 }}>{markup}%</span>
          <button onClick={() => setMarkup((x) => Math.round((x + 0.5) * 10) / 10)}>+</button>
        </div>
      </div>

      {fixed.map((f) => (
        <button key={f.id} className={`rate-opt ${sel === f.id ? 'on' : ''}`} onClick={() => { onPick({ mode: 'fixed', fixedId: f.id }); onClose(); }}>
          <span style={{ fontSize: 20 }}>🔒</span>
          <div className="grow"><div className="t">{f.label}</div><div className="s num">1 {currency} = {fmt(f.rate, base, { decimals: 4 })}</div></div>
          {amount > 0 && <span className="small muted num">{fmt(amount * f.rate, base)}</span>}
        </button>
      ))}

      {rateSel.locked && (
        <button className={`rate-opt ${sel === 'locked' ? 'on' : ''}`} onClick={() => { onPick({ ...rateSel }); onClose(); }}>
          <span style={{ fontSize: 20 }}>📌</span>
          <div className="grow"><div className="t">Keep saved rate</div><div className="s num">1 {currency} = {fmt(rateSel.locked, base, { decimals: 4 })}</div></div>
        </button>
      )}

      <div className="rate-opt" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
        <div className="t">Card / bank charged me exactly…</div>
        <div className="row" style={{ marginTop: 6 }}>
          <span className="grow small muted">Total in {base} from the SMS</span>
          <NumIn value={inrTotal} onChange={setInrTotal} placeholder={amount && liveRate ? String(Math.round(amount * liveRate)) : '0'} style={{ width: 130 }} />
        </div>
        {inrTotal && amount > 0 && <div className="small muted num" style={{ marginTop: 6 }}>= {fmtRate(Number(inrTotal) / amount)} per {currency}</div>}
        <button className="btn sm" style={{ marginTop: 10 }} disabled={!(Number(inrTotal) > 0 && amount > 0)} onClick={() => { onPick({ mode: 'custom', inrTotal, customRate: String(Number(inrTotal) / amount) }); onClose(); }}>Use this</button>
        <hr className="sep" />
        <div className="row">
          <span className="grow small muted">Or type a rate (₹ per 1 {currency})</span>
          <NumIn value={custom} onChange={setCustom} placeholder="0.29" style={{ width: 130 }} />
        </div>
        <button className="btn sm" style={{ marginTop: 10 }} disabled={!(Number(custom) > 0)} onClick={() => { onPick({ mode: 'custom', customRate: custom }); onClose(); }}>Use this rate</button>
      </div>
    </Sheet>
  );
}
