// Shapes of the records, and the rules that connect them.
//
// Exercise   { id, name, kind, sided, step, equipment, primary[], secondary[], source, libraryId }
//   kind:  'weight'      weight × reps
//          'bodyweight'  reps, optional added weight (weight = added lb, 0 = bodyweight)
//          'time'        seconds held
//          'reps'        reps only (jumps)
//   sided: true → each set is logged as L then R
//   step:  smallest weight jump in lb (default 5)
//
// Template   { id, name, days: [Day] }
// Day        { id, name, weekday (0=Sun…6=Sat, or null = unscheduled), slots: [Slot] }
// Slot       { id, options: [exerciseId], targets: [Target], minSets, rir }
//   options: one id, or several for an "or" slot (first = default)
//   targets: one entry per pre-filled set
//   minSets: fewest sets that still count as "done" (2 for "2–3 sets")
//   rir:     { min, max } effort target, or null (no target / failure is fine)
// Target     { min, max } reps · { amrap: true } · { sec }
//
// Workout    { id, weekStart, date, dayId, templateId, name, status, gym, items: [Item], startedAt, finishedAt }
//   One record per day-instance. Created only when something happens to that day
//   (moved, skipped, edited ahead of time, started). Until then the week view derives it
//   from the template. dayId = null for an extra, unplanned workout.
//   status: 'planned' | 'active' | 'done' | 'skipped'
// Item       { id, slotId, exerciseId, options, targets, minSets, rir, note }
//   A copy of the slot, so swaps, additions and removals never touch the template.
//
// Set        { id, workoutId, itemId, exerciseId, date, n, side, weight, reps, sec, rir, note, approx }
//   Only logged sets are stored. side: 'L' | 'R' | null. approx: true for "ish" imports.
//
// Bodyweight { id, date, lb }

import { db, uid, save, alive } from './db.js';

// ── dates (always local calendar dates as 'YYYY-MM-DD') ──
export function localDate(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseDate(s); d.setDate(d.getDate() + n); return localDate(d);
}
export function weekday(s) { return parseDate(s).getDay(); }
export function weekStartOf(s, startDay = 1) {
  return addDays(s, -((weekday(s) - startDay + 7) % 7));
}
export function dateForWeekday(weekStart, wd) {
  return addDays(weekStart, (wd - weekday(weekStart) + 7) % 7);
}

// ── template → workout ──
export function itemFromSlot(slot) {
  return {
    // Item id = slot id, so a day previewed before it's started matches the stored one.
    id: slot.id, slotId: slot.id, exerciseId: slot.options[0], options: [...slot.options],
    targets: slot.targets.map(t => ({ ...t })), minSets: slot.minSets ?? slot.targets.length,
    rir: slot.rir ? { ...slot.rir } : null, note: '',
  };
}

/** Pick the "or" option used last time for this slot, if any. */
export function withLastPick(item, lastPicks) {
  const pick = lastPicks[item.slotId];
  return pick && item.options.includes(pick) ? { ...item, exerciseId: pick } : item;
}

/**
 * The week as the user sees it: every template day placed on a date, merged with
 * any workout records that exist for that week (moved / skipped / started / done),
 * plus extra unplanned workouts.
 */
export function weekSchedule(template, workouts, weekStart) {
  const inWeek = workouts.filter(w => alive(w) && w.weekStart === weekStart);
  const byDay = new Map(inWeek.filter(w => w.dayId).map(w => [w.dayId, w]));
  const planned = (template?.days || []).map(day => {
    const w = byDay.get(day.id);
    return {
      dayId: day.id, name: w?.name || day.name,
      date: w ? w.date : (day.weekday == null ? null : dateForWeekday(weekStart, day.weekday)),
      status: w?.status || 'planned', workoutId: w?.id || null,
    };
  });
  const extra = inWeek.filter(w => !w.dayId).map(w => ({
    dayId: null, name: w.name, date: w.date, status: w.status, workoutId: w.id,
  }));
  return [...planned, ...extra].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
}

/** Get or create the workout record for a template day in a given week. */
// One save per day even if two taps race (e.g. a quick double tap on Start).
const making = new Map();
export function materialize(template, weekStart, dayId, lastPicks = {}) {
  const key = `${weekStart}|${dayId}`;
  if (!making.has(key)) making.set(key, makeWorkout(template, weekStart, dayId, lastPicks).finally(() => making.delete(key)));
  return making.get(key);
}
async function makeWorkout(template, weekStart, dayId, lastPicks) {
  const existing = (await db.workouts.where('[weekStart+dayId]').equals([weekStart, dayId]).toArray()).find(alive);
  if (existing) return existing;
  const day = template.days.find(d => d.id === dayId);
  return save('workouts', {
    weekStart, dayId, templateId: template.id, name: day.name,
    date: day.weekday == null ? null : dateForWeekday(weekStart, day.weekday),
    status: 'planned', gym: '', startedAt: null, finishedAt: null,
    items: day.slots.map(s => withLastPick(itemFromSlot(s), lastPicks)),
  });
}

export async function moveDay(template, weekStart, dayId, date) {
  const w = await materialize(template, weekStart, dayId);
  // Already-logged sets follow their workout to the new date.
  const t = Date.now();
  await db.sets.where('workoutId').equals(w.id).modify({ date, updatedAt: t });
  return save('workouts', { ...w, date });
}

/** Move an extra (non-template) workout to another date. */
export async function moveWorkout(w, date) {
  await db.sets.where('workoutId').equals(w.id).modify({ date, updatedAt: Date.now() });
  return save('workouts', { ...w, date });
}

export async function setSkipped(template, weekStart, dayId, skipped) {
  const w = await materialize(template, weekStart, dayId);
  return save('workouts', { ...w, status: skipped ? 'skipped' : 'planned' });
}

/** The workout for a template day as it would look right now, without saving anything. */
export function previewWorkout(template, weekStart, dayId, lastPicks = {}) {
  const day = template.days.find(d => d.id === dayId);
  return {
    id: null, weekStart, dayId, templateId: template.id, name: day.name,
    date: day.weekday == null ? null : dateForWeekday(weekStart, day.weekday),
    status: 'planned', gym: '', items: day.slots.map(s => withLastPick(itemFromSlot(s), lastPicks)),
  };
}

/** slotId → exercise picked most recently for that slot ("or" slots remember). */
export function lastPicksFrom(workouts) {
  const picks = {};
  const done = workouts.filter(w => alive(w) && w.status !== 'planned' && w.status !== 'skipped')
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  for (const w of done) for (const it of w.items || []) if (it.slotId) picks[it.slotId] = it.exerciseId;
  return picks;
}

/** Every set row a workout item should show, in order: [{ n, side, target }] */
export function rowsFor(item, exercise, logged) {
  const maxLogged = Math.max(0, ...logged.filter(s => s.itemId === item.id).map(s => s.n));
  const count = Math.max(item.targets.length, maxLogged);
  // imported sets of one-arm lifts have no side: show them as single rows
  const sided = exercise?.sided && !logged.some(s => s.itemId === item.id && !s.side);
  const sides = sided ? ['L', 'R'] : [null];
  const rows = [];
  for (let n = 1; n <= count; n++) {
    const target = item.targets[n - 1] || item.targets[item.targets.length - 1] || {};
    for (const side of sides) rows.push({ n, side, target });
  }
  return rows;
}

/**
 * What to pre-fill in a set that hasn't been logged.
 * Weight: the weight just used earlier in this workout, else last time's same set, else last time's last set.
 * Reps:   last time's same set, else the bottom of the target range.
 */
/** cue (optional, from progress.js): shifts last time's weight, and on a jump starts reps at the bottom. */
export function prefill(row, item, logged, last, cue) {
  const same = s => (s.side || null) === (row.side || null);
  const earlier = logged.filter(s => s.itemId === item.id && same(s) && s.n < row.n).sort((a, b) => b.n - a.n)[0];
  const lastSame = last.filter(same);
  const lastN = lastSame.find(s => s.n === row.n);
  const lastEnd = lastSame[lastSame.length - 1];
  const t = row.target || {};
  const fromLast = w => (cue && (w != null || cue.type === 'up') ? cue.adjust(w) || null : w);
  return {
    weight: earlier?.weight ?? fromLast(lastN?.weight ?? lastEnd?.weight ?? null),
    reps: (cue?.resetReps && t.min != null ? t.min : lastN?.reps) ?? (t.min ?? null),
    sec: lastN?.sec ?? t.sec ?? null,
    rir: null,
  };
}

export function targetText(item) {
  const t = item.targets;
  if (!t.length) return '';
  // Written the same way everywhere: "3 sets · 8–12 reps", "2–3 sets · 30 sec", "3 sets · 8, 6, 4–6 reps".
  const one = x => x.amrap ? 'max' : x.sec != null ? `${x.sec}` : x.min === x.max ? `${x.min}` : `${x.min}–${x.max}`;
  const unit = t.every(x => x.sec != null) ? 'sec' : 'reps';
  const same = t.every(x => one(x) === one(t[0]));
  const sets = item.minSets && item.minSets < t.length ? `${item.minSets}–${t.length}` : `${t.length}`;
  return `${sets} ${sets === '1' ? 'set' : 'sets'} · ${same ? one(t[0]) : t.map(one).join(', ')} ${unit}`;
}

// ── history ──
/** All logged sets for an exercise, oldest first. */
export async function setsFor(exerciseId) {
  const rows = await db.sets.where('exerciseId').equals(exerciseId).toArray();
  return rows.filter(alive).sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n || (a.side || '').localeCompare(b.side || ''));
}

/** Sets from the most recent workout (before `beforeDate`) that included this exercise. */
export async function lastTime(exerciseId, beforeDate = '9999-12-31') {
  const rows = (await setsFor(exerciseId)).filter(s => s.date < beforeDate);
  if (!rows.length) return [];
  const lastW = rows[rows.length - 1].workoutId;
  return rows.filter(s => s.workoutId === lastW);
}
