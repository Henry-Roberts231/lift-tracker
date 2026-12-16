// Progression cues: double progression.
//
//   Every set reached the top of its rep range last time  → add one weight step (5 lb),
//                                                           reps start again at the bottom.
//   Otherwise                                             → same weight, add reps.
//   Just went up and every set fell below the range       → go back one step.
//   Same weight 3 sessions running, no rep gains in 2     → drop about 10% and build back up.
//
// Only weight and bodyweight exercises with a rep range get a cue. Each set is judged against
// its own target, so set-by-set plans (bench 8 / 6 / 4–6) work too.

import { setsFor } from './model.js';

/** Earlier sessions of an exercise, newest first: [[sets], ...]. */
export async function sessionsBefore(exerciseId, beforeDate, excludeWorkoutId) {
  const rows = (await setsFor(exerciseId)).filter(s => s.date < beforeDate && s.workoutId !== excludeWorkoutId);
  const by = new Map();
  for (const s of rows) (by.get(s.workoutId) || by.set(s.workoutId, []).get(s.workoutId)).push(s);
  return [...by.values()].sort((a, b) => b[0].date.localeCompare(a[0].date));
}

const rangeFor = (item, n) => {
  const t = item.targets[n - 1] || item.targets[item.targets.length - 1];
  return t && !t.amrap && t.min != null && t.max != null ? t : null;
};
const key = s => `${s.n}${s.side || ''}`;
const w0 = s => s.weight || 0;
const lb = w => `${+w.toFixed(2)} lb`;

/** Cue for one workout item, or null. sessions: from sessionsBefore. */
export function cueFor(item, ex, sessions) {
  if (!ex || !['weight', 'bodyweight'].includes(ex.kind) || !sessions.length) return null;
  const step = ex.step || 5;
  const judged = ss => ss.filter(s => s.reps != null && rangeFor(item, s.n));
  const last = judged(sessions[0]);
  if (!last.length) return null;
  const weights = [...new Set(last.map(w0))];
  const one = weights.length === 1 ? weights[0] : null;
  const maxes = [...new Set(last.map(s => rangeFor(item, s.n).max))];
  const sets = new Set(last.map(s => s.n)).size;

  // 1. top of the range on every set → heavier
  if (last.every(s => s.reps >= rangeFor(item, s.n).max)) {
    return {
      type: 'up', resetReps: true, adjust: w => (w || 0) + step,
      title: one == null ? `Add ${lb(step)} to each set` : ex.kind === 'bodyweight' ? `Go to +${lb(one + step)}` : `Go to ${lb(one + step)}`,
      why: maxes.length === 1 ? `${sets === 1 ? 'Your set' : `All ${sets} sets`} reached ${maxes[0]} last time.` : 'Every set hit the top of its range last time.',
    };
  }

  // 2. just went up, and every set fell short of the range → back one step
  const prev = sessions[1] && judged(sessions[1]);
  const prevTop = prev?.length ? Math.max(...prev.map(w0)) : null;
  if (one != null && one > step - 0.001 && prevTop != null && one > prevTop && last.every(s => s.reps < rangeFor(item, s.n).min)) {
    const mins = [...new Set(last.map(s => rangeFor(item, s.n).min))];
    return {
      type: 'drop', adjust: w => Math.max(0, (w || 0) - step),
      title: `Back to ${lb(one - step)}`,
      why: `Every set fell short of ${mins.length === 1 ? mins[0] : 'its range'} at ${lb(one)}. Earn the jump with reps first.`,
    };
  }

  // 3. stalled: same weights three sessions running, no rep gains across the last two
  const third = sessions[2] && judged(sessions[2]);
  if (one && third?.length) {
    const sameW = ss => [...new Set(ss.map(w0))].join() === String(one);
    if (sameW(prev) && sameW(third)) {
      const old = new Map(third.map(s => [key(s), s.reps]));
      const common = last.filter(s => old.has(key(s)));
      const gain = common.reduce((t, s) => t + s.reps - old.get(key(s)), 0);
      if (common.length && gain <= 0) {
        const to = w => Math.max(0, Math.min(w - step, Math.round((w * 0.9) / step) * step));
        return {
          type: 'drop', adjust: w => to(w || 0),
          title: `Drop to ${lb(to(one))}`,
          why: `No rep gains at ${lb(one)} in 2 sessions. Build back up from here.`,
        };
      }
    }
  }

  // 4. otherwise → more reps at the same weight
  return {
    type: 'reps', adjust: w => w,
    title: 'Add reps',
    why: maxes.length === 1 ? `Get every set to ${maxes[0]}, then go up ${lb(step)}.` : `Get sets to ${[...new Set(last.map(s => s.n))].sort((x, y) => x - y).map(n => rangeFor(item, n).max).join(', ')}, then go up ${lb(step)}.`,
  };
}

/**
 * One point per session for the exercise's trend chart, oldest first.
 * Weight lifts plot the heaviest weight; bodyweight lifts plot added weight
 * (or best reps if never loaded); holds plot the longest hold; jumps plot best reps.
 */
export function trendFor(sets, ex) {
  const by = new Map();
  for (const s of sets) (by.get(s.workoutId) || by.set(s.workoutId, []).get(s.workoutId)).push(s);
  const sessions = [...by.values()].sort((a, b) => a[0].date.localeCompare(b[0].date));
  const k = ex?.kind || 'weight';
  const loaded = k === 'weight' || (k === 'bodyweight' && sets.some(s => s.weight > 0));
  const unit = k === 'time' ? 'sec' : loaded ? 'lb' : 'reps';
  const points = [];
  for (const ss of sessions) {
    const date = ss[0].date;
    if (k === 'time') {
      const sec = Math.max(...ss.map(s => s.sec ?? 0));
      if (sec) points.push({ date, y: sec, text: `${sec} sec` });
    } else if (loaded) {
      const top = Math.max(...ss.map(s => s.weight || 0));
      const reps = Math.max(...ss.filter(s => (s.weight || 0) === top).map(s => s.reps ?? 0));
      if (top || k === 'bodyweight') {
        const w = `${+top.toFixed(2)} lb`;
        points.push({ date, y: top, text: `${k === 'bodyweight' ? (top ? '+' + w : 'BW') : w}${reps ? ` × ${reps}` : ''}` });
      }
    } else {
      const reps = Math.max(...ss.map(s => s.reps ?? 0));
      if (reps) points.push({ date, y: reps, text: `${reps} reps` });
    }
  }
  return { unit, points };
}
