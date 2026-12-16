// Shared UI pieces.
import { h, render } from './vendor/preact.js';
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from './vendor/preact-hooks.js';
import htm from './vendor/htm.js';
import { liveQuery } from './vendor/dexie.js';

export const html = htm.bind(h);
export { h, render, useState, useEffect, useLayoutEffect, useRef, useMemo };

/** True when the person asked the system for less motion. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const fmtW = w => (w == null || w === '' ? '—' : String(+(+w).toFixed(2)));
export function fmtDate(s, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, opts);
}
export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WD1 = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** One-line summary of a set, by exercise kind. */
/**
 * The one way past sets are written everywhere:
 *   135 lb × 8, 6, 5 · 140 lb × 4      BW × 12, 10      +25 lb × 8      45, 40 sec      12, 10 reps
 * One-arm sets: L 30 lb × 10, 9  /  R 30 lb × 10, 8
 */
export function setsText(sets, kind) {
  if (!sets?.length) return '';
  if (sets.some(s => s.side)) {
    return ['L', 'R', null].map(sd => [sd, sets.filter(s => (s.side || null) === sd)]).filter(([, g]) => g.length)
      .map(([sd, g]) => (sd ? sd + ' ' : '') + setsText(g.map(s => ({ ...s, side: null })), kind)).join('  /  ');
  }
  const rep = s => (s.reps == null ? '—' : `${s.approx ? '~' : ''}${s.reps}`);
  if (kind === 'time') return `${sets.map(s => s.sec ?? '—').join(', ')} sec`;
  if (kind === 'reps') return `${sets.map(rep).join(', ')} reps`;
  const load = s => (kind === 'bodyweight' ? (s.weight ? `+${fmtW(s.weight)} lb` : 'BW') : `${fmtW(s.weight)} lb`);
  const runs = []; // sets in a row at the same load share it
  for (const s of sets) {
    const r = runs[runs.length - 1];
    if (r && r.load === load(s)) r.reps.push(rep(s)); else runs.push({ load: load(s), reps: [rep(s)] });
  }
  return runs.map(r => `${r.load} × ${r.reps.join(', ')}`).join(' · ');
}
export const setText = (s, kind) => (s ? setsText([s], kind) : '');

// ── sheet ──
/**
 * Draws its children at the top level of the page. Sheets are opened from deep inside
 * rows and cards; drawn there, the tab bar and later rows could cover them.
 */
function Portal({ children }) {
  const host = useRef(null);
  if (!host.current) host.current = document.createElement('div');
  useLayoutEffect(() => {
    document.body.append(host.current);
    return () => { render(null, host.current); host.current.remove(); };
  }, []);
  useLayoutEffect(() => { render(children, host.current); });
  return null;
}

// While any sheet is open, the page behind it doesn't scroll. The page is pinned where it
// is and put back on close (overflow:hidden alone jumps to the top, and older iOS ignores it).
let openSheets = 0, pinnedY = 0;
const lockPage = on => {
  const was = openSheets > 0;
  openSheets = Math.max(0, openSheets + (on ? 1 : -1));
  if ((openSheets > 0) === was) return;
  const b = document.body.style;
  if (!was) {
    pinnedY = scrollY;
    Object.assign(b, { position: 'fixed', top: `-${pinnedY}px`, left: '0', right: '0' });
  } else {
    Object.assign(b, { position: '', top: '', left: '', right: '' });
    scrollTo(0, pinnedY);
  }
};

/** Bottom sheet. Closes on backdrop tap, Escape, or a swipe down on the handle/title. */
export function Sheet(props) {
  return html`<${Portal}><${SheetBody} ...${props} /></${Portal}>`;
}

function SheetBody({ onClose, title, children }) {
  const sheet = useRef(), shade = useRef(), gone = useRef(false), timer = useRef();
  // Slide out, then tell the parent. Buttons inside that call onClose directly still close at once.
  const dismiss = () => {
    if (gone.current) return;
    gone.current = true;
    if (calm()) return onClose();
    const el = sheet.current;
    const sh = shade.current;
    const y = getComputedStyle(el).transform; // where it is now, even mid slide-up
    const o = getComputedStyle(sh).opacity;
    el.style.animation = sh.style.animation = 'none';
    el.style.transform = y === 'none' ? '' : y;
    sh.style.opacity = o;
    el.offsetHeight; // start from there
    el.style.transition = 'transform .2s cubic-bezier(.4,0,1,1)';
    el.style.transform = 'translateY(100%)';
    el.style.pointerEvents = 'none';
    sh.style.transition = 'opacity .2s ease-out';
    sh.style.opacity = '0';
    timer.current = setTimeout(onClose, 200);
  };
  useEffect(() => {
    const k = e => e.key === 'Escape' && dismiss();
    addEventListener('keydown', k);
    lockPage(true);
    return () => { removeEventListener('keydown', k); clearTimeout(timer.current); lockPage(false); };
  }, []);

  function grab(e) {
    if (e.button > 0) return;
    const el = sheet.current, y0 = e.clientY, t0 = e.timeStamp, h = el.offsetHeight;
    let dy = 0, last = { y: y0, t: t0 }, v = 0;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    el.style.animation = shade.current.style.animation = 'none';
    el.style.transition = 'none';
    shade.current.style.transition = 'none';
    const move = ev => {
      dy = ev.clientY - y0;
      const y = dy > 0 ? dy : dy / 6; // resist upward pulls
      el.style.transform = `translateY(${y}px)`;
      shade.current.style.opacity = String(1 - Math.max(0, dy) / h);
      if (ev.timeStamp > last.t) { v = (ev.clientY - last.y) / (ev.timeStamp - last.t); last = { y: ev.clientY, t: ev.timeStamp }; }
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (dy > h / 3 || (dy > 24 && v > 0.5)) return dismiss();
      el.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)';
      el.style.transform = '';
      shade.current.style.transition = 'opacity .22s ease-out';
      shade.current.style.opacity = '';
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  return html`
    <div class="backdrop" ref=${shade} onClick=${dismiss}></div>
    <div class="sheet" ref=${sheet} role="dialog" aria-label=${title || 'Sheet'}>
      <div class="sheet-head" onPointerDown=${grab}>
        <div class="grab"></div>
        ${title && html`<h3>${title}</h3>`}
      </div>
      ${children}
    </div>`;
}

/** Keeps children mounted while they expand or collapse in place (height + fade). */
export function Reveal({ open, children }) {
  const el = useRef();
  const [mounted, setMounted] = useState(open);
  const [on, setOn] = useState(open);
  useLayoutEffect(() => {
    if (open) {
      setMounted(true);
      el.current?.offsetHeight; // apply the collapsed styles first, so the change below animates
      setOn(true);
      return;
    }
    setOn(false);
    const id = setTimeout(() => setMounted(false), 260);
    return () => clearTimeout(id);
  }, [open]);
  if (!mounted && !open) return null;
  return html`<div class=${'reveal' + (on ? ' on' : '')} ref=${el}><div>${children}</div></div>`;
}

/**
 * Swipe left to reveal one action button behind the content (like iOS rows).
 * The same action must also be reachable some other way: this is a shortcut.
 */
export function Swipe({ label, onAction, disabled, children }) {
  const wrap = useRef(), fg = useRef(), st = useRef({ x: 0, eat: false });
  const [open, setOpen] = useState(false);
  const W = 92;
  const slide = (x, animate) => {
    const el = fg.current;
    if (!el) return; // the row went away
    el.style.transition = animate ? '' : 'none';
    el.style.transform = x ? `translateX(${x}px)` : '';
    st.current.x = x;
  };
  const close = () => { slide(0, true); setOpen(false); };

  // Any touch outside the row closes it, as on iOS.
  useEffect(() => {
    if (!open) return;
    const out = e => { if (!wrap.current?.contains(e.target)) close(); };
    addEventListener('pointerdown', out, true);
    return () => removeEventListener('pointerdown', out, true);
  }, [open]);
  useEffect(() => { if (disabled && st.current.x) close(); }, [disabled]);

  function down(e) {
    if (e.button > 0) return;
    const s = st.current;
    s.eat = false;
    if (s.x && !e.target.closest('.swipe-act')) s.eat = true; // a tap on an open row just closes it
    if (disabled) return;
    const x0 = e.clientX, y0 = e.clientY, base = s.x;
    let mode = null;
    const move = ev => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!mode) {
        if (Math.hypot(dx, dy) < 10) return;
        mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'h' : 'v';
      }
      if (mode !== 'h') return;
      let x = Math.min(0, base + dx);
      if (x < -W) x = -W + (x + W) / 4;
      slide(x, false);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (mode === 'h') {
        s.eat = true;
        const keep = s.x < -W / 2;
        slide(keep ? -W : 0, true);
        setOpen(keep);
      } else if (s.eat) close();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  function act() {
    const el = wrap.current;
    const done = async () => {
      await onAction();
      // Let the list re-render with its new rows before showing this one again.
      setTimeout(() => { el.style.cssText = ''; slide(0, false); setOpen(false); }, 60);
    };
    if (calm()) return done();
    el.style.height = el.offsetHeight + 'px';
    el.offsetHeight; // commit the start height
    el.style.transition = 'height .2s ease-out, opacity .15s ease-out';
    el.style.height = '0px';
    el.style.opacity = '0';
    setTimeout(done, 200);
  }

  return html`<div class="swipe" ref=${wrap}
      onPointerDown=${down}
      onClickCapture=${e => { if (st.current.eat && !e.target.closest('.swipe-act')) { e.stopPropagation(); e.preventDefault(); st.current.eat = false; } }}>
    <button class="swipe-act" tabindex="-1" aria-hidden=${open ? null : 'true'} onClick=${act}>${label}</button>
    <div class="swipe-fg" ref=${fg}>${children}</div>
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
  const [leaving, setLeaving] = useState(false);
  showToast = x => { setLeaving(false); setT(x); };
  useEffect(() => {
    if (!t) return;
    const a = setTimeout(() => setLeaving(true), 6000);
    const b = setTimeout(() => setT(null), 6200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [t?.key]);
  if (!t) return null;
  return html`<div class=${'toast' + (leaving ? ' out' : '')} key=${t.key} role="status">${t.text}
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
