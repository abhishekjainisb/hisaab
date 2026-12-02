'use client';
import { useRef } from 'react';

// Calculator keypad — the phone keyboard never opens for the main amount.
// Supports quick sums like 1200+450 or 3×850.
const KEYS = ['1', '2', '3', '÷', '4', '5', '6', '×', '7', '8', '9', '−', '.', '0', '⌫', '+'];

export function applyKey(expr, k) {
  if (k === '⌫') return expr.slice(0, -1);
  if (k === 'C') return '';
  const ops = '+−×÷';
  const last = expr.slice(-1);
  if (ops.includes(k)) {
    if (!expr) return expr;
    if (ops.includes(last)) return expr.slice(0, -1) + k;
    if (last === '.') return expr.slice(0, -1) + k;
    return expr + k;
  }
  const lastNum = expr.split(/[+−×÷]/).pop();
  if (k === '.') {
    if (lastNum.includes('.')) return expr;
    return expr + (lastNum === '' ? '0.' : '.');
  }
  if (lastNum.includes('.') && lastNum.split('.')[1].length >= 2) return expr; // 2 decimals max
  if (lastNum === '0' && k !== '.') return expr.slice(0, -1) + k; // no leading zeros
  if (lastNum.replace('.', '').length >= 9) return expr;
  return expr + k;
}

export default function Keypad({ onKey, onSave, saveLabel = 'Save', canSave = true }) {
  const holdTimer = useRef(null);
  const press = (k) => (e) => {
    e.preventDefault();
    onKey(k);
    if (k === '⌫') holdTimer.current = setTimeout(() => onKey('C'), 550);
  };
  const release = () => clearTimeout(holdTimer.current);
  return (
    <div className="keypad-wrap">
      <div className="keypad">
        {KEYS.map((k) => (
          <button
            key={k}
            className={`key ${'+−×÷'.includes(k) ? 'op' : ''}`}
            onPointerDown={press(k)}
            onPointerUp={release}
            onPointerLeave={release}
            aria-label={k === '⌫' ? 'Delete' : k}
          >
            {k}
          </button>
        ))}
        {onSave && (
          <button className="key save" disabled={!canSave} onClick={onSave}>{saveLabel}</button>
        )}
      </div>
    </div>
  );
}
