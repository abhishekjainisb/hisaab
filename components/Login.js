'use client';
import { useState, useEffect } from 'react';
import { Avatar, Icon } from './ui.js';

export default function Login({ members, tripName, subtitle }) {
  const [who, setWho] = useState(null);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState('enter'); // enter | create | confirm
  const [first, setFirst] = useState('');
  const [kicked, setKicked] = useState(false);
  useEffect(() => { if (localStorage.getItem('ts_kicked')) { setKicked(true); localStorage.removeItem('ts_kicked'); } }, []);

  const choose = async (m) => {
    setWho(m); setPin(''); setErr(''); setMode('enter');
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: m.id }) });
      const j = await r.json();
      if (j.canCreate) setMode('create');
      else if (j.hasPin === false) setMode('none:' + j.adminName);
      else if (j.error) setErr(j.error);
    } catch { setErr('No internet'); }
  };

  const fail = (msg) => { setErr(msg); setShake(true); setPin(''); setTimeout(() => setShake(false), 400); };

  useEffect(() => {
    if (pin.length !== 4 || busy) return;
    if (mode === 'create') { setFirst(pin); setPin(''); setMode('confirm'); return; }
    if (mode === 'confirm' && pin !== first) { setMode('create'); setFirst(''); fail('PINs didn\u2019t match — try again'); return; }
    setBusy(true);
    fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: who.id, pin, create: mode === 'confirm' }) })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.ok) { setPin(''); setErr(''); localStorage.setItem('ts_last_user', who.id); location.reload(); return; }
        if (j.hasPin === false) { setMode('create'); setPin(''); return; }
        fail(j.error || 'Wrong PIN');
      })
      .catch(() => fail('No internet'))
      .finally(() => setBusy(false));
  }, [pin, who, busy, mode, first]);

  const tap = (k) => (e) => {
    e.preventDefault();
    setErr('');
    setPin((p) => (k === '⌫' ? p.slice(0, -1) : p.length < 4 ? p + k : p));
  };

  if (!who)
    return (
      <div className="login page">
        <div className="caps" style={{ color: 'var(--accent)' }}>{subtitle}</div>
        <h1 style={{ marginTop: 8 }}>{tripName}<br /><span style={{ fontStyle: 'italic', color: 'var(--ink-2)' }}>trip money</span></h1>
        {kicked && <div className="card banner" style={{ marginTop: 18 }}><span className="e">📱</span><div className="small">You were signed out because your account was used to log in on another phone. Only one phone per person.</div></div>}
        <p className="muted" style={{ marginTop: 14, fontSize: 16 }}>Who's this?</p>
        <div className="who">
          {members.map((m) => (
            <button key={m.id} className="card" onClick={() => choose(m)}>
              <Avatar m={m} size="lg" />
              {m.name}
            </button>
          ))}
        </div>
      </div>
    );

  return (
    <div className="login page" key="pin">
      <button className="icon-btn" onClick={() => { setWho(null); setPin(''); setErr(''); }} aria-label="Back"><Icon n="back" /></button>
      <div style={{ textAlign: 'center', marginTop: 24 }}>
        <Avatar m={who} size="lg" />
        <h2 className="display" style={{ fontSize: 28, fontWeight: 540, margin: '14px 0 4px' }}>Hi {who.name}</h2>
        {mode.startsWith('none:') ? <div className="muted" style={{ marginTop: 8 }}>No PIN yet — ask <b>{mode.slice(5)}</b> to set one for you in Settings.</div> : <div className="muted">{mode === 'create' ? 'First time here — create a 4-digit PIN' : mode === 'confirm' ? 'Type the same PIN again' : 'Enter your 4-digit PIN'}</div>}
        <div className={`pin-dots ${shake ? 'shake' : ''}`}>
          {[0, 1, 2, 3].map((i) => <i key={i} className={pin.length > i ? 'on' : ''} />)}
        </div>
        <div className="neg small" style={{ minHeight: 20, fontWeight: 650 }}>{err}</div>
      </div>
      {!mode.startsWith('none:') && <div className="pinpad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
          k ? <button key={i} className="key" onPointerDown={tap(k)} aria-label={k === '⌫' ? 'Delete' : k}>{k}</button> : <span key={i} />
        )}
      </div>}
    </div>
  );
}
