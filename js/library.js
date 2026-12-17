// Exercise library: free-exercise-db (public domain, github.com/yuhonas/free-exercise-db),
// converted to data/library.json with shoulders split into front / side / rear delts.
// Library entries become the user's own exercise records the first time they're used.

import { useState, useEffect } from './ui.js';
import { db, save, alive } from './db.js';
import { FALL_BLOCK_MUSCLES } from './seed/fall-block.js';

let cache = null;
export function loadLibrary() {
  cache ||= fetch(new URL('../data/library.json', import.meta.url)).then(r => r.json()).catch(() => { cache = null; return []; });
  return cache;
}

export function useLibrary() {
  const [lib, setLib] = useState([]);
  useEffect(() => { let on = true; loadLibrary().then(l => on && setLib(l)); return () => { on = false; }; }, []);
  return lib;
}

export const EQUIPMENT = [
  ['barbell', 'Barbell'], ['dumbbell', 'Dumbbell'], ['cable', 'Cable'], ['machine', 'Machine'],
  ['body only', 'Bodyweight'], ['kettlebells', 'Kettlebell'], ['bands', 'Bands'], ['e-z curl bar', 'EZ bar'], ['other', 'Other'],
];

/** The user's exercise for a library entry: reuse it if already added, otherwise create it. */
export async function fromLibrary(entry) {
  const mine = (await db.exercises.toArray()).filter(alive);
  const have = mine.find(e => e.libraryId === entry.id) || mine.find(e => normName(e.name) === normName(entry.name));
  if (have) return have;
  return save('exercises', {
    name: entry.name, kind: entry.kind, sided: entry.sided, step: 5, equipment: entry.equipment,
    primary: entry.primary, secondary: entry.secondary, source: 'library', libraryId: entry.id,
  });
}

// ---- Search -------------------------------------------------------------
// Forgiving on purpose: case, dashes, brackets and spacing don't matter
// ("ez bar curl" finds "EZ-Bar Curl", "pullup" finds "Pull-Up"), half-typed
// words count, and longer words may be a letter off (two for long words: "bnech" → Bench).

/** A name reduced to lowercase letters and digits separated by single spaces. */
export const normName = s => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

const ALIASES = { db: 'dumbbell', dbs: 'dumbbell', bb: 'barbell', kb: 'kettlebell', ohp: 'overhead press', rdl: 'romanian deadlift' };

/** Typo count between two words; two swapped neighbouring letters count as half a typo. */
function typos(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 0.5);
  }
  return d[a.length][b.length];
}

/** How far one typed word is from the closest word in the name, or null if none is close. */
function wordCost(t, words) {
  const allowed = t.length <= 3 ? 0 : t.length <= 7 ? 1 : 2;
  let best = null;
  for (const w of words) {
    let c = w.startsWith(t) ? 0 : t.length >= 3 && w.includes(t) ? 0.5 : null;
    if (c == null && allowed) {
      // A whole word may be a letter or two off, but not missing its end ("pullup" isn't "pull").
      const whole = Math.abs(w.length - t.length) <= 1 ? typos(t, w) : Infinity;
      const p = w.length > t.length ? typos(t, w.slice(0, t.length)) : Infinity; // half-typed word
      const part = p <= 1 ? p : Infinity;
      const d = Math.min(whole, part);
      if (d <= allowed) c = 1 + d;
    }
    if (c != null && (best == null || c < best)) best = c;
  }
  return best;
}

function score(n, q) {
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if ((' ' + n).includes(' ' + q)) return 2;
  if (n.replace(/ /g, '').includes(q.replace(/ /g, ''))) return 3;
  const words = n.split(' ');
  let total = 4;
  for (const t of q.split(' ')) {
    const c = wordCost(t, words);
    if (c == null) return null;
    total += c;
  }
  return total;
}

/** How well a name matches a search: 0 is exact, higher is looser, null is no match. */
export function searchScore(name, query) {
  const q = normName(query);
  if (!q) return 0;
  const n = normName(name);
  const s = score(n, q);
  const expanded = q.split(' ').map(t => ALIASES[t] || t).join(' ');
  const a = expanded !== q ? score(n, expanded) : null;
  return s == null ? a : a == null ? s : Math.min(s, a);
}

/** Exercises that fit the search and filters, closest match first (A–Z when not searching). */
export function findExercises(list, q, muscle, equipment) {
  const hits = [];
  for (const e of list) {
    if (muscle && !(e.primary || []).includes(muscle) && !(e.secondary || []).includes(muscle)) continue;
    if (equipment && e.equipment !== equipment) continue;
    const s = searchScore(e.name, q);
    if (s != null) hits.push([s, e]);
  }
  return hits.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map(h => h[1]);
}

/** One-time fix for exercises saved before muscles existed (Fall Block installs). */
export async function fillMissingMuscles() {
  const rows = (await db.exercises.toArray()).filter(e => alive(e) && !(e.primary || []).length && FALL_BLOCK_MUSCLES[e.name]);
  for (const e of rows) await save('exercises', { ...e, ...FALL_BLOCK_MUSCLES[e.name] });
}
