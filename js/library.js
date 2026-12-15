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
  const have = mine.find(e => e.libraryId === entry.id) || mine.find(e => e.name.toLowerCase() === entry.name.toLowerCase());
  if (have) return have;
  return save('exercises', {
    name: entry.name, kind: entry.kind, sided: entry.sided, step: 5, equipment: entry.equipment,
    primary: entry.primary, secondary: entry.secondary, source: 'library', libraryId: entry.id,
  });
}

/** Search + filter helper shared by the Exercises tab and the picker. */
export function matches(e, q, muscle, equipment) {
  if (q && !e.name.toLowerCase().includes(q)) return false;
  if (muscle && !(e.primary || []).includes(muscle) && !(e.secondary || []).includes(muscle)) return false;
  if (equipment && e.equipment !== equipment) return false;
  return true;
}

/** One-time fix for exercises saved before muscles existed (Fall Block installs). */
export async function fillMissingMuscles() {
  const rows = (await db.exercises.toArray()).filter(e => alive(e) && !(e.primary || []).length && FALL_BLOCK_MUSCLES[e.name]);
  for (const e of rows) await save('exercises', { ...e, ...FALL_BLOCK_MUSCLES[e.name] });
}
