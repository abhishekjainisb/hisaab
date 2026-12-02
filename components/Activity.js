'use client';
import { fmt } from '../lib/money.js';
import { Avatar, catOf, relTime } from './ui.js';
import NotifyBanner from './NotifyBanner.js';

const VERB = { add: 'added', edit: 'edited', delete: 'deleted', confirm: 'confirmed receiving', settings: '' };

export default function Activity({ ctx, seenAt }) {
  const { state, me, base } = ctx;
  const items = state.activity;
  return (
    <div className="page">
      <div className="topbar"><div><h1>Activity</h1><div className="sub">Every add, edit and delete — nothing is silent</div></div></div>
      <NotifyBanner ctx={ctx} />
      {!items.length ? (
        <div className="empty"><div className="e">🔔</div><h3>Quiet so far</h3><p>Changes by anyone in the group show up here.</p></div>
      ) : (
        <div className="card list">
          {items.map((a) => {
            const entry = state.entries.find((e) => e.id === a.entryId);
            const who = a.actor === me ? 'You' : ctx.m(a.actor)?.name;
            const isNew = a.actor !== me && a.at > seenAt;
            return (
              <button key={a.id} className={`feed-i ${isNew ? 'new' : ''}`} style={{ width: '100%', textAlign: 'left' }} onClick={() => entry && ctx.open('detail', entry)}>
                <Avatar m={ctx.m(a.actor)} />
                <div className="grow">
                  <div style={{ fontSize: 15 }}>
                    <b>{who}</b>{' '}
                    {a.kind === 'settings' ? a.title : a.type === 'settle'
                      ? <>{VERB[a.kind]} a payment <b>{a.title}</b></>
                      : <>{VERB[a.kind]} {a.personal ? 'a personal expense' : ''} <b style={{ textDecoration: a.kind === 'delete' ? 'line-through' : 'none' }}>{catOf(a.category).emoji} {a.title}</b></>}
                  </div>
                  {a.amount ? <div className="small muted num" style={{ marginTop: 2 }}>{fmt(a.amount, a.currency)}{a.currency !== base ? ` · ${fmt(a.base, base)}` : ''}</div> : null}
                  <div className="when">{relTime(a.at)}</div>
                </div>
                {isNew && <span style={{ width: 9, height: 9, borderRadius: 9, background: 'var(--neg)', marginTop: 6 }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
