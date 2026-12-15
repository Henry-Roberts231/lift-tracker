// Reads free-form workout notes (the kind people keep in the Notes app) into
// sessions → lines → sets. Pure functions with no database, so they are easy to test.
//
// It never guesses silently: anything it had to interpret gets an `issues` entry,
// and the review screen asks about every line that has one.
//
// Understood:
//   Session headings   "Upper 10/13 - Gym", "Pull - 12//11 - Gym", "Lower - Gym - 12/12"
//   Exercise lines     "Name - data", "Name (data)", "Name x3"
//   Sets               "185x8", "(185x8) (195x6)", "70" (weight, no reps), "45 + 25" (= 70)
//   Plates             "45x4" on plate-loaded machines = 4 plates = 180 lb, "(45x2 x 8)" = 90 lb × 8
//   Rough reps         "6-7", "8ish" → the lower number, marked approx; "idk", "to failure" → reps blank + note
//   Set counts         "3 sets", "x2", "two sets"
//   Notes              "(left side)", "USE A BELT", "w straps"

const PLATES = new Set([45, 35, 25, 10, 5, 2.5]);
const PLATEISH = /hack|iso|t-?bar|tbar|machine shoulder press|leg press|plate|calf raise/i;
// note words that sit next to numbers without changing what they mean
const HARMLESS = new Set(['top', 'set', 'slow', 'straps', 'straight', 'bar', 'deeper', 'stretch', 'belt', 'paused', 'pause', 'controlled', 'strict']);
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5 };

/** A first guess at how an exercise is logged, from its name alone. */
export function guessKind(name) {
  if (/jump|bound|hop/i.test(name)) return 'reps';
  if (/pull[\s-]?ups?|chin[\s-]?ups?|\bdips?\b|push[\s-]?ups?|hanging|^abs$/i.test(name) && !/machine|cable|assisted/i.test(name)) return 'bodyweight';
  return 'weight';
}

const pad = n => String(n).padStart(2, '0');

/** A session heading, or null. */
function heading(line, today) {
  if (line.length > 120) return null;
  const segs = line.split(/\s+-\s+/).map(s => s.trim()).filter(Boolean);
  let md = null;
  const rest = [];
  segs.forEach((s, i) => {
    const m = s.match(/^(.*?)\s*(?<![\d.])(\d{1,2})\s?\/{1,2}\s?(\d{1,2})$/);
    if (!md && m && (i === 0 || m[1] === '') && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) {
      md = [+m[2], +m[3]];
      if (m[1]) rest.push(m[1]);
    } else rest.push(s);
  });
  if (!md) return null;
  const y = +today.slice(0, 4);
  let date = `${y}-${pad(md[0])}-${pad(md[1])}`;
  if (date > today) date = `${y - 1}-${pad(md[0])}-${pad(md[1])}`; // notes don't have years
  let name = rest[0] || 'Workout';
  let note = '';
  name = name.replace(/\s*\((.*)\)\s*/, (_, n) => { note = n.trim(); return ' '; }).trim();
  return { date, name, gym: rest.length > 1 ? rest[rest.length - 1] : '', note };
}

/** "Name - data" → { name, data }. */
function splitLine(s) {
  const of = s.match(/^(\d+)\s*sets?\s+of\s+(.+)$/i);
  if (of) return { name: of[2].replace(/\s+from\s+.*$/i, '').trim(), data: `${of[1]} sets`, issues: ['Read "sets of" as the exercise name'] };
  if (/^\(/.test(s)) return { name: '', data: s };
  for (let i = 1; i < s.length; i++) {
    if (s[i] === '-' && (/[\s)]/.test(s[i - 1]) || /\s/.test(s[i + 1] || ''))) return { name: s.slice(0, i).trim(), data: s.slice(i + 1).trim() };
  }
  const k = s.search(/\(|\s\d|\s+x\d/);
  return k > 0 ? { name: s.slice(0, k).trim(), data: s.slice(k).trim() } : { name: s.trim(), data: '' };
}

const cleanName = n => n.replace(/[.\s]+$/, '').replace(/\s+/g, ' ').trim();

/**
 * The whole notes text → { sessions, ignored }.
 * session: { key, date, name, gym, note, lines: [{ id, raw, name, data, issues }] }
 */
export function parseNotes(text, today) {
  const sessions = [];
  const ignored = [];
  let cur = null;
  let lineNo = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    lineNo++;
    if (!line) continue;
    const h = heading(line, today);
    if (h) {
      cur = { key: `${h.date}|${h.name.toLowerCase()}`, ...h, lines: [] };
      sessions.push(cur);
      continue;
    }
    if (!cur) { ignored.push(line); continue; }
    // two exercises on one line: "Cable row - (…) / single arm cable row - (…)"
    const parts = [];
    let rest = line;
    for (;;) {
      const m = rest.match(/\s\/\s(?=[a-z][a-z\s-]*\s-\s)/i);
      if (!m || !/\s-\s|\)-/.test(rest.slice(0, m.index))) { parts.push(rest); break; }
      parts.push(rest.slice(0, m.index));
      rest = rest.slice(m.index + m[0].length);
    }
    parts.forEach((p, k) => {
      const sp = splitLine(p.trim());
      const issues = [...(sp.issues || [])];
      if (parts.length > 1) issues.push('Two exercises on one line');
      let name = cleanName(sp.name);
      const prev = cur.lines[cur.lines.length - 1];
      if (!name && prev) {
        name = prev.name;
        issues.push('No name: read as more sets of the line above');
      }
      if (name.includes('^^') && prev) {
        name = cleanName(name.replace(/\^\^/g, ' ' + prev.name.toLowerCase() + ' '));
        issues.push('"^^" read as the exercise above');
      }
      cur.lines.push({ id: `${lineNo}.${k}`, raw: parts.length > 1 ? p.trim() : line, name, data: sp.data, issues });
    });
  }
  // gym names in exercise names ("Gym-name preacher curl") aren't part of the exercise
  const gyms = [...new Set(sessions.map(s => s.gym.toLowerCase()).filter(g => g && !g.includes(' ')))];
  for (const s of sessions) for (const l of s.lines) {
    const n = gyms.reduce((t, g) => t.replace(new RegExp(`(^|\\s|\\()${g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\)|\\s|$)`, 'i'), ' '), l.name);
    if (n.trim() && n !== l.name) l.name = cleanName(n.replace(/\(\s*\)/g, ''));
  }
  // drop a repeated date+name inside the same paste (keeps the first)
  const seen = new Set();
  return { sessions: sessions.filter(s => !seen.has(s.key) && seen.add(s.key)), ignored };
}

// ── sets ──
const LOAD = /^\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?)?(?:\s*\+\s*\d+(?:\.\d+)?(?:x\d+)?)*$/; // 70 · 45 + 25 · 45x4 + 25x2
const REPS = /^(\d+)(?:\s*-\s*(\d+))?(~?)$|^f$|^\?$/;

function loadOf(s) {
  let plates = false;
  const v = s.split('+').reduce((t, term) => {
    const [a, b] = term.trim().split('x');
    if (b) plates = true;
    return t + (+a) * (b ? +b : 1);
  }, 0);
  return { v: +v.toFixed(2), plates };
}

function repsOf(s) {
  if (s === 'f') return { reps: null, note: 'to failure' };
  if (s === '?') return { reps: null, note: 'reps not noted' };
  const m = s.match(/^(\d+)(?:\s*-\s*(\d+))?(~?)$/);
  return { reps: +m[1], approx: !!(m[2] || m[3]) };
}

const set = (weight, r = {}, extra = {}) => ({ weight, reps: r.reps ?? null, sec: null, approx: !!r.approx, note: r.note || '', ...extra });

/** One group of set text ("185x8", "45x2 x 10-12", "200 f x2") → { sets, issues } or null. */
function parseGroup(g, kind, plateish) {
  g = g.replace(/\s+/g, ' ').trim();
  const issues = [];
  const one = s => ({ sets: [s], issues });
  if (kind === 'time') {
    const m = g.match(/^(\d+)/);
    return m ? one({ ...set(null), sec: +m[1] }) : null;
  }
  if (LOAD.test(g)) {
    const tight = g.match(/^(\d+(?:\.\d+)?)x(\d+)$/);
    if (!g.includes('x')) {
      if (kind !== 'weight' && !g.includes('+')) return one(set(null, repsOf(g)));
      return one(set(loadOf(g).v));
    }
    if (tight && kind === 'reps') {
      issues.push(`Read ${g} as ${tight[1]} sets of ${tight[2]}`);
      return { sets: Array.from({ length: Math.min(+tight[1], 10) }, () => set(null, { reps: +tight[2] })), issues };
    }
    if (tight && !(plateish && PLATES.has(+tight[1]) && +tight[2] <= 8)) return one(set(+tight[1], { reps: +tight[2] }));
    const { v } = loadOf(g);
    issues.push(`Read ${g} as plates: ${v} lb`);
    return one(set(v));
  }
  if (REPS.test(g)) {
    const r = repsOf(g);
    const range = g.match(/^(\d+)\s*-\s*(\d+)/);
    if (range && +range[1] > +range[2]) return null; // "60-8ish" is a typo, not a rep range
    if (kind === 'weight' && r.reps != null) issues.push('Reps with no weight');
    return one(set(null, r));
  }
  const fl = g.match(/^(.+?)\s*f$/);
  if (fl && LOAD.test(fl[1])) return one(set(loadOf(fl[1]).v, { note: 'to failure' }));
  const parts = g.split(/\s*x\s*/);
  if (parts.length >= 2) {
    const last = parts.pop();
    const head = parts.join('x').trim();
    if (!REPS.test(last)) return null;
    const hf = head.match(/^(.+?)\s*f$/);
    if (hf && LOAD.test(hf[1]) && /^\d$/.test(last)) {
      return { sets: Array.from({ length: +last }, () => set(loadOf(hf[1]).v, { note: 'to failure' })), issues };
    }
    if (REPS.test(head) && /[-~f?]/.test(head) && /^\d$/.test(last)) {
      return { sets: Array.from({ length: +last }, () => set(null, repsOf(head))), issues };
    }
    if (LOAD.test(head)) {
      const { v, plates } = loadOf(head);
      if (plates) issues.push(`Read ${head} as plates: ${v} lb`);
      return one(set(kind === 'bodyweight' && !v ? null : v, repsOf(last)));
    }
  }
  return null;
}

/**
 * The text after an exercise name → { sets, notes, issues }.
 * kind: how the exercise is logged ('weight' | 'bodyweight' | 'reps' | 'time').
 */
export function parseSets(data, kind = 'weight', name = '') {
  const plateish = PLATEISH.test(name);
  const issues = [];
  const notes = [];
  let count = null;
  // brackets that are just words become notes, kept as written: "(left side)", "(bad form)"
  for (const m of data.matchAll(/\(([^()]*)\)/g)) {
    const words = m[1].replace(/(?:to|till|til|until)\s*failure|tofailure|ish|idk|lbs?|sets?/gi, ' ').match(/[a-z]{2,}/gi) || [];
    if (!/\d/.test(m[1]) || words.length >= 2) if (m[1].trim()) notes.push(m[1].trim());
  }
  let d = ` ${data.toLowerCase().replace(/×/g, 'x')} `;
  // on plate-loaded machines "45 x4" means plates, not 4 sets
  if (plateish) d = d.replace(/\b(45|35|25|10)\s+x(\d)\b/g, '$1x$2');
  d = d.replace(/\b(\d+|one|two|three|four|five)\s*(?:working\s+)?sets?\b/g, (_, n) => { count = NUMBER_WORDS[n] || +n; return ' '; });
  d = d.replace(/(\d)\s*[iu]sh\b/g, '$1~').replace(/\bish\b/g, '~')
    .replace(/(?:\b(?:to|till|til|until)\s*failure\b|tofailure|\bburnout\b)/g, m => { notes.push(m.includes('burn') ? 'burnout' : 'to failure'); return ' f '; })
    .replace(/\bidk\b/g, ' ? ').replace(/(\d)\s*lbs?\b/g, '$1').replace(/(\d)s\b/g, '$1');
  // set count after the numbers: "(45 x 4-5) x2", "160 x2", "x3"
  d = d.replace(/\)\s*x\s*(\d)\s*$/, (_, n) => { count = +n; return ') '; })
    .replace(/\s+x(\d)\s*$/, (_, n) => { count = +n; return ' '; });
  // a bracket of words is a note: "(left side)", "(warmup and )", "(3/4 reps at end of set)"
  d = d.replace(/\(([^()]*)\)/g, (m, inner) => {
    const words = inner.match(/[a-z]{2,}/g) || [];
    if (!/\d/.test(inner) || words.length >= 2) return ' | ';
    return m;
  });
  // "(45 + 25) x 12" → "45 + 25 x 12"
  d = d.replace(/\(([\d.\sx+]*\+[\d.\sx+]*)\)\s*(?=x)/g, ' $1 ').replace(/(^|\s)-(\s|$)/g, ' ');

  const groups = d.split(/[()|/]/).map(s => s.trim()).filter(Boolean)
    .flatMap(g => (/^\d+(?:\.\d+)?x\d+(?:\s+\d+(?:\.\d+)?x\d+)+$/.test(g) ? g.split(/\s+/) : [g]));
  let sets = [];
  for (const g0 of groups) {
    const words = g0.match(/[a-z]{2,}/g) || [];
    const g = g0.replace(/[a-z]{2,}/g, ' ').replace(/\b[a-eg-wyz]\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/[\df?]/.test(g)) { if (g0.trim()) notes.push(g0.trim()); continue; }
    if (words.length) notes.push(words.join(' '));
    const odd = words.filter(w => !HARMLESS.has(w));
    if (odd.length) issues.push(`Extra words: "${odd.join(' ')}"`);
    const r = parseGroup(g, kind, plateish);
    if (!r) {
      const n = g.match(/\d+(?:\.\d+)?/);
      issues.push(`Couldn't read "${g0.trim()}"`);
      if (n) sets.push(set(kind === 'weight' ? +n[0] : null, kind === 'weight' ? {} : { reps: +n[0] }));
      continue;
    }
    issues.push(...r.issues);
    // "70" then "(6-8)" → one set of 70 × 6
    const prev = sets[sets.length - 1];
    if (r.sets.length === 1 && prev && prev.reps == null && prev.weight != null && r.sets[0].weight == null && r.sets[0].reps != null && kind === 'weight') {
      Object.assign(prev, { reps: r.sets[0].reps, approx: r.sets[0].approx });
      issues.splice(issues.indexOf('Reps with no weight'), 1);
      continue;
    }
    sets.push(...r.sets);
  }
  if (count) {
    if (!sets.length) sets = Array.from({ length: count }, () => set(null));
    else if (sets.length === 1) sets = Array.from({ length: count }, () => ({ ...sets[0] }));
    else if (sets.length !== count) issues.push(`Says ${count} sets, found ${sets.length}`);
  }
  if (count && count > 10) issues.push(`${count} sets?`);
  for (const s of sets) {
    if (kind === 'weight' && s.reps != null && s.reps <= 2) { issues.push(`Only ${s.reps} rep${s.reps > 1 ? 's' : ''}?`); break; }
  }
  if (!sets.length) issues.push('No numbers to import');
  return { sets, note: [...new Set(notes)].join('; '), issues: [...new Set(issues)] };
}

// ── matching names ──
const SYN = [
  [/\bdumbbells?\b/g, 'db'], [/\bbarbell\b/g, 'bb'],
  [/\brdls?\b/g, 'romanian deadlift'],
  [/\bt[\s-]?bar\b|\btbar\b/g, 'tbar'],
  [/\b(?:press|push)[\s-]?downs?\b/g, 'pressdown'],
  [/\bpull[\s-]?ups?\b/g, 'pullup'], [/\bchin[\s-]?ups?\b/g, 'chinup'],
  [/\bpull[\s-]?downs?\b/g, 'pulldown'],
  [/\bside delts?(?: raises?)?\b|\blat(?:eral)? raises?\b|\bdelt raises?\b/g, 'lateral raise'],
  [/\bsingle[\s-]?arm\b|\bone[\s-]?arm\b|\bsingle\b/g, 'single'],
  [/\bpec fly machine\b|\bpec flys?\b|\bpec deck\b/g, 'pecdeck'],
  [/\bhamstring curls?\b/g, 'leg curl'],
  [/\bshould\b/g, 'shoulder'],
  [/\bpreachers\b/g, 'preacher curl'],
  [/\b(?:db )?incline (?:db )?(?:bench|press)\b|\bdb incline(?: bench| press)?\b/g, 'incline db press'],
  [/\bflat (?:bar |bb )?bench(?: press)?\b|\bbb bench(?: press)?\b/g, 'bb bench'],
  [/^(?:deep |bb |back )?squats?$/, 'back squat'],
];
const STOP = new Set(['tricep', 'triceps', 'bicep', 'biceps', 'the', 'on', 'of', 'a', 'with', 'i', 'think', 'both', 'arms', 'arm', 'finished']);

/** The words that matter in an exercise name, normalized: "Rdls" and "RDL" give the same key. */
export function nameTokens(name) {
  let s = name.toLowerCase().replace(/[()[\].,]/g, ' ');
  for (const [re, to] of SYN) s = s.replace(re, to);
  return [...new Set(s.split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)).map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)))].sort();
}
export const nameKey = name => nameTokens(name).join(' ');

/** 0–1: how alike two names are. */
export function nameScore(a, b) {
  const A = new Set(nameTokens(a)), B = new Set(nameTokens(b));
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const t of A) if (B.has(t)) both++;
  return both / (A.size + B.size - both);
}

const GENERIC = new Set(['curl', 'press', 'raise', 'row', 'extension', 'fly']);
/** Same exercise for sure: same words, or one only adds a generic word ("Single arm preacher" / "Single-arm preacher curl"). */
export function clearMatch(a, b) {
  const A = nameTokens(a), B = nameTokens(b);
  if (!A.length || !B.length) return false;
  const [s, l] = A.length <= B.length ? [A, B] : [B, A];
  return s.every(t => l.includes(t)) && l.filter(t => !s.includes(t)).every(t => GENERIC.has(t));
}
