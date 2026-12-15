// History, Exercises and You tabs (simple versions; charts, library and backup come in later steps).
import { html, useState, useLive, Sheet, Menu, toast, fmtDate, setText, WD } from './ui.js';
import { db, save, remove, alive, setPrefs } from './db.js';
import { setsFor } from './model.js';
import { WorkoutView, ExerciseForm, KINDS } from './workout.js';

export function History({ workouts, go }) {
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
    ${!list.length ? html`<div class="empty-state"><h2>No workouts yet</h2><p>Finished workouts show up here.</p></div>`
    : html`<div class="list" style="margin-top:16px">${list.map(w => html`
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

export function Exercises({ exercises, go }) {
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const ql = q.trim().toLowerCase();
  const list = exercises.filter(e => e.name.toLowerCase().includes(ql)).sort((a, b) => a.name.localeCompare(b.name));
  return html`<div class="screen">
    <div class="nav"><span></span><button class="link strong" onClick=${() => setAdding(true)}>New</button></div>
    <h1 class="title">Exercises</h1>
    <input style="margin:12px 0 14px" placeholder="Search" value=${q} onInput=${e => setQ(e.target.value)} />
    <div class="list">
      ${list.map(e => html`<button class="li" key=${e.id} onClick=${() => go({ type: 'exercise', id: e.id })}>
        <span class="t">${e.name}<small>${KINDS.find(k => k[0] === e.kind)?.[1]}${e.sided ? ' · L then R' : ''}</small></span><span class="chev"></span></button>`)}
      ${!list.length && html`<div class="li"><span class="t mute">No matches</span></div>`}
    </div>
    ${adding && html`<${Sheet} title="New exercise" onClose=${() => setAdding(false)}>
      <${ExerciseForm} initial=${{ name: q.trim() }} onCancel=${() => setAdding(false)}
        onSave=${async e => { await save('exercises', e); setAdding(false); }} />
    </${Sheet}>`}
  </div>`;
}

export function ExerciseScreen({ id, exMap, back }) {
  const ex = exMap[id];
  const [editing, setEditing] = useState(false);
  const sets = useLive(() => setsFor(id), [id], []);
  if (!ex) return html`<div class="screen no-tabs"><div class="nav"><button class="link" onClick=${back}>‹ Back</button></div></div>`;
  const byDate = [];
  for (const s of [...sets].reverse()) {
    const g = byDate.find(x => x.date === s.date) || (byDate.push({ date: s.date, sets: [] }), byDate[byDate.length - 1]);
    g.sets.unshift(s);
  }
  return html`<div class="screen no-tabs">
    <div class="nav"><button class="link" onClick=${back}>‹ Exercises</button><button class="link strong" onClick=${() => setEditing(true)}>Edit</button></div>
    <h1 class="title">${ex.name}</h1>
    <p class="sub">${KINDS.find(k => k[0] === ex.kind)?.[1]}${ex.sided ? ' · L then R' : ''}${ex.kind === 'weight' ? ` · ${ex.step || 5} lb jumps` : ''}</p>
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

export function You({ prefs, go }) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  return html`<div class="screen">
    <div class="nav"></div>
    <h1 class="title">You</h1>
    <div class="section">Training</div>
    <div class="list">
      <button class="li" onClick=${() => go({ type: 'split' })}><span class="t">My split</span><span class="chev"></span></button>
    </div>
    <div class="section">Week starts on</div>
    <div class="wkd" style="grid-template-columns:repeat(7,minmax(0,1fr))">
      ${order.map(d => html`<button class=${prefs.weekStart === d ? 'on' : ''} onClick=${() => setPrefs({ weekStart: d })}>${WD[d]}</button>`)}
    </div>
    <p class="hint" style="margin-top:28px">Your data stays on this phone.</p>
  </div>`;
}
