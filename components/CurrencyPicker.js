'use client';
import { useMemo, useState } from 'react';
import { curMeta, fmt } from '../lib/money.js';
import { Sheet, Check } from './ui.js';

const RECENT = 'ts_recent_cur';
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };

/** Trip currencies on top, recently used next, then every currency we have a live rate for (searchable). */
export default function CurrencyPicker({ value, base, rates, quick, fixedRates = [], onPick, onClose, title = 'Currency', note }) {
  const [q, setQ] = useState('');
  const all = useMemo(() => {
    const codes = new Set([base, ...quick, ...Object.keys(rates?.inrPer || {}), ...fixedRates.map((r) => r.currency)]);
    return [...codes].map((c) => ({ c, m: curMeta(c) })).sort((a, b) => a.m.name.localeCompare(b.m.name));
  }, [rates, quick, base, fixedRates]);
  const top = [...new Set([...quick, base, ...readRecent()])];
  const term = q.trim().toLowerCase();
  const match = (x) => !term || x.c.toLowerCase().includes(term) || x.m.name.toLowerCase().includes(term);

  const pick = (c) => {
    if (!quick.includes(c) && c !== base) { try { localStorage.setItem(RECENT, JSON.stringify([c, ...readRecent().filter((x) => x !== c)].slice(0, 4))); } catch {} }
    onPick(c);
    onClose();
  };

  const Row = ({ c }) => {
    const m = curMeta(c);
    const live = rates?.inrPer?.[c];
    const locked = fixedRates.some((r) => r.currency === c);
    return (
      <button className="chk" onClick={() => pick(c)}>
        <span style={{ fontSize: 26, width: 32, textAlign: 'center' }}>{m.flag}</span>
        <div className="grow">
          <div style={{ fontWeight: 700 }}>{c} {locked && <span className="pill sm" style={{ marginLeft: 4 }}>🔒 locked rate</span>}</div>
          <div className="small muted ellip">{m.name}</div>
        </div>
        <span className="small muted num">{c === base ? 'Base' : live ? `1 = ${fmt(live, base, { decimals: live < 1 ? 4 : 2 })}` : 'no live rate'}</span>
        <Check on={value === c} radio />
      </button>
    );
  };

  const topList = all.filter((x) => top.includes(x.c) && match(x)).sort((a, b) => top.indexOf(a.c) - top.indexOf(b.c));
  const rest = all.filter((x) => !top.includes(x.c) && match(x));

  return (
    <Sheet title={title} onClose={onClose}>
      <input
        className="title-in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search — euro, AED, baht, THB…"
        autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="search" style={{ marginBottom: 6 }}
      />
      {topList.length > 0 && <div className="caps" style={{ margin: '10px 4px 0' }}>Trip & recent</div>}
      {topList.map((x) => <Row key={x.c} c={x.c} />)}
      {rest.length > 0 && <div className="caps" style={{ margin: '14px 4px 0' }}>All currencies</div>}
      {rest.map((x) => <Row key={x.c} c={x.c} />)}
      {!topList.length && !rest.length && <p className="small muted" style={{ textAlign: 'center', padding: 20 }}>No currency matches “{q}”.</p>}
      <p className="tiny faint" style={{ marginTop: 12 }}>{note || 'Currencies without a locked rate use the live rate at the moment you add the expense (+ markup for card/UPI). That rate is saved with the expense and never changes afterwards.'}</p>
    </Sheet>
  );
}
