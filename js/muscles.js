// Muscles, weekly set targets, and the weekly volume count.
//
// Counting: each working set counts 1 for each primary muscle and ½ for each secondary
// ("fractional sets"). L and R of the same set number count once. Jumps and timed holds
// don't count toward muscle volume.

import { rowsFor } from './model.js';

// [id, label, [min, max] weekly sets, or null = shown but never flagged]
export const MUSCLES = [
  ['chest', 'Chest', [10, 20]],
  ['lats', 'Lats', [10, 20]],
  ['upperBack', 'Upper back', [10, 20]],
  ['frontDelts', 'Front delts', [4, 12]],
  ['sideDelts', 'Side delts', [10, 20]],
  ['rearDelts', 'Rear delts', [8, 16]],
  ['biceps', 'Biceps', [8, 16]],
  ['triceps', 'Triceps', [8, 16]],
  ['quads', 'Quads', [10, 20]],
  ['hamstrings', 'Hamstrings', [8, 16]],
  ['glutes', 'Glutes', [6, 16]],
  ['calves', 'Calves', [8, 16]],
  ['abs', 'Abs', [6, 12]],
  ['forearms', 'Forearms', null],
  ['lowerBack', 'Lower back', null],
  ['adductors', 'Adductors', null],
  ['abductors', 'Abductors', null],
  ['neck', 'Neck', null],
];
export const MUSCLE_LABEL = Object.fromEntries(MUSCLES.map(([id, l]) => [id, l]));
/** "Quads · also Glutes, Adductors": written the same way in every list. */
export const muscleText = e => [(e.primary || []).map(m => MUSCLE_LABEL[m]).join(', '),
  (e.secondary || []).length && `also ${e.secondary.map(m => MUSCLE_LABEL[m]).join(', ')}`].filter(Boolean).join(' · ');
const COUNTS = new Set(['weight', 'bodyweight']);

/** How many set numbers a workout item contributes. Done → only what was logged. */
function setCount(w, item, ex, logged) {
  const mine = logged.filter(s => s.workoutId === w.id && s.itemId === item.id);
  const loggedN = new Set(mine.map(s => s.n)).size;
  if (w.status === 'done') return loggedN;
  if (w.status === 'skipped') return 0;
  // planned or in progress: what's logged plus what's still to come
  const rows = new Set(rowsFor(item, ex, mine).map(r => r.n)).size;
  return Math.max(loggedN, rows);
}

/**
 * Weekly volume per muscle.
 * workouts: this week's workouts (stored ones, plus previews for days not yet touched)
 * Returns { [muscle]: { done, planned } } where planned includes done.
 */
export function weeklyVolume(workouts, exMap, logged) {
  const v = {};
  const add = (m, k, x) => { (v[m] ||= { done: 0, planned: 0 })[k] += x; };
  for (const w of workouts) {
    for (const item of w.items || []) {
      const ex = exMap[item.exerciseId];
      if (!ex || !COUNTS.has(ex.kind)) continue;
      const planned = setCount(w, item, ex, logged);
      const done = new Set(logged.filter(s => s.workoutId === w.id && s.itemId === item.id).map(s => s.n)).size;
      for (const m of ex.primary || []) { add(m, 'planned', planned); add(m, 'done', done); }
      for (const m of ex.secondary || []) { add(m, 'planned', planned / 2); add(m, 'done', done / 2); }
    }
  }
  return v;
}

/** 'under' | 'over' | null for a muscle's planned total. */
export function flag(muscleId, total) {
  const range = MUSCLES.find(m => m[0] === muscleId)?.[2];
  if (!range) return null;
  if (total < range[0]) return 'under';
  if (total > range[1]) return 'over';
  return null;
}
