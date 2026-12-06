'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Sheet, Avatar, Icon, Check, relTime } from './ui.js';

const ITEM = 132; // px height of one reel card
const SPIN_MS = 4600;
const SEEN = 'ts_seat_seen';

export function latestDraw(draws) {
  return (draws || []).find((d) => !d.void) || null;
}

export function seatTally(draws, members) {
  const c = Object.fromEntries(members.map((m) => [m.id, 0]));
  for (const d of draws || []) if (!d.void && d.winner in c) c[d.winner]++;
  return c;
}

/** Home-screen card */
export function FrontSeatCard({ ctx }) {
  const d = latestDraw(ctx.state.draws);
  const w = d && ctx.m(d.winner);
  const [unseen, setUnseen] = useState(false);
  useEffect(() => { setUnseen(Boolean(d && d.by !== ctx.me && localStorage.getItem(SEEN) !== d.id)); }, [d?.id, ctx.me]); // eslint-disable-line
  return (
    <button className="card seat-card" onClick={() => ctx.open('seat')}>
      <span className="seat-ico">🚗</span>
      <div className="grow" style={{ textAlign: 'left' }}>
        <div className="caps" style={{ color: 'var(--accent)' }}>Front seat{d?.ride ? ` · ${d.ride}` : ''}</div>
        {w ? (
          <div style={{ fontWeight: 700, fontSize: 16, marginTop: 2 }}>{w.id === ctx.me ? 'You’re riding shotgun 🎉' : `${w.name} rides shotgun`}</div>
        ) : (
          <div style={{ fontWeight: 700, fontSize: 16, marginTop: 2 }}>Who sits next to the driver?</div>
        )}
        <div className="tiny faint" suppressHydrationWarning>{d ? `${d.kind === 'set' ? 'picked' : 'drawn'} by ${d.by === ctx.me ? 'you' : ctx.m(d.by)?.name} · ${relTime(d.at)}` : 'Tap to spin the lucky draw'}</div>
      </div>
      {w ? <Avatar m={w} size="lg" ring /> : <span className="btn sm" style={{ pointerEvents: 'none' }}>Spin</span>}
      {unseen && <span className="dot-new" />}
    </button>
  );
}

function shuffle(a) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

/** Full-screen section */
export default function FrontSeat({ ctx }) {
  const { state, me, members } = ctx;
  const draws = state.draws || [];
  const last = latestDraw(draws);
  const tally = useMemo(() => seatTally(draws, members), [draws, members]);

  const [driver, setDriver] = useState(last?.driver || null); // null = hired driver
  const [pool, setPool] = useState(() => {
    const p = last?.pool?.length > 1 ? last.pool : members.map((m) => m.id);
    return last?.driver && !p.includes(last.driver) ? [...p, last.driver] : p; // keep last driver "in the car"
  });
  const passengers = pool.filter((id) => id !== driver);
  const [fair, setFair] = useState(last ? last.fair !== false : true);
  const [ride, setRide] = useState('');
  const [reel, setReel] = useState(() => (last ? [last.winner] : ['?']));
  const [offset, setOffset] = useState(0);
  const [anim, setAnim] = useState(false);
  const [phase, setPhase] = useState(last ? 'shown' : 'idle'); // idle | spinning | won | shown
  const [result, setResult] = useState(last);
  const [replayNote, setReplayNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const timer = useRef();

  const minCount = Math.min(...passengers.map((id) => tally[id] ?? 0));
  const hat = fair ? passengers.filter((id) => (tally[id] ?? 0) === minCount) : passengers;

  const play = (winner, candidates, d) => {
    const cands = candidates.length ? candidates : [winner];
    const seq = [];
    const cycles = cands.length === 1 ? 10 : Math.max(6, Math.ceil(34 / cands.length));
    for (let i = 0; i < cycles; i++) seq.push(...shuffle(cands));
    if (seq[seq.length - 1] === winner && cands.length > 1) seq.push(cands.find((c) => c !== winner));
    seq.push(winner, ...shuffle(cands).slice(0, 2)); // a couple after, so the window isn't empty below
    const target = seq.length - 3;
    setAnim(false); setOffset(0); setReel(seq); setPhase('spinning'); setResult(null);
    requestAnimationFrame(() => requestAnimationFrame(() => { setAnim(true); setOffset(-target * ITEM); }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { setPhase('won'); setResult(d); try { localStorage.setItem(SEEN, d.id); } catch {} }, SPIN_MS + 60);
  };

  // Someone else drew while you were away → replay how it landed
  useEffect(() => {
    if (last && last.by !== me && localStorage.getItem(SEEN) !== last.id) {
      setReplayNote(`${ctx.m(last.by)?.name} ${last.kind === 'set' ? 'picked' : 'spun'} ${relTime(last.at)} — here's how it landed`);
      const t = setTimeout(() => play(last.winner, last.hat || last.pool || [last.winner], last), 450);
      return () => clearTimeout(t);
    }
    try { if (last) localStorage.setItem(SEEN, last.id); } catch {}
    return () => clearTimeout(timer.current);
  }, []); // eslint-disable-line

  const spin = async (action = 'draw', winner) => {
    if (busy || phase === 'spinning') return;
    setBusy(true); setReplayNote('');
    try {
      const r = await fetch('/api/seat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, pool: passengers, driver, fair, ride: ride.trim(), winner }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      if (action === 'reset') {
        setReel(['?']); setAnim(false); setOffset(0); setPhase('idle'); setResult(null); setConfirmReset(false);
        ctx.showToast('Front seat reset — everyone starts from zero'); ctx.load(); return;
      }
      if (action === 'set') { setReel([j.draw.winner]); setAnim(false); setOffset(0); setPhase('won'); setResult(j.draw); localStorage.setItem(SEEN, j.draw.id); }
      else play(j.draw.winner, j.draw.hat, j.draw);
      setPickMode(false);
      setTimeout(() => ctx.load(), action === 'set' ? 200 : SPIN_MS + 300);
    } catch (e) { ctx.showToast(e.message === 'Failed to fetch' ? 'No internet — the draw needs a connection' : e.message || 'Couldn’t draw'); }
    finally { setBusy(false); }
  };

  const toggle = (id) => setPool((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const winnerM = result && ctx.m(result.winner);
  const maxT = Math.max(1, ...Object.values(tally));

  return (
    <Sheet full onClose={ctx.close}>
      <div className="sheet-h">
        <button className="icon-btn" onClick={ctx.close} aria-label="Close"><Icon n="close" /></button>
        <h3>Front seat 🚗</h3>
        <span style={{ width: 40 }} />
      </div>
      <div className="sheet-b">
        {/* ── The reel ── */}
        <div className={`stage ${phase}`}>
          <div className="stage-lbl">{phase === 'spinning' ? 'Spinning…' : result ? (result.ride || 'Riding shotgun') : 'Lucky draw'}</div>
          <div className="window">
            <div className="reel" style={{ transform: `translateY(${offset}px)`, transition: anim ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.75, 0.08, 1)` : 'none' }}>
              {reel.map((id, i) => {
                const m = ctx.m(id);
                return (
                  <div key={i} className="reel-item" style={{ height: ITEM }}>
                    {m ? <><Avatar m={m} size="xl" /><span>{m.id === me ? 'You' : m.name}</span></> : <><span className="q">?</span><span>Who&rsquo;s it gonna be</span></>}
                  </div>
                );
              })}
            </div>
            <div className="frame" />
          </div>
          {phase === 'won' && <Confetti colors={members.map((m) => m.color)} />}
          <div className="stage-foot">
            {phase === 'won' || phase === 'shown' ? (
              winnerM && <><b>{winnerM.id === me ? 'You get the front seat!' : `${winnerM.name} gets the front seat`}</b><span>{result.kind === 'set' ? 'picked' : 'drawn'} by {result.by === me ? 'you' : ctx.m(result.by)?.name} · {relTime(result.at)}{result.driver ? ` · ${result.driver === me ? 'you\u2019re' : ctx.m(result.driver)?.name + ' is'} driving` : ''}{result.redraw ? ' · re-draw' : ''}</span></>
            ) : phase === 'spinning' ? <span>🥁</span> : <span>Pick who&rsquo;s in the car, then spin</span>}
          </div>
        </div>
        {replayNote && <p className="small muted" style={{ textAlign: 'center', margin: '8px 0 0' }}>{replayNote}</p>}

        {/* ── Controls ── */}
        <div className="section-h" style={{ marginTop: 18 }}><h2>Who&rsquo;s driving?</h2></div>
        <div className="chips">
          <button className={`chip-b ${driver === null ? 'on' : ''}`} onClick={() => setDriver(null)}>🧑‍✈️ Hired driver</button>
          {members.map((m) => (
            <button key={m.id} className={`chip-b ${driver === m.id ? 'on' : ''}`} onClick={() => { setDriver(m.id); setPool((p) => (p.includes(m.id) ? p : [...p, m.id])); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Avatar m={m} size="xs" /> {m.id === me ? 'Me' : m.name}
            </button>
          ))}
        </div>

        <div className="section-h"><h2>Who&rsquo;s in the car?</h2><span className="small muted">{passengers.length} passengers</span></div>
        <div className="chips">
          {members.map((m) => {
            const isDriver = m.id === driver;
            return (
              <button key={m.id} className={`chip-b ${pool.includes(m.id) && !isDriver ? 'on' : ''}`} disabled={isDriver} onClick={() => toggle(m.id)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, opacity: isDriver ? 0.55 : 1 }}>
                <Avatar m={m} size="xs" /> {m.id === me ? 'You' : m.name}{isDriver ? ' · 🚗 driving' : ''}
              </button>
            );
          })}
        </div>

        <button className="chk" onClick={() => setFair(!fair)} style={{ marginTop: 6 }}>
          <Check on={fair} />
          <div className="grow">
            <div style={{ fontWeight: 650 }}>Fair mode</div>
            <div className="small muted">{fair ? (hat.length === pool.length ? 'Everyone has had the same number of turns — all in the hat' : `Only ${hat.map((id) => (id === me ? 'you' : ctx.m(id)?.name)).join(', ')} in the hat (fewest front seats so far)`) : 'Everyone in the car has an equal chance'}</div>
          </div>
        </button>

        <div className="field" style={{ marginTop: 4 }}>
          <label>Which ride? (optional)</label>
          <input value={ride} onChange={(e) => setRide(e.target.value)} placeholder="e.g. Kandy → Ella" maxLength={40} enterKeyHint="done" />
        </div>
        <div className="chips" style={{ marginTop: 8 }}>
          {['Airport → Hotel', 'Day trip', 'Back to hotel', ...state.trip.places.slice(0, 4).map((p) => `→ ${p}`)].map((r) => (
            <button key={r} className={`chip-b ${ride === r ? 'on' : ''}`} style={{ padding: '7px 11px', fontSize: 13 }} onClick={() => setRide(ride === r ? '' : r)}>{r}</button>
          ))}
        </div>

        <button className="btn spin-btn" style={{ marginTop: 18 }} disabled={busy || phase === 'spinning' || passengers.length < 2} onClick={() => spin('draw')}>
          {phase === 'spinning' ? 'Spinning…' : passengers.length < 2 ? 'Need at least 2 passengers' : result ? '🎲 Spin again' : '🎲 Spin the wheel'}
        </button>
        <p className="tiny faint" style={{ textAlign: 'center', margin: '8px 0 0' }}>Everyone gets notified of the result. A re-spin within 15 min for the same ride replaces the last one.</p>

        {ctx.isAdmin && (
          <div style={{ marginTop: 14 }}>
            {!pickMode ? (
              <button className="btn ghost" onClick={() => setPickMode(true)}>👑 Pick directly (admin)</button>
            ) : (
              <div className="card pad">
                <div className="caps" style={{ marginBottom: 8 }}>Tap who sits in front</div>
                <div className="chips">
                  {members.filter((m) => m.id !== driver).map((m) => (
                    <button key={m.id} className="chip-b" onClick={() => spin('set', m.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Avatar m={m} size="xs" /> {m.id === me ? 'Me' : m.name}
                    </button>
                  ))}
                </div>
                <button className="small faint" style={{ marginTop: 10 }} onClick={() => setPickMode(false)}>Cancel</button>
              </div>
            )}
          </div>
        )}

        {/* ── Tally + history ── */}
        <div className="section-h"><h2>Shotgun tally</h2></div>
        <div className="card pad">
          {members.map((m) => (
            <div key={m.id} className="pp">
              <Avatar m={m} size="sm" />
              <div>
                <div className="row small" style={{ justifyContent: 'space-between', fontWeight: 650, marginBottom: 4 }}><span>{m.id === me ? 'You' : m.name}</span><span className="num">{tally[m.id]} {tally[m.id] === 1 ? 'time' : 'times'}</span></div>
                <div className="track"><div className="fill" style={{ width: `${(tally[m.id] / maxT) * 100}%`, background: m.color }} /></div>
              </div>
            </div>
          ))}
        </div>

        {ctx.isAdmin && draws.length > 0 && (
          <button className={`btn ${confirmReset ? 'danger' : 'ghost'}`} style={{ marginTop: 12 }}
            onClick={() => { if (!confirmReset) { setConfirmReset(true); setTimeout(() => setConfirmReset(false), 4000); return; } spin('reset'); }}>
            <Icon n="refresh" s={18} /> {confirmReset ? 'Tap again to reset tally & history' : 'Reset tally & history (admin)'}
          </button>
        )}

        {draws.length > 0 && (
          <>
            <div className="section-h"><h2>History</h2></div>
            <div className="card list">
              {draws.slice(0, 25).map((d) => (
                <div key={d.id} className="feed-i" style={{ opacity: d.void ? 0.45 : 1 }}>
                  <Avatar m={ctx.m(d.winner)} />
                  <div className="grow">
                    <div style={{ fontWeight: 650, textDecoration: d.void ? 'line-through' : 'none' }}>{d.winner === me ? 'You' : ctx.m(d.winner)?.name}{d.ride ? ` · ${d.ride}` : ''}</div>
                    <div className="when">{d.kind === 'set' ? '👑 picked' : `🎲 drawn from ${d.hat?.length || d.pool?.length}`} by {d.by === me ? 'you' : ctx.m(d.by)?.name} · {relTime(d.at)}{d.driver ? ` · 🚗 ${ctx.m(d.driver)?.name} drove` : ''}{d.void ? ' · replaced by a re-spin' : ''}</div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <div style={{ height: 20 }} />
      </div>
    </Sheet>
  );
}

function Confetti({ colors }) {
  const bits = useMemo(() => Array.from({ length: 46 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 46 + Math.random() * 0.4;
    const d = 110 + Math.random() * 150;
    return {
      x: Math.cos(a) * d, y: Math.sin(a) * d - 40, r: Math.random() * 720 - 360,
      c: [...colors, '#e39b2d', '#ffffff'][i % (colors.length + 2)], w: 6 + Math.random() * 6, delay: Math.random() * 120,
    };
  }), [colors]);
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ '--x': `${b.x}px`, '--y': `${b.y}px`, '--r': `${b.r}deg`, background: b.c, width: b.w, height: b.w * 0.45, animationDelay: `${b.delay}ms` }} />
      ))}
    </div>
  );
}
