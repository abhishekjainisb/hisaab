import { TRIP, CATEGORIES, METHODS, membersWithColors } from '../trip.config.js';
import { getJSON, setJSON, hgetall, hget, hset, lpushTrim, lrange } from './db.js';
import { getRates } from './rates.js';
import { computeOwed, checkPaidBy, round2, fmt, ledger } from './money.js';
import { sendPush, vapid, hasSubscription } from './push.js';

const BASE = TRIP.baseCurrency;
const memberIds = TRIP.members.map((m) => m.id);
const nameOf = (id) => TRIP.members.find((m) => m.id === id)?.name || id;
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

export async function getSettings() {
  let s = (await getJSON('settings')) || {};
  if (s.fixedRates && !s.v2) {
    // v2: card payments moved to live + markup — drop the old default card/forex locked rates
    s = { ...s, v2: true, fixedRates: s.fixedRates.filter((r) => !['fx-card-lkr', 'fx-card-usd'].includes(r.id)), markupPct: s.markupPct || TRIP.defaults.markupPct };
    await setJSON('settings', s);
  }
  if (s.fixedRates && !s.v3) {
    // v3: locked cash rates for LKR and USD; every other currency uses the live rate
    const add = TRIP.defaults.fixedRates.filter((d) => !s.fixedRates.some((r) => r.currency === d.currency));
    s = { ...s, v2: true, v3: true, fixedRates: [...s.fixedRates, ...add] };
    await setJSON('settings', s);
  }
  return {
    markupPct: s.markupPct ?? TRIP.defaults.markupPct,
    budgetPerPerson: s.budgetPerPerson ?? TRIP.defaults.budgetPerPerson,
    fixedRates: s.fixedRates ?? TRIP.defaults.fixedRates,
    upi: s.upi || {},
  };
}

export async function updateSettings(me, patch) {
  const cur = await getSettings();
  const next = { ...cur };
  const tripKeys = ['markupPct', 'budgetPerPerson', 'fixedRates'].filter((k) => k in patch);
  if (tripKeys.length && me !== TRIP.admin) throw bad(`Only ${nameOf(TRIP.admin)} can change trip settings`, 403);
  if ('markupPct' in patch) next.markupPct = clamp(Number(patch.markupPct) || 0, -10, 25);
  if ('budgetPerPerson' in patch) next.budgetPerPerson = Math.max(0, Number(patch.budgetPerPerson) || 0);
  if (Array.isArray(patch.fixedRates))
    next.fixedRates = patch.fixedRates
      .filter((r) => r && r.currency && Number(r.rate) > 0)
      .slice(0, 12)
      .filter((r) => /^[A-Za-z]{3}$/.test(r.currency))
      .map((r) => ({ id: String(r.id || 'fx-' + Math.random().toString(36).slice(2, 8)), currency: String(r.currency).toUpperCase(), label: String(r.label || 'Fixed rate').slice(0, 30), rate: Number(r.rate) }));
  if (patch.setPin) {
    if (me !== TRIP.admin) throw bad('Only the admin can set PINs', 403);
    const { id, pin } = patch.setPin;
    if (!memberIds.includes(id)) throw bad('Unknown person');
    if (!/^\d{4}$/.test(String(pin))) throw bad('PIN must be 4 digits');
    const { setPin } = await import('./auth.js');
    await setPin(id, pin);
    return cur;
  }
  if (typeof patch.myUpi === 'string') next.upi = { ...cur.upi, [me]: patch.myUpi.trim().slice(0, 60) };
  await setJSON('settings', { ...next, v2: true, v3: true });
  if ('markupPct' in patch || patch.fixedRates) await log({ actor: me, kind: 'settings', title: 'updated exchange-rate settings', involved: memberIds });
  return next;
}

const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

/** Who an entry concerns: payers, people in the split, payer/receiver of a payment, and whoever added it. */
export function involvedIn(e) {
  if (e.type === 'settle') return [...new Set([e.from, e.to, e.createdBy])];
  return [...new Set([...Object.keys(e.paidBy || {}), ...Object.keys(e.owed || {}), e.createdBy])];
}
// Chinese wall: the admin sees every group entry; everyone else only sees entries they're part of.
// Personal ("Just me") expenses are visible only to their owner — admin included.
// Open book: everyone sees every entry, personal ones included. (Editing a personal expense is still owner-only.)
const canSee = () => () => true;
const visible = canSee;

export async function getState(me) {
  const [entriesMap, settings, rates, activity, subscribed, draws] = await Promise.all([
    hgetall('entries'), getSettings(), getRates(), lrange('activity', 200), hasSubscription(me), getJSON('draws'),
  ]);
  const entries = Object.values(entriesMap).filter((e) => !e.deleted).filter(visible(me))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);
  return {
    me,
    trip: { admin: TRIP.admin, appName: TRIP.appName, name: TRIP.name, subtitle: TRIP.subtitle, startDate: TRIP.startDate, endDate: TRIP.endDate, base: BASE, currencies: TRIP.currencies, places: TRIP.places },
    members: membersWithColors(),
    settings,
    rates,
    entries,
    // Activity feed is open to everyone (only personal "Just me" items stay private to their owner)
    activity,
    push: { enabled: true, publicKey: (await vapid()).publicKey, subscribed },
    pins: me === TRIP.admin ? await (await import('./auth.js')).allPins() : undefined,
    draws: (draws || []).slice(0, 60),
    // Group-wide fewest-payments plan, computed on ALL entries, but each person only receives
    // the transfers that involve them (the admin gets the full plan client-side anyway).
    settle: (() => {
      const all = Object.values(entriesMap).filter((e) => !e.deleted);
      const L = ledger(all, memberIds);
      return { net: round2(L.net[me] || 0), simplified: L.simplified.filter((t) => t.from === me || t.to === me).map((t) => ({ ...t, amount: round2(t.amount) })) };
    })(),
    serverTime: Date.now(),
  };
}

function cleanDate(d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
}

function normalize(me, input, existing) {
  const id = String(input.id || '').slice(0, 40);
  if (!/^[a-zA-Z0-9_-]{6,40}$/.test(id)) throw bad('Bad id');
  const currency = String(input.currency || BASE).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw bad('Pick a currency');
  const amount = round2(Number(input.amount));
  if (!(amount > 0) || amount > 1e9) throw bad('Enter a valid amount');
  const rate = currency === BASE ? 1 : Number(input.rate);
  if (!(rate > 0)) throw bad('Exchange rate missing — pick a rate');
  const common = {
    id, amount, currency, rate,
    rateMode: currency === BASE ? 'base' : ['live', 'fixed', 'custom'].includes(input.rateMode) ? input.rateMode : 'custom',
    rateLabel: String(input.rateLabel || '').slice(0, 40),
    liveRate: Number(input.liveRate) || null,
    markupPct: Number(input.markupPct) || 0,
    method: METHODS.some((m) => m.id === input.method) ? input.method : 'cash',
    date: cleanDate(input.date),
    note: String(input.note || '').slice(0, 200),
    createdBy: existing?.createdBy || me,
    createdAt: existing?.createdAt || Date.now(),
    updatedBy: me,
    updatedAt: Date.now(),
  };

  if (input.type === 'settle') {
    const { from, to } = input;
    if (!memberIds.includes(from) || !memberIds.includes(to) || from === to) throw bad('Pick who paid whom');
    const method = ['upi', 'cash', 'bank', 'card', 'other'].includes(input.method) ? input.method : 'upi';
    const reference = String(input.reference || '').trim().slice(0, 40);
    // Receiver confirmation: auto-confirmed if the receiver records it; any material edit by someone else resets it.
    const material = existing && (existing.from !== from || existing.to !== to || existing.amount !== amount || existing.currency !== currency);
    let confirmedBy = existing?.confirmedBy || null, confirmedAt = existing?.confirmedAt || null;
    if (me === to) { confirmedBy = me; confirmedAt = existing?.confirmedBy === me && !material ? existing.confirmedAt : Date.now(); }
    else if (material) { confirmedBy = null; confirmedAt = null; }
    const owedBefore = Number(input.owedBefore);
    return { ...common, type: 'settle', from, to, method, reference, confirmedBy, confirmedAt, owedBefore: Number.isFinite(owedBefore) ? round2(owedBefore) : existing?.owedBefore ?? null };
  }

  const category = CATEGORIES.some((c) => c.id === input.category) ? input.category : 'other';
  const title = String(input.title || '').trim().slice(0, 80) || CATEGORIES.find((c) => c.id === category).label;
  const place = String(input.place || '').trim().slice(0, 40);
  const personal = Boolean(input.personal);
  const owner = existing?.createdBy || me;

  if (personal) {
    if (owner !== me) throw bad('Only the owner can edit a personal expense', 403);
    return { ...common, type: 'expense', title, category, place, personal: true, paidBy: { [me]: amount }, split: { mode: 'equal', members: [me], values: {} }, owed: { [me]: amount } };
  }

  const paidBy = {};
  for (const [k, v] of Object.entries(input.paidBy || {})) if (memberIds.includes(k) && Number(v) > 0) paidBy[k] = round2(Number(v));
  if (!Object.keys(paidBy).length) throw bad('Who paid?');
  const pc = checkPaidBy(amount, paidBy);
  if (pc.error) throw bad(pc.error);

  const split = {
    mode: ['equal', 'exact', 'percent', 'shares'].includes(input.split?.mode) ? input.split.mode : 'equal',
    members: (input.split?.members || []).filter((m) => memberIds.includes(m)),
    values: {},
  };
  for (const m of split.members) if (input.split?.values?.[m] != null) split.values[m] = Number(input.split.values[m]) || 0;
  const { owed, error, remaining } = computeOwed(amount, split);
  if (error) throw bad(`Split doesn’t add up (${error}${remaining ? ' ' + Math.abs(remaining) : ''})`);

  return { ...common, type: 'expense', title, category, place, personal: false, paidBy, split, owed };
}

async function log(a) {
  const item = { id: Math.random().toString(36).slice(2, 10), at: Date.now(), ...a };
  await lpushTrim('activity', item, 300);
  return item;
}

function baseAmt(e) { return e.amount * e.rate; }
function moneyLine(e) {
  return e.currency === BASE ? fmt(e.amount, BASE) : `${fmt(e.amount, e.currency)} (${fmt(baseAmt(e), BASE)})`;
}

function notifyFor(me, e, kind, prev) {
  if (e.personal) return [];
  const verb = kind === 'add' ? 'added' : kind === 'edit' ? 'edited' : 'deleted';
  const audience = new Set([...involvedIn(e), ...(prev ? involvedIn(prev) : []), TRIP.admin]);
  return memberIds.filter((id) => id !== me && audience.has(id)).map((to) => {
    if (e.type === 'settle') {
      if (kind === 'confirm') return { to, title: `✅ ${nameOf(e.to)} confirmed receiving ${fmt(e.amount * e.rate, BASE)}`, body: `from ${nameOf(e.from)}${e.reference ? ' · ref ' + e.reference : ''}`, tag: e.id + 'c' };
      const title = kind === 'delete' ? `${nameOf(me)} deleted a payment` : `💸 ${nameOf(e.from)} paid ${nameOf(e.to)}${kind === 'edit' ? ' (edited)' : ''}`;
      const ref = e.reference ? ` · ref ${e.reference}` : '';
      const ask = e.to === to && kind !== 'delete' && !e.confirmedBy ? ' — open the app to confirm you got it' : '';
      return { to, title, body: `${moneyLine(e)} via ${e.method.toUpperCase()}${ref}${ask}`, tag: e.id };
    }
    const share = (e.owed?.[to] || 0) * e.rate;
    const lent = (e.paidBy?.[to] || 0) * e.rate - share;
    const yours = lent > 0.5 ? ` · you get back ${fmt(lent, BASE)}` : share > 0.5 ? ` · your share ${fmt(share, BASE)}` : ' · not involved';
    return { to, title: `${nameOf(me)} ${verb} “${e.title}”`, body: `${moneyLine(e)}${kind === 'delete' ? '' : yours}`, tag: e.id };
  });
}

export async function saveEntry(me, input) {
  const existing = input.id ? await hget('entries', String(input.id)) : null;
  if (existing?.deleted) throw bad('This was deleted', 409);
  if (existing && !canSee(me)(existing)) throw bad('Not found', 404);
  const e = normalize(me, input, existing);
  await hset('entries', e.id, e);
  const kind = existing ? 'edit' : 'add';
  await log({ actor: me, kind, type: e.type, entryId: e.id, involved: [...new Set([...involvedIn(e), ...(existing && !existing.personal ? involvedIn(existing) : [])])], title: e.type === 'settle' ? `${nameOf(e.from)} → ${nameOf(e.to)}` : e.title, category: e.category, amount: e.amount, currency: e.currency, base: round2(baseAmt(e)), personal: !!e.personal });
  await sendPush(notifyFor(me, e, kind, existing));
  return e;
}

export async function confirmSettle(me, id) {
  const e = await hget('entries', String(id));
  if (!e || e.deleted || e.type !== 'settle') throw bad('Payment not found', 404);
  if (e.to !== me) throw bad(`Only ${nameOf(e.to)} can confirm receiving this`, 403);
  if (e.confirmedBy) return e;
  const next = { ...e, confirmedBy: me, confirmedAt: Date.now() };
  await hset('entries', e.id, next);
  await log({ actor: me, kind: 'confirm', type: 'settle', entryId: e.id, involved: involvedIn(e), title: `${nameOf(e.from)} → ${nameOf(e.to)}`, amount: e.amount, currency: e.currency, base: round2(baseAmt(e)) });
  await sendPush(notifyFor(me, next, 'confirm').filter((m) => m.to === e.from));
  return next;
}

export async function deleteEntry(me, id) {
  const e = await hget('entries', String(id));
  if (!e || e.deleted) return { ok: true };
  if (e.personal && e.createdBy !== me) throw bad(`Only ${nameOf(e.createdBy)} can delete their personal expense`, 403);
  await hset('entries', e.id, { ...e, deleted: true, deletedBy: me, deletedAt: Date.now() });
  await log({ actor: me, kind: 'delete', type: e.type, entryId: e.id, involved: involvedIn(e), title: e.type === 'settle' ? `${nameOf(e.from)} → ${nameOf(e.to)}` : e.title, category: e.category, amount: e.amount, currency: e.currency, base: round2(baseAmt(e)), personal: !!e.personal });
  await sendPush(notifyFor(me, e, 'delete'));
  return { ok: true };
}

/** An expense that was really someone paying someone back → turn it into a settlement (same amount, rate, date). */
export async function convertToSettle(me, { id, from, to }) {
  const e = await hget('entries', String(id));
  if (!e || e.deleted || e.type !== 'expense') throw bad('Expense not found', 404);
  if (e.personal) throw bad('Personal expenses can\u2019t be converted');
  if (!memberIds.includes(from) || !memberIds.includes(to) || from === to) throw bad('Pick who paid whom');
  const sid = (e.id + 'p').slice(0, 40);
  const settle = {
    id: sid, type: 'settle', from, to, amount: e.amount, currency: e.currency, rate: e.rate,
    rateMode: e.rateMode, rateLabel: e.rateLabel, liveRate: e.liveRate, markupPct: e.markupPct,
    method: ['upi', 'cash', 'card'].includes(e.method) ? e.method : 'other', date: e.date,
    reference: '', note: `Converted from expense \u201c${e.title}\u201d`.slice(0, 200),
    confirmedBy: me === to ? me : null, confirmedAt: me === to ? Date.now() : null, owedBefore: null,
    createdBy: e.createdBy, createdAt: e.createdAt, updatedBy: me, updatedAt: Date.now(), convertedFrom: e.id,
  };
  await hset('entries', sid, settle);
  await hset('entries', e.id, { ...e, deleted: true, deletedBy: me, deletedAt: Date.now(), convertedTo: sid });
  await log({ actor: me, kind: 'convert', type: 'settle', entryId: sid, involved: [...new Set([...involvedIn(e), from, to])], title: `\u201c${e.title}\u201d \u2192 payment ${nameOf(from)} \u2192 ${nameOf(to)}`, amount: e.amount, currency: e.currency, base: round2(baseAmt(e)) });
  const audience = new Set([...involvedIn(e), from, to, TRIP.admin]);
  await sendPush(memberIds.filter((x) => x !== me && audience.has(x)).map((x) => ({
    to: x, tag: sid, title: `🔁 ${nameOf(me)} fixed an entry`,
    body: `\u201c${e.title}\u201d is now a payment: ${nameOf(from)} paid ${nameOf(to)} ${moneyLine(e)}`,
  })));
  return settle;
}

// ── Front seat lucky draw ───────────────────────────────────
// Stored newest-first under `draws`. A re-draw for the same ride within 15 minutes
// voids the previous result so it doesn't count twice in the tally.
const REDRAW_MS = 15 * 60 * 1000;

export function seatCounts(draws) {
  const c = Object.fromEntries(memberIds.map((id) => [id, 0]));
  for (const d of draws || []) if (!d.void && d.winner in c) c[d.winner]++;
  return c;
}

export async function frontSeat(me, input) {
  const draws = (await getJSON('draws')) || [];
  if (input.action === 'reset') {
    if (me !== TRIP.admin) throw bad(`Only ${nameOf(TRIP.admin)} can reset the front seat`, 403);
    if (draws.length) await setJSON('draws_archive', [{ at: Date.now(), by: me, draws }, ...(((await getJSON('draws_archive')) || []).slice(0, 4))]);
    await setJSON('draws', []);
    await sendPush(memberIds.filter((id) => id !== me).map((to) => ({ to, tag: 'seat', url: '/?seat=1', title: '🚗 Front seat reset', body: `${nameOf(me)} cleared the tally — everyone starts from zero` })));
    return { reset: true };
  }
  const ride = String(input.ride || '').trim().slice(0, 40);
  const driver = memberIds.includes(input.driver) ? input.driver : null; // null = hired driver
  let winner, pool, hat, kind;

  if (input.action === 'set') {
    if (me !== TRIP.admin) throw bad(`Only ${nameOf(TRIP.admin)} can set the front seat directly`, 403);
    winner = input.winner;
    if (!memberIds.includes(winner)) throw bad('Pick someone');
    if (winner === driver) throw bad(`${nameOf(driver)} is driving`);
    pool = [winner]; hat = [winner]; kind = 'set';
  } else {
    pool = [...new Set((input.pool || []).filter((id) => memberIds.includes(id) && id !== driver))];
    if (pool.length < 2) throw bad('Need at least 2 passengers in the draw');
    hat = pool;
    if (input.fair) {
      // Fair mode: only people with the fewest front seats so far go in the hat
      const counts = seatCounts(draws);
      const min = Math.min(...pool.map((id) => counts[id]));
      hat = pool.filter((id) => counts[id] === min);
    }
    const crypto = await import('crypto');
    winner = hat[crypto.randomInt(hat.length)];
    kind = 'draw';
  }

  const last = draws[0];
  const redraw = last && !last.void && Date.now() - last.at < REDRAW_MS && (last.ride || '') === ride;
  if (redraw) draws[0] = { ...last, void: true, voidedBy: me };
  const d = { id: Math.random().toString(36).slice(2, 10), at: Date.now(), by: me, kind, ride, driver, pool, hat, fair: !!input.fair, winner, redraw: !!redraw };
  await setJSON('draws', [d, ...draws].slice(0, 200));

  const where = ride ? ` (${ride})` : '';
  const how = kind === 'set' ? `${nameOf(me)} picked` : `${nameOf(me)} spun the wheel`;
  await sendPush(memberIds.filter((id) => id !== me).map((to) => ({
    to, tag: 'seat', url: '/?seat=1',
    title: to === winner ? '🚗 You\u2019re riding shotgun!' : `🚗 ${nameOf(winner)} gets the front seat`,
    body: `${how}${where}${driver ? ` · ${nameOf(driver)} driving` : ''}${redraw ? ' · re-draw' : ''}`,
  })));
  return d;
}
