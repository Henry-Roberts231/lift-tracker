// A small trend chart: one line over time. Tap or drag on it to read any point;
// until then the readout shows the latest one. The list under each chart is the table view.

import { html, useState, useRef, fmtDate } from './ui.js';
import { parseDate } from './model.js';

const W = 340, H = 150, L = 34, R = 10, T = 12, B = 22;

function ticks(lo, hi) {
  const span = hi - lo || Math.abs(hi) || 1;
  const raw = span / 3, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
  const out = [];
  for (let v = a; v <= b + step / 1e6; v += step) out.push(+v.toFixed(6));
  return out;
}

/**
 * points: [{ date: 'YYYY-MM-DD', y: number, text: 'readout for this point' }], oldest first
 * unit:   short label for the y values ('lb', 'reps', 'sec')
 */
export function TrendChart({ points, unit }) {
  const [sel, setSel] = useState(null);
  const ref = useRef(null);
  if (points.length < 2) return null;
  const xs = points.map(p => parseDate(p.date).getTime());
  const x0 = xs[0], x1 = xs[xs.length - 1] === x0 ? x0 + 1 : xs[xs.length - 1];
  const ys = points.map(p => p.y);
  const tk = ticks(Math.min(...ys), Math.max(...ys));
  const y0 = tk[0], y1 = tk[tk.length - 1] === y0 ? y0 + 1 : tk[tk.length - 1];
  const px = t => L + ((t - x0) / (x1 - x0)) * (W - L - R);
  const py = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${px(xs[i]).toFixed(1)},${py(p.y).toFixed(1)}`).join('');
  const i = sel ?? points.length - 1;
  const cur = points[i];

  function pick(e) {
    const r = ref.current.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    xs.forEach((t, k) => { if (Math.abs(px(t) - sx) < Math.abs(px(xs[best]) - sx)) best = k; });
    setSel(best);
  }

  return html`<div class="trend">
    <div class="readout num"><b>${cur.text}</b><span>${fmtDate(cur.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span></div>
    <svg ref=${ref} viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${`Trend in ${unit}, ${points.length} sessions, from ${points[0].y} to ${cur.y}`}
      onPointerDown=${e => { e.currentTarget.setPointerCapture(e.pointerId); pick(e); }}
      onPointerMove=${e => e.buttons && pick(e)}>
      ${tk.map(v => html`<g key=${v}>
        <line class="grid" x1=${L} x2=${W - R} y1=${py(v)} y2=${py(v)} />
        <text class="axis" x=${L - 6} y=${py(v) + 4} text-anchor="end">${+v.toFixed(1)}</text>
      </g>`)}
      <text class="axis" x=${L} y=${H - 5}>${fmtDate(points[0].date, { month: 'short', day: 'numeric' })}</text>
      <text class="axis" x=${W - R} y=${H - 5} text-anchor="end">${fmtDate(points[points.length - 1].date, { month: 'short', day: 'numeric' })}</text>
      <line class="cross" x1=${px(xs[i])} x2=${px(xs[i])} y1=${T} y2=${H - B} />
      <path class="line" d=${path} />
      ${points.length <= 24 && points.map((p, k) => html`<circle key=${k} class="dot" cx=${px(xs[k])} cy=${py(p.y)} r="2.5" />`)}
      <circle class="sel" cx=${px(xs[i])} cy=${py(cur.y)} r="5" />
    </svg>
  </div>`;
}
