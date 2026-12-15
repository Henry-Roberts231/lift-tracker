// History, Exercises and You tabs, plus the exercise and bodyweight screens.
import { html, useState, useLive, Sheet, Menu, Keypad, Swipe, toast, fmtDate, fmtW, setText, WD } from './ui.js';
import { db, save, remove, alive, setPrefs } from './db.js';
import { setsFor, localDate, weekStartOf, addDays, weekSchedule, previewWorkout, lastPicksFrom } from './model.js';
import { WorkoutView, ExerciseForm, KINDS, FilterRow } from './workout.js';
import { MUSCLES, MUSCLE_LABEL, weeklyVolume, flag } from './muscles.js';
import { useLibrary, fromLibrary, matches, EQUIPMENT } from './library.js';
import { trendFor } from './progress.js';
import { TrendChart } from './chart.js';
import { BackupButton, RestoreButton } from './backup.js';

const half = x => (x < 1 && x > 0 ? '½' : Number.isInteger(x) ? String(x) : `${Math.floor(x)}½`);

function WeekVolume({ prefs, template, workouts, exMap }) {
  const ws = weekStartOf(localDate(), prefs.weekStart);
  const sets = useLive(() => db.sets.where('date').between(ws, addDays(ws, 6), true, true).toArray().then(r => r.filter(alive)), [ws], []);
  const picks = lastPicksFrom(workouts);
  const week = weekSchedule(template, workouts, ws).filter(e => e.date)
    .map(e => (e.workoutId ? workouts.find(w => w.id === e.workoutId) : previewWorkout(template, ws, e.dayId, picks)))
    .filter(Boolean);
  const vol = weeklyVolume(week, exMap, sets);
  const rows = MUSCLES.filter(([id, , range]) => range || vol[id]?.planned);
  return html`
    <div class="section">This week · sets per muscle</div>
    <div class="vol">
      ${rows.map(([id, label, range]) => {
        const v = vol[id] || { done: 0, planned: 0 };
        const f = flag(id, v.planned);
        const max = Math.max(25, v.planned);
        const pct = x => `${Math.min(100, (x / max) * 100)}%`;
        return html`<div class=${'vrow' + (range ? '' : ' quiet') + (f ? ' flagged' : '')} key=${id}>
          <span class="m">${label}</span>
          <div class="vbar" aria-hidden="true">
            ${range && html`<span class="band" style=${`left:${pct(range[0])};width:calc(${pct(range[1])} - ${pct(range[0])})`}></span>`}
            <i class="plan" style=${`width:${pct(v.planned)}`}></i>
            <i class="done" style=${`width:${pct(v.done)}`}></i>
          </div>
          <span class="n">${half(v.planned)}${f && html`<small>${f}</small>`}</span>
        </div>`;
      })}
    </div>
    <p class="hint" style="text-align:left;margin:8px 4px 0">Logged sets in white, the rest of this week's plan in grey. Lines mark the target range. Main muscle = 1 set, helping muscle = ½.</p>`;
}

export function History({ prefs, template, workouts, exMap, go }) {
  const counts = useLive(async () => {
    const c = {};
    for (const s of await db.sets.toArray()) if (alive(s)) c[s.workoutId] = (c[s.workoutId] || 0) + 1;
    return c;
  }, [], {});
  const list = workouts.filter(w => w.status === 'done' || w.status === 'active')
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.startedAt || 0) - (a.startedAt || 0));
  return html`<div class="screen">
    <div class="nav"></div>
    <h1 class="title">History</h1>
    <${WeekVolume} prefs=${prefs} template=${template} workouts=${workouts} exMap=${exMap} />
    <div class="section">Workouts</div>
    ${!list.length ? html`<div class="list"><div class="li"><span class="t mute">Finished workouts show up here.</span></div></div>`
    : html`<div class="list">${list.map(w => html`
        <button class="li" key=${w.id} onClick=${() => go({ type: 'workout', id: w.id })}>
          <span class="t">${w.name}<small>${fmtDate(w.date)}${w.gym ? ` · ${w.gym}` : ''}</small></span>
          <span class="r num">${w.status === 'active' ? 'In progress' : `${counts[w.id] || 0} sets`}</span><span class="chev"></span>
        </button>`)}</div>`}
  </div>`;
}

export function WorkoutScreen({ id, workouts, exMap, exercises, gyms, back }) {
  const w = workouts.find(x => x.id === id);
  const [menu, setMenu] = useState(false);
  if (!w) return html`<div class="screen no-tabs"><div class="nav"><button class="link" onClick=${back}>‹ Back</button></div></div>`;
  async function del() {
    const sets = (await db.sets.where('workoutId').equals(w.id).toArray()).filter(alive);
    await remove('workouts', w.id);
    for (const s of sets) await remove('sets', s.id);
    back();
    toast('Workout deleted', async () => {
      await save('workouts', { ...w, deleted: 0 });
      for (const s of sets) await save('sets', { ...s, deleted: 0 });
    });
  }
  return html`<div class="screen no-tabs">
    <div class="nav"><button class="link" onClick=${back}>‹ History</button>
      <button class="link" aria-label="Workout options" style="font-size:20px" onClick=${() => setMenu(true)}>•••</button></div>
    <h1 class="title">${w.name}</h1>
    <${WorkoutView} key=${w.id} w=${w} ensure=${async () => w} exMap=${exMap} exercises=${exercises} gyms=${gyms} />
    ${menu && html`<${Menu} title=${w.name} onClose=${() => setMenu(false)} items=${[
      { label: 'Delete workout', hint: 'Removes its sets from history', onClick: del },
    ]} />`}
  </div>`;
}

const MUSCLE_FILTERS = MUSCLES.filter(m => m[2] || ['forearms'].includes(m[0])).map(([id, l]) => [id, l]);
const muscleText = e => [(e.primary || []).map(m => MUSCLE_LABEL[m]).join(', '), (e.secondary || []).length && `also ${(e.secondary || []).map(m => MUSCLE_LABEL[m]).join(', ')}`].filter(Boolean).join(' · ');
const equipLabel = eq => EQUIPMENT.find(x => x[0] === eq)?.[1] || eq || '';

export function Exercises({ exercises, go }) {
  const lib = useLibrary();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState(null);
  const [equip, setEquip] = useState(null);
  const [adding, setAdding] = useState(false);
  const [peek, setPeek] = useState(null);
  const ql = q.trim().toLowerCase();
  const list = exercises.filter(e => matches(e, ql, muscle, equip)).sort((a, b) => a.name.localeCompare(b.name));
  const have = new Set(exercises.flatMap(e => [e.libraryId, e.name.toLowerCase()]));
  const browsing = ql || muscle || equip;
  const libList = browsing ? lib.filter(e => !have.has(e.id) && !have.has(e.name.toLowerCase()) && matches(e, ql, muscle, equip)) : [];
  return html`<div class="screen">
    <div class="nav"><span></span><button class="link strong" onClick=${() => setAdding(true)}>New</button></div>
    <h1 class="title">Exercises</h1>
    <input style="margin-top:12px" placeholder=${`Search yours and ${lib.length || ''} more`} value=${q} onInput=${e => setQ(e.target.value)} />
    <${FilterRow} options=${MUSCLE_FILTERS} value=${muscle} onChange=${setMuscle} all="All muscles" />
    <${FilterRow} options=${EQUIPMENT} value=${equip} onChange=${setEquip} all="All equipment" />
    <div class="section">Your exercises</div>
    <div class="list">
      ${list.map(e => html`<button class="li" key=${e.id} onClick=${() => go({ type: 'exercise', id: e.id })}>
        <span class="t">${e.name}<small>${muscleText(e) || KINDS.find(k => k[0] === e.kind)?.[1]}</small></span><span class="chev"></span></button>`)}
      ${!list.length && html`<div class="li"><span class="t mute">No matches</span></div>`}
    </div>
    ${browsing ? html`<div class="section">Library · ${libList.length}</div>
      <div class="list">
        ${libList.slice(0, 80).map(e => html`<button class="li" key=${e.id} onClick=${() => setPeek(e)}>
          <span class="t">${e.name}<small>${muscleText(e)}${e.equipment ? ` · ${equipLabel(e.equipment)}` : ''}</small></span></button>`)}
        ${!libList.length && html`<div class="li"><span class="t mute">No library matches</span></div>`}
      </div>
      ${libList.length > 80 && html`<p class="hint">Showing 80. Narrow the search to see more.</p>`}`
    : html`<p class="hint" style="margin-top:14px">Search or pick a filter to browse the exercise library.</p>`}
    ${adding && html`<${Sheet} title="New exercise" onClose=${() => setAdding(false)}>
      <${ExerciseForm} initial=${{ name: q.trim(), primary: muscle ? [muscle] : [] }} onCancel=${() => setAdding(false)}
        onSave=${async e => { await save('exercises', e); setAdding(false); }} />
    </${Sheet}>`}
    ${peek && html`<${Sheet} title=${peek.name} onClose=${() => setPeek(null)}>
      <div class="list">
        <div class="li"><span class="t">Muscles<small>${muscleText(peek) || '—'}</small></span></div>
        <div class="li"><span class="t">Equipment<small>${equipLabel(peek.equipment)}</small></span></div>
        <div class="li"><span class="t">Logged as<small>${KINDS.find(k => k[0] === peek.kind)?.[1]}${peek.sided ? ' · L then R' : ''}</small></span></div>
      </div>
      <div class="actions"><button class="btn" onClick=${async () => {
        const e = await fromLibrary(peek); setPeek(null); toast(`${e.name} added`);
      }}>Add to my exercises</button></div>
    </${Sheet}>`}
  </div>`;
}

const TREND_LABEL = { lb: 'Heaviest set', plus: 'Most added weight', reps: 'Best set', sec: 'Longest hold' };

export function ExerciseScreen({ id, exMap, back }) {
  const ex = exMap[id];
  const [editing, setEditing] = useState(false);
  const sets = useLive(() => setsFor(id), [id], []);
  if (!ex) return html`<div class="screen no-tabs"><div class="nav"><button class="link" onClick=${back}>‹ Back</button></div></div>`;
  const trend = trendFor(sets, ex);
  const byDate = [];
  for (const s of [...sets].reverse()) {
    const g = byDate.find(x => x.date === s.date) || (byDate.push({ date: s.date, sets: [] }), byDate[byDate.length - 1]);
    g.sets.unshift(s);
  }
  return html`<div class="screen no-tabs">
    <div class="nav"><button class="link" onClick=${back}>‹ Exercises</button><button class="link strong" onClick=${() => setEditing(true)}>Edit</button></div>
    <h1 class="title">${ex.name}</h1>
    <p class="sub">${KINDS.find(k => k[0] === ex.kind)?.[1]}${ex.sided ? ' · L then R' : ''}${ex.kind === 'weight' ? ` · ${ex.step || 5} lb jumps` : ''}</p>
    ${muscleText(ex) && html`<p class="sub">${muscleText(ex)}</p>`}
    ${trend.points.length > 1 && html`<div class="section">${TREND_LABEL[trend.unit === 'lb' && ex.kind === 'bodyweight' ? 'plus' : trend.unit]}</div>
      <${TrendChart} points=${trend.points} unit=${trend.unit} />`}
    <div class="section">History</div>
    ${!byDate.length ? html`<div class="list"><div class="li"><span class="t mute">Nothing logged yet</span></div></div>`
    : html`<div class="list">${byDate.map(g => html`<div class="li">
        <span class="t">${fmtDate(g.date)}<small class="num">${g.sets.map(s => (s.side ? s.side + ' ' : '') + setText(s, ex.kind)).join(' · ')}</small></span></div>`)}</div>`}
    ${editing && html`<${Sheet} title="Edit exercise" onClose=${() => setEditing(false)}>
      <${ExerciseForm} initial=${ex} onCancel=${() => setEditing(false)} onSave=${async e => { await save('exercises', e); setEditing(false); }} />
      <div class="actions"><button class="btn quiet" onClick=${async () => {
        await remove('exercises', ex.id); setEditing(false); back();
        toast(`${ex.name} deleted`, () => save('exercises', { ...ex, deleted: 0 }));
      }}>Delete exercise</button></div>
    </${Sheet}>`}
  </div>`;
}

const bwList = () => db.bodyweights.toArray().then(r => r.filter(alive).sort((a, b) => a.date.localeCompare(b.date)));

export function You({ prefs, go }) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const bws = useLive(bwList, [], []);
  const latest = bws[bws.length - 1];
  return html`<div class="screen">
    <div class="nav"></div>
    <h1 class="title">You</h1>
    <div class="section">Training</div>
    <div class="list">
      <button class="li" onClick=${() => go({ type: 'split' })}><span class="t">My split</span><span class="chev"></span></button>
      <button class="li" onClick=${() => go({ type: 'bodyweight' })}><span class="t">Bodyweight</span>
        ${latest && html`<span class="mute num">${fmtW(latest.weight)} lb</span>`}<span class="chev"></span></button>
    </div>
    <div class="section">Data</div>
    <div class="list">
      <${BackupButton} prefs=${prefs} />
      <${RestoreButton}><span class="t">Restore from a backup<small>Adds what's missing; nothing is deleted</small></span><span class="chev"></span></${RestoreButton}>
      <button class="li" onClick=${() => go({ type: 'import' })}><span class="t">Import from notes<small>Paste workouts from the Notes app</small></span><span class="chev"></span></button>
    </div>
    <div class="section">Week starts on</div>
    <div class="wkd" style="grid-template-columns:repeat(7,minmax(0,1fr))">
      ${order.map(d => html`<button class=${prefs.weekStart === d ? 'on' : ''} onClick=${() => setPrefs({ weekStart: d })}>${WD[d]}</button>`)}
    </div>
    <p class="hint" style="margin-top:28px">Your data lives only on this phone. Back up to Files or iCloud Drive now and then, and before switching phones.</p>
  </div>`;
}

export function BodyweightScreen({ back }) {
  const list = useLive(bwList, [], []);
  const [entry, setEntry] = useState(null); // { date, rec? } while the keypad is open
  const [menu, setMenu] = useState(null);
  const today = localDate();
  const todays = list.find(b => b.date === today);
  const latest = list[list.length - 1];
  const points = list.map(b => ({ date: b.date, y: b.weight, text: `${fmtW(b.weight)} lb` }));
  async function put(date, weight, rec) {
    if (weight == null || !(weight > 0)) return;
    const same = rec || list.find(b => b.date === date);
    await save('bodyweights', { ...(same || {}), date, weight });
  }
  function del(b) {
    remove('bodyweights', b.id);
    toast(`Removed ${fmtDate(b.date)}`, () => save('bodyweights', { ...b, deleted: 0 }));
  }
  return html`<div class="screen no-tabs">
    <div class="nav"><button class="link" onClick=${back}>‹ You</button></div>
    <h1 class="title">Bodyweight</h1>
    <button class="bw-today" onClick=${() => setEntry({ date: today, rec: todays })}>
      <span class="mute">Today</span>
      <span class="big num">${todays ? fmtW(todays.weight) : html`<span class="faint">${latest ? fmtW(latest.weight) : '—'}</span>`}<small>lb</small></span>
      <span class="mute small">${todays ? 'Tap to change' : 'Tap to log'}</span>
    </button>
    ${points.length > 1 && html`<div class="section">Trend</div><${TrendChart} points=${points} unit="lb" />`}
    ${list.length > 0 && html`<div class="section">Log</div>
      <div class="list">${[...list].reverse().map(b => html`<${Swipe} key=${b.id} label="Delete" onAction=${() => del(b)}>
        <button class="li" onClick=${() => setMenu(b)}><span class="t">${fmtDate(b.date)}</span><span class="num">${fmtW(b.weight)} lb</span></button>
      </${Swipe}>`)}</div>`}
    <p class="hint" style="margin-top:14px">One entry a day. Weigh in at the same time of day for a fair trend.</p>
    ${entry && html`<${Keypad} label=${entry.date === today ? 'Bodyweight today' : fmtDate(entry.date)} unit="lb"
      value=${entry.rec?.weight ?? latest?.weight} onClose=${() => setEntry(null)}
      onDone=${v => { put(entry.date, v, entry.rec); setEntry(null); }} />`}
    ${menu && html`<${Menu} title=${`${fmtDate(menu.date)} · ${fmtW(menu.weight)} lb`} onClose=${() => setMenu(null)} items=${[
      { label: 'Change', onClick: () => setEntry({ date: menu.date, rec: menu }) },
      { label: 'Delete', onClick: () => del(menu) },
    ]} />`}
  </div>`;
}
