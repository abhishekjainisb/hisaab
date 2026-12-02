// Live mid-market rates (same family of numbers Google shows), refreshed every 3h.
// Primary: open.er-api.com (free, no key). Fallback: fawazahmed0 currency-api on jsDelivr.
import { getJSON, setJSON } from './db.js';
import { TRIP } from '../trip.config.js';

const TTL_MS = 3 * 60 * 60 * 1000;

async function fromErApi(base) {
  const r = await fetch(`https://open.er-api.com/v6/latest/${base}`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
  const j = await r.json();
  if (j.result !== 'success') throw new Error('er-api failed');
  return { perBase: j.rates, source: 'ExchangeRate-API', asOf: j.time_last_update_utc };
}
async function fromJsDelivr(base) {
  const b = base.toLowerCase();
  const r = await fetch(`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${b}.json`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
  const j = await r.json();
  const perBase = Object.fromEntries(Object.entries(j[b]).map(([k, v]) => [k.toUpperCase(), v]));
  return { perBase, source: 'currency-api', asOf: j.date };
}

/** Returns { inrPer: {LKR: 0.2775, USD: 92.59, INR: 1}, fetchedAt, source, asOf } */
export async function getRates(force = false) {
  const base = TRIP.baseCurrency;
  const cached = await getJSON('rates');
  // (re-fetch if an older cache only held a handful of currencies)
  if (!force && cached && Date.now() - cached.fetchedAt < TTL_MS && Object.keys(cached.inrPer || {}).length > 20) return cached;
  for (const src of [fromErApi, fromJsDelivr]) {
    try {
      const { perBase, source, asOf } = await src(base);
      const inrPer = { [base]: 1 };
      for (const [c, v] of Object.entries(perBase)) if (/^[A-Z]{3}$/.test(c) && v > 0) inrPer[c] = 1 / v;
      const out = { inrPer, fetchedAt: Date.now(), source, asOf };
      await setJSON('rates', out);
      return out;
    } catch (e) { console.warn('rates source failed', e.message); }
  }
  return cached || { inrPer: { [base]: 1 }, fetchedAt: 0, source: 'unavailable' };
}
