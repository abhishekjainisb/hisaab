// Pure money logic — shared by server (validation) and client (live preview).
// Convention: `rate` = how many BASE units (INR) one unit of the entry currency is worth,
// already including any markup. baseAmount = amount × rate.

import { CURRENCY_META } from '../trip.config.js';

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const EPS = 0.011;

/** Distribute `total` across ids by raw weights, rounding to 2dp, pushing leftover cents to the largest raw parts. */
function distribute(total, ids, weights) {
  const wSum = ids.reduce((s, id) => s + (weights[id] || 0), 0);
  if (wSum <= 0) return null;
  const raw = ids.map((id) => ({ id, v: (total * (weights[id] || 0)) / wSum }));
  const out = {};
  raw.forEach((r) => (out[r.id] = Math.floor(r.v * 100) / 100));
  let left = Math.round((total - Object.values(out).reduce((a, b) => a + b, 0)) * 100);
  const order = [...raw].sort((a, b) => (b.v * 100 - Math.floor(b.v * 100)) - (a.v * 100 - Math.floor(a.v * 100)));
  for (let i = 0; left > 0 && order.length; i = (i + 1) % order.length, left--) out[order[i].id] = round2(out[order[i].id] + 0.01);
  return out;
}

/**
 * split = { mode: 'equal'|'exact'|'percent'|'shares', members: [ids], values: {id: number} }
 * Returns { owed: {id: amount in entry currency}, error: string|null, remaining: number }
 */
export function computeOwed(amount, split) {
  const members = (split?.members || []).filter(Boolean);
  const values = split?.values || {};
  if (!(amount > 0)) return { owed: {}, error: 'Enter an amount', remaining: 0 };
  if (!members.length) return { owed: {}, error: 'Pick at least one person', remaining: amount };
  const mode = split.mode || 'equal';

  if (mode === 'equal') {
    const w = Object.fromEntries(members.map((id) => [id, 1]));
    return { owed: distribute(amount, members, w), error: null, remaining: 0 };
  }
  if (mode === 'exact') {
    const owed = {};
    members.forEach((id) => (owed[id] = round2(Number(values[id]) || 0)));
    const sum = Object.values(owed).reduce((a, b) => a + b, 0);
    const remaining = round2(amount - sum);
    return { owed, remaining, error: Math.abs(remaining) > EPS ? (remaining > 0 ? 'left to assign' : 'over by') : null };
  }
  if (mode === 'percent') {
    const pSum = members.reduce((s, id) => s + (Number(values[id]) || 0), 0);
    const remaining = round2(100 - pSum);
    if (Math.abs(remaining) > 0.01) return { owed: {}, remaining, error: remaining > 0 ? '% left' : '% over' };
    return { owed: distribute(amount, members, Object.fromEntries(members.map((id) => [id, Number(values[id]) || 0]))), remaining: 0, error: null };
  }
  if (mode === 'shares') {
    const w = Object.fromEntries(members.map((id) => [id, Math.max(0, Number(values[id] ?? 1) || 0)]));
    const owed = distribute(amount, members, w);
    return owed ? { owed, remaining: 0, error: null } : { owed: {}, remaining: 0, error: 'Shares must add up to more than 0' };
  }
  return { owed: {}, error: 'Unknown split', remaining: 0 };
}

/** paidBy = {id: amount}. Validates it sums to amount. */
export function checkPaidBy(amount, paidBy) {
  const sum = Object.values(paidBy || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  const remaining = round2(amount - sum);
  return { remaining, error: Math.abs(remaining) > EPS ? 'Payers don’t add up to the total' : null };
}

/** Effective rate from a rate selection. sel = {mode:'live'|'fixed'|'custom'|'base', liveRate, markupPct, fixedRate, customRate} */
export function effectiveRate({ currency, base, mode, liveRate, markupPct = 0, fixedRate, customRate }) {
  if (currency === base) return 1;
  if (mode === 'fixed') return Number(fixedRate) || 0;
  if (mode === 'custom') return Number(customRate) || 0;
  return (Number(liveRate) || 0) * (1 + (Number(markupPct) || 0) / 100);
}

/** Core ledger. entries: expenses + settlements (non-deleted). Returns per-member base-currency figures. */
export function ledger(entries, memberIds) {
  const z = () => Object.fromEntries(memberIds.map((id) => [id, 0]));
  const net = z(), paid = z(), share = z(), personal = z(), sent = z(), received = z();
  // pair[a][b] = what a owes b (gross, before netting)
  const pair = Object.fromEntries(memberIds.map((a) => [a, z()]));
  let groupTotal = 0;

  for (const e of entries) {
    if (e.deleted) continue;
    const r = Number(e.rate) || 0;
    if (e.type === 'expense') {
      const base = e.amount * r;
      if (e.personal) {
        const who = e.createdBy;
        if (who in personal) personal[who] += base;
        continue;
      }
      groupTotal += base;
      const payers = Object.entries(e.paidBy || {});
      const paidTotal = payers.reduce((s, [, a]) => s + a, 0) || 1;
      for (const [id, a] of payers) if (id in net) { net[id] += a * r; paid[id] += a * r; }
      for (const [id, o] of Object.entries(e.owed || {})) {
        if (!(id in net)) continue;
        net[id] -= o * r;
        share[id] += o * r;
        for (const [p, a] of payers) if (p !== id && p in pair) pair[id][p] += o * r * (a / paidTotal);
      }
    } else if (e.type === 'settle') {
      const base = e.amount * r;
      if (e.from in net) { net[e.from] += base; sent[e.from] += base; }
      if (e.to in net) { net[e.to] -= base; received[e.to] += base; }
      if (e.from in pair && e.to in pair) pair[e.from][e.to] -= base;
    }
  }

  // Detailed (non-simplified) debts: net each pair.
  const detailed = [];
  for (let i = 0; i < memberIds.length; i++)
    for (let j = i + 1; j < memberIds.length; j++) {
      const a = memberIds[i], b = memberIds[j];
      const d = pair[a][b] - pair[b][a];
      if (d > 0.5) detailed.push({ from: a, to: b, amount: d });
      else if (d < -0.5) detailed.push({ from: b, to: a, amount: -d });
    }

  return { net, paid, share, personal, sent, received, groupTotal, detailed, simplified: simplify(net) };
}

/** Minimum-ish transfers: greedily match the biggest debtor with the biggest creditor. */
export function simplify(net) {
  const debt = [], cred = [];
  for (const [id, v] of Object.entries(net)) {
    if (v < -0.5) debt.push({ id, v: -v });
    else if (v > 0.5) cred.push({ id, v });
  }
  const out = [];
  while (debt.length && cred.length) {
    debt.sort((a, b) => b.v - a.v);
    cred.sort((a, b) => b.v - a.v);
    const d = debt[0], c = cred[0];
    const x = Math.min(d.v, c.v);
    out.push({ from: d.id, to: c.id, amount: x });
    d.v -= x; c.v -= x;
    if (d.v < 0.5) debt.shift();
    if (c.v < 0.5) cred.shift();
  }
  return out;
}

// ── Formatting ──────────────────────────────────────────────
const metaCache = {};
export function curMeta(code) {
  if (CURRENCY_META[code]) return CURRENCY_META[code];
  if (metaCache[code]) return metaCache[code];
  let symbol = code, decimals = 2, name = code;
  try {
    const nf = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' });
    symbol = nf.formatToParts(1).find((p) => p.type === 'currency')?.value || code;
    decimals = nf.resolvedOptions().maximumFractionDigits;
    if (/^[A-Z]{3}$/.test(symbol) || symbol === '$') symbol = code; // avoid ambiguous "$" for AUD/CAD etc.
  } catch {}
  try { name = new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) || code; } catch {}
  const cc = code.slice(0, 2);
  const flag = /^[A-Z]{2}$/.test(cc) && !code.startsWith('X') ? String.fromCodePoint(...[...cc].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : '💱';
  return (metaCache[code] = { symbol, decimals, name, flag });
}

export function fmt(amount, currency = 'INR', { decimals, sign = false, compact = false } = {}) {
  const meta = curMeta(currency);
  let d = decimals ?? meta.decimals;
  const abs = Math.abs(amount || 0);
  if (d === 0 && abs > 0 && abs < 10 && Math.round(abs) !== abs) d = 2;
  let num;
  if (compact && abs >= 100000) num = (abs / 100000).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + 'L';
  else if (compact && abs >= 1000 && currency !== 'INR') num = (abs / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 }) + 'k';
  else num = abs.toLocaleString(currency === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const s = meta.symbol.length > 1 && !['S$'].includes(meta.symbol) ? meta.symbol + ' ' : meta.symbol;
  const pre = amount < 0 ? '−' : sign && amount > 0 ? '+' : '';
  return pre + s + num;
}

export function fmtRate(rate) {
  if (!rate) return '—';
  return rate >= 10 ? rate.toFixed(2) : rate >= 1 ? rate.toFixed(3) : rate.toFixed(4);
}

/** Evaluate a keypad expression like "1200+350×2" safely (no eval). */
export function evalExpr(expr) {
  const s = String(expr || '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/[^0-9.+\-*/]/g, '');
  if (!s) return 0;
  const tokens = s.match(/(\d*\.?\d+|\d+\.|[+\-*/])/g) || [];
  // shunting-yard light: handle * / first, then + -
  const nums = [], ops = [];
  let expectNum = true;
  for (const t of tokens) {
    if (/^[+\-*/]$/.test(t)) {
      if (expectNum) continue; // ignore leading/duplicate operators
      ops.push(t); expectNum = true;
    } else { nums.push(parseFloat(t)); expectNum = false; }
  }
  if (ops.length >= nums.length) ops.length = Math.max(0, nums.length - 1);
  const n2 = [nums[0] ?? 0], o2 = [];
  ops.forEach((op, i) => {
    const b = nums[i + 1];
    if (op === '*') n2[n2.length - 1] *= b;
    else if (op === '/') n2[n2.length - 1] = b ? n2[n2.length - 1] / b : 0;
    else { o2.push(op); n2.push(b); }
  });
  let r = n2[0];
  o2.forEach((op, i) => (r = op === '+' ? r + n2[i + 1] : r - n2[i + 1]));
  return Number.isFinite(r) ? round2(r) : 0;
}
