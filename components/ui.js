'use client';
import { useEffect, useRef } from 'react';
import { CATEGORIES } from '../trip.config.js';

export const uid = () => (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).slice(0, 20);
export const todayISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const catOf = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

export function Avatar({ m, size = '', ring }) {
  if (!m) return null;
  return (
    <span className={`av ${size}`} style={{ background: m.color, boxShadow: ring ? `0 0 0 2px var(--bg), 0 0 0 4px ${m.color}` : undefined }}>
      {m.initial}
    </span>
  );
}

export function AvStack({ ids, members, size = 'sm', max = 4 }) {
  const list = ids.map((id) => members.find((m) => m.id === id)).filter(Boolean);
  return (
    <span className="av-stack">
      {list.slice(0, max).map((m) => <Avatar key={m.id} m={m} size={size} />)}
      {list.length > max && <span className={`av ${size}`} style={{ background: 'var(--ink-3)' }}>+{list.length - max}</span>}
    </span>
  );
}

export function Sheet({ title, onClose, children, footer, full, right }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  return (
    <>
      {!full && <div className="scrim" onClick={onClose} />}
      <div className={`sheet ${full ? 'full' : ''}`} role="dialog" aria-modal="true">
        {!full && <div className="grab" />}
        {!full && (title || onClose) && (
          <div className="sheet-h">
            <h3>{title}</h3>
            <div className="row">{right}<button className="icon-btn" onClick={onClose} aria-label="Close"><Icon n="close" /></button></div>
          </div>
        )}
        {full ? children : <div className="sheet-b">{children}</div>}
        {footer && <div className="sheet-f">{footer}</div>}
      </div>
    </>
  );
}

export function Seg({ value, onChange, options }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Numeric text field that always opens the iPhone number pad. */
export function NumIn({ value, onChange, decimal = true, className = 'split-in', placeholder = '0', autoFocus, ...rest }) {
  const ref = useRef(null);
  return (
    <input
      ref={ref}
      className={className}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      pattern={decimal ? '[0-9]*[.,]?[0-9]*' : '[0-9]*'}
      enterKeyHint="done"
      autoComplete="off"
      autoCorrect="off"
      placeholder={placeholder}
      value={value ?? ''}
      autoFocus={autoFocus}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onChange={(e) => {
        let v = e.target.value.replace(',', '.').replace(decimal ? /[^0-9.]/g : /[^0-9]/g, '');
        const i = v.indexOf('.');
        if (i >= 0) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 4);
        onChange(v);
      }}
      {...rest}
    />
  );
}

export function Check({ on, radio }) {
  return <span className={`box ${radio ? 'radio' : ''} ${on ? 'on' : ''}`}>{on && <Icon n="check" s={16} w={3} />}</span>;
}

export function relTime(ts) {
  const d = (Date.now() - ts) / 1000;
  if (d < 45) return 'just now';
  if (d < 3600) return `${Math.round(d / 60)}m ago`;
  if (d < 86400) return `${Math.round(d / 3600)}h ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

export function dayLabel(iso) {
  const t = todayISO();
  const y = new Date(Date.now() - 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (iso === t) return 'Today';
  if (iso === y) return 'Yesterday';
  return new Date(iso + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  bell: 'M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  swap: 'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5 10 17 19 7',
  chev: 'm9 6 6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  cloud: 'M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  download: 'M12 4v12M6 11l6 6 6-6M5 20h14',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
};
export function Icon({ n, s = 22, w = 2 }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[n]} />
    </svg>
  );
}
