// Starter template: "Fall Block". Exercises, set counts and rep ranges only.
// Muscles use the ids in js/muscles.js.

import { uid } from '../db.js';

// name → { kind, sided, equipment, primary, secondary }
const EX = {
  'Incline DB press':                 { kind: 'weight', equipment: 'dumbbell', primary: ['chest'], secondary: ['frontDelts', 'triceps'] },
  'Pull-up':                          { kind: 'bodyweight', equipment: 'body only', primary: ['lats'], secondary: ['biceps', 'upperBack'] },
  'Cable row':                        { kind: 'weight', equipment: 'cable', primary: ['upperBack'], secondary: ['lats', 'biceps', 'rearDelts'] },
  'Chest-supported row':              { kind: 'weight', equipment: 'machine', primary: ['upperBack'], secondary: ['lats', 'biceps', 'rearDelts'] },
  'Machine shoulder press':           { kind: 'weight', equipment: 'machine', primary: ['frontDelts'], secondary: ['sideDelts', 'triceps'] },
  'Pec deck':                         { kind: 'weight', equipment: 'machine', primary: ['chest'], secondary: [] },
  'Single-arm cable curl':            { kind: 'weight', equipment: 'cable', sided: true, primary: ['biceps'], secondary: ['forearms'] },
  'Single-arm pressdown':             { kind: 'weight', equipment: 'cable', sided: true, primary: ['triceps'], secondary: [] },
  'Cable lateral raise':              { kind: 'weight', equipment: 'cable', primary: ['sideDelts'], secondary: [] },
  'Rear delt fly':                    { kind: 'weight', equipment: 'machine', primary: ['rearDelts'], secondary: ['upperBack'] },
  'Box jump':                         { kind: 'reps', equipment: 'other', primary: ['quads'], secondary: ['glutes', 'calves'] },
  'Broad jump':                       { kind: 'reps', equipment: 'body only', primary: ['quads'], secondary: ['glutes', 'hamstrings'] },
  'Isometric push into pins':         { kind: 'time', equipment: 'barbell', primary: ['quads'], secondary: ['glutes'] },
  'Back squat':                       { kind: 'weight', equipment: 'barbell', primary: ['quads'], secondary: ['glutes', 'adductors', 'lowerBack'] },
  'Romanian deadlift':                { kind: 'weight', equipment: 'barbell', primary: ['hamstrings'], secondary: ['glutes', 'lowerBack'] },
  'Leg extension':                    { kind: 'weight', equipment: 'machine', primary: ['quads'], secondary: [] },
  'Calf raise on hack squat':         { kind: 'weight', equipment: 'machine', primary: ['calves'], secondary: [] },
  'Hanging leg raise':                { kind: 'bodyweight', equipment: 'body only', primary: ['abs'], secondary: [] },
  'Barbell bench':                    { kind: 'weight', equipment: 'barbell', primary: ['chest'], secondary: ['frontDelts', 'triceps'] },
  'Incline machine press':            { kind: 'weight', equipment: 'machine', primary: ['chest'], secondary: ['frontDelts', 'triceps'] },
  'Smith incline press':              { kind: 'weight', equipment: 'machine', primary: ['chest'], secondary: ['frontDelts', 'triceps'] },
  'Seated DB shoulder press':         { kind: 'weight', equipment: 'dumbbell', primary: ['frontDelts'], secondary: ['sideDelts', 'triceps'] },
  'Cable fly':                        { kind: 'weight', equipment: 'cable', primary: ['chest'], secondary: [] },
  'Lateral raise':                    { kind: 'weight', equipment: 'dumbbell', primary: ['sideDelts'], secondary: [] },
  'Rope pressdown':                   { kind: 'weight', equipment: 'cable', primary: ['triceps'], secondary: [] },
  'Single-arm overhead cable extension': { kind: 'weight', equipment: 'cable', sided: true, primary: ['triceps'], secondary: [] },
  'T-bar row':                        { kind: 'weight', equipment: 'machine', primary: ['upperBack'], secondary: ['lats', 'biceps', 'rearDelts'] },
  'Lat pulldown':                     { kind: 'weight', equipment: 'cable', primary: ['lats'], secondary: ['biceps', 'upperBack'] },
  'Single-arm cable row':             { kind: 'weight', equipment: 'cable', sided: true, primary: ['lats'], secondary: ['upperBack', 'biceps', 'rearDelts'] },
  'Single-arm DB row':                { kind: 'weight', equipment: 'dumbbell', sided: true, primary: ['lats'], secondary: ['upperBack', 'biceps', 'rearDelts'] },
  'Cable lat pullover':               { kind: 'weight', equipment: 'cable', primary: ['lats'], secondary: [] },
  'Face pull':                        { kind: 'weight', equipment: 'cable', primary: ['rearDelts'], secondary: ['upperBack'] },
  'Single-arm preacher curl':         { kind: 'weight', equipment: 'machine', sided: true, primary: ['biceps'], secondary: [] },
  'Hammer curl':                      { kind: 'weight', equipment: 'dumbbell', primary: ['biceps'], secondary: ['forearms'] },
  'Forearm curl':                     { kind: 'weight', equipment: 'barbell', primary: ['forearms'], secondary: [] },
  'Power clean':                      { kind: 'weight', equipment: 'barbell', primary: ['quads'], secondary: ['glutes', 'hamstrings', 'upperBack'] },
  'Trap-bar jump':                    { kind: 'weight', equipment: 'other', primary: ['quads'], secondary: ['glutes', 'hamstrings'] },
  'Drop landing':                     { kind: 'reps', equipment: 'other', primary: ['quads'], secondary: ['glutes'] },
  'Depth jump':                       { kind: 'reps', equipment: 'other', primary: ['quads'], secondary: ['glutes', 'calves'] },
  'Bulgarian split squat':            { kind: 'weight', equipment: 'dumbbell', sided: true, primary: ['quads'], secondary: ['glutes', 'adductors'] },
  'Leg curl':                         { kind: 'weight', equipment: 'machine', primary: ['hamstrings'], secondary: [] },
  'Cable knee drive':                 { kind: 'weight', equipment: 'cable', sided: true, primary: ['abs'], secondary: ['quads'] },
  'Band knee drive':                  { kind: 'reps', equipment: 'bands', sided: true, primary: ['abs'], secondary: ['quads'] },
  'Seated calf raise':                { kind: 'weight', equipment: 'machine', primary: ['calves'], secondary: [] },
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

/** name → { primary, secondary }, for filling muscles into exercises saved before muscles existed. */
export const FALL_BLOCK_MUSCLES = Object.fromEntries(Object.entries(EX).map(([n, e]) => [n, { primary: e.primary, secondary: e.secondary }]));

export function buildFallBlock() {
  const ids = {};
  const exercises = Object.entries(EX).map(([name, e]) => {
    ids[name] = uid();
    return {
      id: ids[name], name, kind: e.kind, sided: !!e.sided, step: 5, equipment: e.equipment,
      primary: e.primary, secondary: e.secondary, source: 'custom', libraryId: null,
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
