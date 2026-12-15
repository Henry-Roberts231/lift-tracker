// Shared UI pieces.
import { h, render } from './vendor/preact.js';
import { useState, useEffect, useRef } from './vendor/preact-hooks.js';
import htm from './vendor/htm.js';
import { liveQuery } from './vendor/dexie.js';

export const html = htm.bind(h);
export { h, render, useState, useEffect, useRef };

/** Re-runs a database query whenever the data it read changes. */
export function useLive(fn, deps = [], init) {
  const [v, setV] = useState(init);
  useEffect(() => {
    const sub = liveQuery(fn).subscribe({ next: setV, error: e => console.error(e) });
    return () => sub.unsubscribe();
  }, deps);
  return v;
}

// ── formatting ──
export const fmtW = w => (w == null || w === '' ? '—' : String(+(+w).toFixed(2)));
export function fmtDate(s, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}
export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WD1 = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** One-line summary of a set, by exercise kind. */
export function setText(s, kind) {
  if (!s) return '';
  if (kind === 'time') return `${s.sec ?? '—'} sec`;
  if (kind === 'reps') return `${s.reps ?? '—'} reps`;
  if (kind === 'bodyweight') return s.weight ? `+${fmtW(s.weight)} × ${s.reps ?? '—'}` : `BW × ${s.reps ?? '—'}`;
  return `${fmtW(s.weight)} × ${s.reps ?? '—'}`;
}

// ── sheet ──
export function Sheet({ onClose, title, children }) {
  useEffect(() => {
    const k = e => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);
  return html`
    <div class="backdrop" onClick=${onClose}></div>
    <div class="sheet" role="dialog" aria-label=${title || 'Sheet'}>
      <div class="grab"></div>
      ${title && html`<h3>${title}</h3>`}
      ${children}
    </div>`;
}

/** Number pad for exact values (147.5, 225…). The first key press replaces the old value. */
export function Keypad({ label, unit, value, decimals = true, onDone, onClose }) {
  const [v, setV] = useState(value == null ? '' : String(value));
  const [fresh, setFresh] = useState(true);
  const press = k => {
    if (k === 'del') { setV(fresh ? '' : v.slice(0, -1)); setFresh(false); return; }
    if (k === '.' && (!decimals || (!fresh && v.includes('.')))) return;
    const next = (fresh ? '' : v) + k;
    if (next.replace('.', '').length > 5) return;
    setV(next); setFresh(false);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', decimals ? '.' : '', '0', 'del'];
  return html`<${Sheet} title=${label} onClose=${onClose}>
    <div class="kp-val num">${v || html`<span class="faint">0</span>`}<small>${unit}</small></div>
    <div class="keys num">
      ${keys.map(k => k === '' ? html`<span></span>`
        : html`<button class="key" aria-label=${k === 'del' ? 'Delete' : k} onClick=${() => press(k)}>${k === 'del' ? '⌫' : k}</button>`)}
    </div>
    <div class="actions"><button class="btn" onClick=${() => onDone(v === '' ? null : +v)}>Done</button></div>
  </${Sheet}>`;
}

export function Stepper({ value, min = 0, max = 99, step = 1, onChange, fmt = x => x }) {
  return html`<div class="stepper">
    <button aria-label="Less" onClick=${() => onChange(Math.max(min, value - step))}>−</button>
    <b class="num">${fmt(value)}</b>
    <button aria-label="More" onClick=${() => onChange(Math.min(max, value + step))}>+</button>
  </div>`;
}

/** Simple action menu as a sheet: [{ label, onClick, hint }] */
export function Menu({ title, items, onClose }) {
  return html`<${Sheet} title=${title} onClose=${onClose}>
    <div class="list">
      ${items.filter(Boolean).map(it => html`
        <button class="li" onClick=${() => { onClose(); it.onClick(); }}>
          <span class="t">${it.label}${it.hint && html`<small>${it.hint}</small>`}</span>
        </button>`)}
    </div>
    <div class="actions"><button class="btn alt" onClick=${onClose}>Cancel</button></div>
  </${Sheet}>`;
}

// ── toast with undo ──
let showToast = () => {};
export function toast(text, undo) { showToast({ text, undo, key: Date.now() }); }
export function Toaster() {
  const [t, setT] = useState(null);
  showToast = setT;
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => setT(null), 6000);
    return () => clearTimeout(id);
  }, [t?.key]);
  if (!t) return null;
  return html`<div class="toast" role="status">${t.text}
    ${t.undo && html`<button onClick=${() => { t.undo(); setT(null); }}>Undo</button>`}</div>`;
}

// ── icons (stroke, 26px) ──
const ic = d => html`<svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const Icons = {
  today: ic(html`<rect x="4" y="5" width="18" height="17" rx="3"/><path d="M4 10h18M9 3v4M17 3v4"/>`),
  history: ic(html`<path d="M4 20l6-7 4 4 8-10"/>`),
  exercises: ic(html`<circle cx="11.5" cy="11.5" r="6.5"/><path d="M16.5 16.5L22 22"/>`),
  you: ic(html`<circle cx="13" cy="9" r="4"/><path d="M5 22c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5"/>`),
};
