// Backup and restore.
//
// A backup is one JSON file with every record, deleted ones included (so a restore
// also carries deletions). Restoring merges: anything missing is added, and where
// both sides have the same record the newer copy wins. Nothing is wiped, so
// restoring an old backup can't lose newer work.

import { html, useState, Sheet, toast, fmtDate } from './ui.js';
import { db, setPrefs, alive } from './db.js';
import { localDate } from './model.js';

const TABLES = ['exercises', 'templates', 'workouts', 'sets', 'bodyweights', 'settings'];
const FORMAT = 'lift-tracker-backup';
const VERSION = 1;

export async function exportData() {
  const tables = {};
  for (const t of TABLES) tables[t] = await db[t].toArray();
  return { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), tables };
}

/** Parse and check a backup file's text. Throws an Error with a plain message if it isn't one. */
export function readBackup(text) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error("This file isn't a backup: it can't be read."); }
  if (j?.format !== FORMAT || typeof j.tables !== 'object') throw new Error("This file isn't a Lift backup.");
  if (j.version > VERSION) throw new Error('This backup is from a newer version of the app. Close and reopen the app to update it, then try again.');
  for (const t of TABLES) {
    const rows = j.tables[t] ?? [];
    if (!Array.isArray(rows) || rows.some(r => !r || typeof r.id !== 'string')) throw new Error('This backup looks damaged, so nothing was restored.');
  }
  return j;
}

/** What's in a backup, for the confirm sheet. */
export function summarize(j) {
  const live = t => (j.tables[t] || []).filter(alive);
  const ws = live('workouts').filter(w => w.status === 'done').map(w => w.date).filter(Boolean).sort();
  return {
    exportedAt: j.exportedAt, workouts: ws.length, sets: live('sets').length,
    exercises: live('exercises').length, bodyweights: live('bodyweights').length,
    from: ws[0], to: ws[ws.length - 1],
  };
}

/** Merge a backup into this phone. Returns { added, updated, kept } record counts. */
export async function restore(j) {
  const out = { added: 0, updated: 0, kept: 0 };
  await db.transaction('rw', TABLES.map(t => db[t]), async () => {
    for (const t of TABLES) {
      const incoming = j.tables[t] || [];
      const have = new Map((await db[t].bulkGet(incoming.map(r => r.id))).filter(Boolean).map(r => [r.id, r]));
      const put = [];
      for (const r of incoming) {
        const h = have.get(r.id);
        if (!h) { put.push(r); out.added++; }
        else if ((r.updatedAt || 0) > (h.updatedAt || 0)) { put.push(r); out.updated++; }
        else out.kept++;
      }
      if (put.length) await db[t].bulkPut(put);
    }
  });
  return out;
}

/** Save a backup file: the share sheet on iPhone (Save to Files, AirDrop…), a download elsewhere. */
export async function saveBackup() {
  const name = `lift-backup-${localDate()}.json`;
  const file = new File([JSON.stringify(await exportData())], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); }
    catch (e) { if (e.name === 'AbortError') return false; throw e; }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  await setPrefs({ lastBackupAt: Date.now() });
  return true;
}

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function lastBackupText(t) {
  if (!t) return 'Never backed up';
  const days = Math.floor((Date.now() - t) / 864e5);
  return `Last backup ${days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`;
}

/** "Restore from a backup": pick a file, see what's in it, confirm. */
export function RestoreButton({ className = 'li', children }) {
  const [pending, setPending] = useState(null); // { j, s } or { error }
  async function pick(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { const j = readBackup(await f.text()); setPending({ j, s: summarize(j) }); }
    catch (err) { setPending({ error: err.message }); }
  }
  async function go() {
    const r = await restore(pending.j);
    setPending(null);
    toast(r.added || r.updated ? `Restored · ${r.added} added, ${r.updated} updated` : 'Already up to date');
  }
  const s = pending?.s;
  return html`<label class=${className + ' file-pick'}>${children}<input type="file" accept=".json,application/json" onChange=${pick} /></label>
    ${pending && html`<${Sheet} title=${pending.error ? "Can't restore" : 'Restore this backup?'} onClose=${() => setPending(null)}>
      ${pending.error ? html`<p class="sheet-text">${pending.error}</p>
        <div class="actions"><button class="btn" onClick=${() => setPending(null)}>OK</button></div>`
      : html`<div class="list">
          <div class="li"><span class="t">Saved<small>${fmtDate(s.exportedAt.slice(0, 10), { month: 'short', day: 'numeric', year: 'numeric' })}</small></span></div>
          <div class="li"><span class="t">${plural(s.workouts, 'workout')} · ${plural(s.sets, 'set')}
            <small>${!s.from ? 'No finished workouts' : s.from === s.to ? fmtDate(s.from) : `${fmtDate(s.from)} – ${fmtDate(s.to)}`}</small></span></div>
          <div class="li"><span class="t">${plural(s.exercises, 'exercise')} · ${plural(s.bodyweights, 'bodyweight entry', 'bodyweight entries')}</span></div>
        </div>
        <p class="sheet-text">Anything missing on this phone is added. Where both have the same item, the newer one is kept. Nothing is deleted.</p>
        <div class="actions"><button class="btn alt" onClick=${() => setPending(null)}>Cancel</button><button class="btn" onClick=${go}>Restore</button></div>`}
    </${Sheet}>`}`;
}

/** The You-tab row for making a backup. */
export function BackupButton({ prefs }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try { if (await saveBackup()) toast('Backup saved'); }
    catch { toast("Couldn't make the backup"); }
    setBusy(false);
  }
  return html`<button class="li" disabled=${busy} onClick=${run}>
    <span class="t">Back up<small>${lastBackupText(prefs.lastBackupAt)}</small></span><span class="chev"></span></button>`;
}
