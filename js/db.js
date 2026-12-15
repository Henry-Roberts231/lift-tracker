// Local database (IndexedDB via Dexie).
//
// Every record has: id (random, permanent), createdAt, updatedAt, deleted (0/1).
// Nothing is ever hard-deleted; `remove` marks it deleted. Those three fields are
// what a future cloud sync needs ("send me everything changed since T").

import Dexie from './vendor/dexie.js';

// The test page sets LIFT_DB so it never touches real data.
export const db = new Dexie(globalThis.LIFT_DB || 'lift-tracker');

db.version(1).stores({
  // Exercise definitions (library picks and custom ones).
  exercises: 'id, name, updatedAt',
  // A user's weekly split. Days and slots are nested inside the record.
  templates: 'id, updatedAt',
  // One record per day-instance: planned (moved/edited this week), active, done or skipped.
  workouts: 'id, date, weekStart, [weekStart+dayId], status, updatedAt',
  // Logged sets only. Pre-filled, untouched sets are never stored.
  sets: 'id, workoutId, exerciseId, [exerciseId+date], date, updatedAt',
  bodyweights: 'id, date, updatedAt',
  // Single 'prefs' record for now.
  settings: 'id, updatedAt',
});

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Insert or update. Fills id/createdAt on first save, always bumps updatedAt. */
export async function save(table, rec) {
  const t = Date.now();
  const out = { deleted: 0, ...rec, id: rec.id || uid(), createdAt: rec.createdAt || t, updatedAt: t };
  await db[table].put(out);
  return out;
}

export async function saveMany(table, recs) {
  const t = Date.now();
  const out = recs.map(r => ({ deleted: 0, ...r, id: r.id || uid(), createdAt: r.createdAt || t, updatedAt: t }));
  await db[table].bulkPut(out);
  return out;
}

/** Soft delete. */
export async function remove(table, id) {
  await db[table].update(id, { deleted: 1, updatedAt: Date.now() });
}

export const alive = r => r && !r.deleted;

export async function get(table, id) {
  const r = await db[table].get(id);
  return alive(r) ? r : undefined;
}

export async function all(table) {
  return (await db[table].toArray()).filter(alive);
}

// ── settings ──
const DEFAULT_PREFS = { id: 'prefs', weekStart: 1, unit: 'lb', activeTemplateId: null };

export async function getPrefs() {
  return { ...DEFAULT_PREFS, ...(await db.settings.get('prefs')) };
}

export async function setPrefs(patch) {
  return save('settings', { ...(await getPrefs()), ...patch });
}
