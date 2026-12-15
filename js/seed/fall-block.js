// Starter template: "Fall Block". Exercises, set counts and rep ranges only.
// Muscles are filled in at the exercise-library step.

import { uid } from '../db.js';

// name → { kind, sided, equipment }
const EX = {
  'Incline DB press':                 { kind: 'weight', equipment: 'dumbbell' },
  'Pull-up':                          { kind: 'bodyweight', equipment: 'body only' },
  'Cable row':                        { kind: 'weight', equipment: 'cable' },
  'Chest-supported row':              { kind: 'weight', equipment: 'machine' },
  'Machine shoulder press':           { kind: 'weight', equipment: 'machine' },
  'Pec deck':                         { kind: 'weight', equipment: 'machine' },
  'Single-arm cable curl':            { kind: 'weight', equipment: 'cable', sided: true },
  'Single-arm pressdown':             { kind: 'weight', equipment: 'cable', sided: true },
  'Cable lateral raise':              { kind: 'weight', equipment: 'cable' },
  'Rear delt fly':                    { kind: 'weight', equipment: 'machine' },
  'Box jump':                         { kind: 'reps', equipment: 'other' },
  'Broad jump':                       { kind: 'reps', equipment: 'body only' },
  'Isometric push into pins':         { kind: 'time', equipment: 'barbell' },
  'Back squat':                       { kind: 'weight', equipment: 'barbell' },
  'Romanian deadlift':                { kind: 'weight', equipment: 'barbell' },
  'Leg extension':                    { kind: 'weight', equipment: 'machine' },
  'Calf raise on hack squat':         { kind: 'weight', equipment: 'machine' },
  'Hanging leg raise':                { kind: 'bodyweight', equipment: 'body only' },
  'Barbell bench':                    { kind: 'weight', equipment: 'barbell' },
  'Incline machine press':            { kind: 'weight', equipment: 'machine' },
  'Smith incline press':              { kind: 'weight', equipment: 'machine' },
  'Seated DB shoulder press':         { kind: 'weight', equipment: 'dumbbell' },
  'Cable fly':                        { kind: 'weight', equipment: 'cable' },
  'Lateral raise':                    { kind: 'weight', equipment: 'dumbbell' },
  'Rope pressdown':                   { kind: 'weight', equipment: 'cable' },
  'Single-arm overhead cable extension': { kind: 'weight', equipment: 'cable', sided: true },
  'T-bar row':                        { kind: 'weight', equipment: 'machine' },
  'Lat pulldown':                     { kind: 'weight', equipment: 'cable' },
  'Single-arm cable row':             { kind: 'weight', equipment: 'cable', sided: true },
  'Single-arm DB row':                { kind: 'weight', equipment: 'dumbbell', sided: true },
  'Cable lat pullover':               { kind: 'weight', equipment: 'cable' },
  'Face pull':                        { kind: 'weight', equipment: 'cable' },
  'Single-arm preacher curl':         { kind: 'weight', equipment: 'machine', sided: true },
  'Hammer curl':                      { kind: 'weight', equipment: 'dumbbell' },
  'Forearm curl':                     { kind: 'weight', equipment: 'barbell' },
  'Power clean':                      { kind: 'weight', equipment: 'barbell' },
  'Trap-bar jump':                    { kind: 'weight', equipment: 'other' },
  'Drop landing':                     { kind: 'reps', equipment: 'other' },
  'Depth jump':                       { kind: 'reps', equipment: 'other' },
  'Bulgarian split squat':            { kind: 'weight', equipment: 'dumbbell', sided: true },
  'Leg curl':                         { kind: 'weight', equipment: 'machine' },
  'Cable knee drive':                 { kind: 'weight', equipment: 'cable', sided: true },
  'Band knee drive':                  { kind: 'reps', equipment: 'bands', sided: true },
  'Seated calf raise':                { kind: 'weight', equipment: 'machine' },
};

const r = (min, max = min) => ({ min, max });
const COMPOUND = { min: 1, max: 2 }; // stop 1–2 reps short

// [options, sets, target(s), minSets?, rir?]
//   sets: a number → that many copies of target; targets as array → one per set
const DAYS = [
  ['Upper', 1, [
    [['Incline DB press'], 3, r(6, 10)],
    [['Pull-up'], 3, { amrap: true }],
    [['Cable row', 'Chest-supported row'], 3, r(8, 12)],
    [['Machine shoulder press'], 3, r(8, 12), 2],
    [['Pec deck'], 3, r(10, 15), 2],
    [['Single-arm cable curl'], 3, r(10, 15), 2],
    [['Single-arm pressdown'], 3, r(10, 15), 2],
    [['Cable lateral raise'], 3, r(12, 20)],
    [['Rear delt fly'], 2, r(15, 20)],
  ]],
  ['Lower A', 2, [
    [['Box jump', 'Broad jump'], 3, r(3)],
    [['Isometric push into pins'], 3, { sec: 5 }],
    [['Back squat'], 4, r(4, 6), 4, COMPOUND],
    [['Romanian deadlift'], 3, r(6, 8), 3, COMPOUND],
    [['Leg extension'], 2, r(12, 15)],
    [['Calf raise on hack squat'], 3, r(8, 12)],
    [['Hanging leg raise'], 2, r(10, 15)],
  ]],
  ['Push', 3, [
    [['Barbell bench'], [r(8), r(6), r(4, 6)], null, 3, COMPOUND],
    [['Incline machine press', 'Smith incline press'], 3, r(8, 12), 2],
    [['Seated DB shoulder press'], 3, r(8, 10), 2],
    [['Cable fly'], 3, r(12, 15), 2],
    [['Lateral raise'], 3, r(12, 20)],
    [['Rope pressdown'], 3, r(10, 15), 2],
    [['Single-arm overhead cable extension'], 3, r(10, 15), 2],
  ]],
  ['Pull', 4, [
    [['T-bar row', 'Chest-supported row'], 3, r(6, 10)],
    [['Pull-up', 'Lat pulldown'], 3, r(6, 10)],
    [['Single-arm cable row', 'Single-arm DB row'], 3, r(10, 12), 2],
    [['Cable lat pullover'], 3, r(12, 15), 2],
    [['Face pull'], 2, r(15, 20)],
    [['Cable lateral raise'], 2, r(15, 20)],
    [['Single-arm preacher curl'], 3, r(8, 12), 2],
    [['Hammer curl', 'Forearm curl'], 2, r(12, 15)],
  ]],
  ['Lower B', 5, [
    [['Power clean', 'Trap-bar jump'], 4, r(3)],
    [['Drop landing'], 2, r(3)],
    [['Depth jump'], 3, r(3)],
    [['Bulgarian split squat'], 3, r(6, 10), 3, COMPOUND],
    [['Leg curl'], 3, r(8, 12)],
    [['Cable knee drive', 'Band knee drive'], 2, r(8)],
    [['Seated calf raise'], 3, r(12, 15)],
  ]],
];

export function buildFallBlock() {
  const ids = {};
  const exercises = Object.entries(EX).map(([name, e]) => {
    ids[name] = uid();
    return {
      id: ids[name], name, kind: e.kind, sided: !!e.sided, step: 5, equipment: e.equipment,
      primary: [], secondary: [], source: 'custom', libraryId: null,
    };
  });
  const days = DAYS.map(([name, wd, slots]) => ({
    id: uid(), name, weekday: wd,
    slots: slots.map(([opts, sets, target, minSets, rir]) => {
      const targets = Array.isArray(sets) ? sets : Array.from({ length: sets }, () => ({ ...target }));
      return {
        id: uid(), options: opts.map(n => ids[n]), targets,
        minSets: minSets ?? targets.length, rir: rir || null,
      };
    }),
  }));
  return { exercises, template: { id: uid(), name: 'Fall Block', days } };
}
