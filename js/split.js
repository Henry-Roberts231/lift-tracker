// First run, and editing the weekly split (template).
import { html, useState, Sheet, Stepper, toast, WD } from './ui.js';
import { db, save, saveMany, uid, setPrefs } from './db.js';
import { targetText } from './model.js';
import { ExercisePicker, defaultTargets } from './workout.js';
import { RestoreButton } from './backup.js';
import { buildFallBlock } from './seed/fall-block.js';

export function Welcome({ onDone }) {
  async function fallBlock() {
    const { exercises, template } = buildFallBlock();
    await saveMany('exercises', exercises);
    await save('templates', template);
    await setPrefs({ activeTemplateId: template.id });
    onDone(null);
  }
  async function own() {
    const t = await save('templates', { name: 'My split', days: [] });
    await setPrefs({ activeTemplateId: t.id });
    onDone({ type: 'split' });
  }
  return html`<div class="screen no-tabs welcome">
    <h1 class="title">Lift</h1>
    <p class="sub">Your week, pre-filled. Log a set in one tap.</p>
    <div class="section">Set up your week</div>
    <button class="choice" onClick=${fallBlock}><b>Start with Fall Block</b>
      <span>5 days: Upper, Lower A, Push, Pull, Lower B. Change anything later.</span></button>
    <button class="choice" onClick=${own}><b>Build my own</b>
      <span>Start with an empty week and add your days.</span></button>
    <div class="section">New phone?</div>
    <${RestoreButton} className="choice"><b>Restore from a backup</b>
      <span>Pick the backup file you saved from your old phone.</span></${RestoreButton}>
  </div>`;
}

const dayOrder = start => Array.from({ length: 7 }, (_, i) => (start + i) % 7);

export function SplitScreen({ template, prefs, go, back }) {
  const update = fn => save('templates', fn(structuredClone(template)));
  async function addDay() {
    const day = { id: uid(), name: `Day ${template.days.length + 1}`, weekday: null, slots: [] };
    await update(t => { t.days.push(day); return t; });
    go({ type: 'day', dayId: day.id });
  }
  const order = dayOrder(prefs.weekStart);
  const days = [...template.days].sort((a, b) => (a.weekday == null ? 9 : order.indexOf(a.weekday)) - (b.weekday == null ? 9 : order.indexOf(b.weekday)));
  return html`<div class="screen no-tabs">
    <div class="nav"><button class="link" onClick=${back}>‹ Back</button></div>
    <h1 class="title">My split</h1>
    <p class="sub">Changes here apply to every week. To change one week only, drag or skip days on Today.</p>
    <div class="section">Days</div>
    <div class="list">
      ${days.map(d => html`<button class="li" key=${d.id} onClick=${() => go({ type: 'day', dayId: d.id })}>
        <span class="t">${d.name}<small>${d.slots.length} exercise${d.slots.length === 1 ? '' : 's'}</small></span>
        <span class="r">${d.weekday == null ? 'No day' : WD[d.weekday]}</span><span class="chev"></span></button>`)}
      ${!days.length && html`<div class="li"><span class="t mute">No days yet</span></div>`}
    </div>
    <div class="actions"><button class="btn alt" onClick=${addDay}>+ Add day</button></div>
  </div>`;
}

export function DayScreen({ template, prefs, dayId, exercises, exMap, back }) {
  const day = template.days.find(d => d.id === dayId);
  const [name, setName] = useState(day?.name || '');
  const [sheet, setSheet] = useState(null);
  if (!day) return html`<div class="screen no-tabs"><div class="nav"><button class="link" onClick=${back}>‹ Back</button></div></div>`;

  const update = fn => save('templates', (() => {
    const t = structuredClone(template);
    fn(t.days.find(d => d.id === dayId), t);
    return t;
  })());
  const saveName = () => name.trim() && name.trim() !== day.name && update(d => { d.name = name.trim(); });

  async function addSlot(exId) {
    const ex = await db.exercises.get(exId); // may have just been added from the library
    await update(d => d.slots.push({ id: uid(), options: [exId], targets: defaultTargets(ex?.kind), minSets: 3, rir: null }));
  }
  async function deleteDay() {
    const before = structuredClone(template);
    await save('templates', { ...template, days: template.days.filter(d => d.id !== dayId) });
    back();
    toast(`${day.name} deleted`, () => save('templates', before));
  }

  return html`<div class="screen no-tabs">
    <div class="nav"><button class="link" onClick=${() => { saveName(); back(); }}>‹ My split</button></div>
    <div class="field" style="margin-top:6px"><label>Name</label>
      <input value=${name} onInput=${e => setName(e.target.value)} onBlur=${saveName} onKeyDown=${e => e.key === 'Enter' && e.target.blur()} /></div>
    <div class="field"><label>Day of the week</label>
      <div class="wkd">
        ${dayOrder(prefs.weekStart).map(wd => html`<button class=${day.weekday === wd ? 'on' : ''} onClick=${() => update(d => { d.weekday = wd; })}>${WD[wd]}</button>`)}
        <button class=${day.weekday == null ? 'on' : ''} onClick=${() => update(d => { d.weekday = null; })}>None</button>
      </div></div>

    <div class="section">Exercises</div>
    <div class="list">
      ${day.slots.map((s, i) => html`<button class="li" key=${s.id} onClick=${() => setSheet({ type: 'slot', id: s.id })}>
        <span class="t">${s.options.map(id => exMap[id]?.name || '?').join(' or ')}<small class="num">${targetText(s)}${s.rir ? ` · ${effortLabel(s.rir)}` : ''}</small></span>
        <span class="chev"></span></button>`)}
      ${!day.slots.length && html`<div class="li"><span class="t mute">No exercises yet</span></div>`}
    </div>
    <div class="actions"><button class="btn alt" onClick=${() => setSheet({ type: 'add' })}>+ Add exercise</button></div>
    <div class="actions"><button class="btn quiet" onClick=${deleteDay}>Delete this day</button></div>

    ${sheet?.type === 'add' && html`<${ExercisePicker} title="Add exercise" exercises=${exercises}
      onClose=${() => setSheet(null)} onPick=${id => { setSheet(null); addSlot(id); }} />`}
    ${sheet?.type === 'slot' && (() => {
      const i = day.slots.findIndex(s => s.id === sheet.id);
      if (i < 0) return null;
      return html`<${SlotSheet} slot=${day.slots[i]} i=${i} count=${day.slots.length} exercises=${exercises} exMap=${exMap}
        onClose=${() => setSheet(null)}
        onChange=${next => update(d => { d.slots[i] = next; })}
        onMove=${dir => update(d => { const [s] = d.slots.splice(i, 1); d.slots.splice(i + dir, 0, s); })}
        onDelete=${() => { setSheet(null); update(d => { d.slots.splice(i, 1); }); }} />`;
    })()}
  </div>`;
}

const EFFORT = [[null, 'No target'], [{ min: 0, max: 0 }, 'To failure'], [{ min: 1, max: 2 }, '1–2 left'], [{ min: 2, max: 3 }, '2–3 left']];
const effortLabel = r => EFFORT.find(([v]) => v && v.min === r.min && v.max === r.max)?.[1] || `${r.min}–${r.max} left`;
const tKind = t => (t.amrap ? 'max' : t.sec != null ? 'sec' : 'reps');

function SlotSheet({ slot, i, count, exercises, exMap, onChange, onMove, onDelete, onClose }) {
  const [picking, setPicking] = useState(false);
  const [perSet, setPerSet] = useState(() => slot.targets.some(t => JSON.stringify(t) !== JSON.stringify(slot.targets[0])));
  const s = slot;
  const set = patch => onChange({ ...s, ...patch });
  const kind = tKind(s.targets[0] || {});

  const setCount = n => {
    const t = [...s.targets];
    while (t.length < n) t.push({ ...(t[t.length - 1] || { min: 8, max: 12 }) });
    t.length = n;
    set({ targets: t, minSets: Math.min(s.minSets ?? n, n) });
  };
  const setKind = k => {
    const base = k === 'max' ? { amrap: true } : k === 'sec' ? { sec: 30 } : { min: 8, max: 12 };
    set({ targets: s.targets.map(() => ({ ...base })) });
  };
  const editTarget = (idx, patch) => {
    const t = s.targets.map((x, j) => (perSet ? j === idx : true) ? { ...x, ...patch } : x);
    t.forEach(x => { if (x.min != null && x.max != null && x.min > x.max) x.max = x.min; });
    set({ targets: t });
  };

  if (picking) {
    return html`<${ExercisePicker} title="Add an alternative" exercises=${exercises.filter(e => !s.options.includes(e.id))}
      onClose=${() => setPicking(false)} onPick=${id => { setPicking(false); set({ options: [...s.options, id] }); }} />`;
  }

  const targetEditor = (t, idx) => kind === 'reps' ? html`<div class="nums" style="grid-template-columns:1fr 1fr">
      <div><label class="small mute">${perSet ? `Set ${idx + 1} · ` : ''}Min reps</label><${Stepper} value=${t.min} min=${1} max=${100} onChange=${v => editTarget(idx, { min: v })} /></div>
      <div><label class="small mute">Max reps</label><${Stepper} value=${t.max} min=${1} max=${100} onChange=${v => editTarget(idx, { max: v })} /></div>
    </div>`
    : kind === 'sec' ? html`<div><label class="small mute">${perSet ? `Set ${idx + 1} · ` : ''}Seconds</label>
        <${Stepper} value=${t.sec} min=${1} max=${600} step=${5} onChange=${v => editTarget(idx, { sec: v })} /></div>`
    : null;

  return html`<${Sheet} title=${s.options.map(id => exMap[id]?.name).join(' or ')} onClose=${onClose}>
    <div class="field"><label>Exercise${s.options.length > 1 ? 's (first is the default)' : ''}</label>
      <div class="opts">
        ${s.options.map((id, j) => html`<span class=${'opt' + (j === 0 ? ' on' : '')}>
          <button onClick=${() => set({ options: [id, ...s.options.filter(x => x !== id)] })}>${exMap[id]?.name}</button>
          ${s.options.length > 1 && html`<button class="del" aria-label="Remove option" onClick=${() => set({ options: s.options.filter(x => x !== id) })}>×</button>`}
        </span>`)}
        <button class="opt" onClick=${() => setPicking(true)}>+ Or…</button>
      </div></div>
    <div class="field"><label>Sets</label><${Stepper} value=${s.targets.length} min=${1} max=${10} onChange=${setCount} /></div>
    <div class="field"><label>Target</label>
      <div class="opts">${[['reps', 'Rep range'], ['max', 'Max reps'], ['sec', 'Seconds']].map(([k, l]) =>
        html`<button class=${'opt' + (kind === k ? ' on' : '')} onClick=${() => setKind(k)}>${l}</button>`)}</div></div>
    ${kind !== 'max' && html`<div class="field">
      ${(perSet ? s.targets : s.targets.slice(0, 1)).map((t, idx) => html`<div style="margin-bottom:8px">${targetEditor(t, idx)}</div>`)}
      ${s.targets.length > 1 && html`<button class="btn quiet" style="padding:0" onClick=${() => {
        if (perSet) set({ targets: s.targets.map(() => ({ ...s.targets[0] })) });
        setPerSet(!perSet);
      }}>${perSet ? 'Use one target for every set' : 'Set a different target per set'}</button>`}
    </div>`}
    <div class="field"><label>Effort</label>
      <div class="opts">${EFFORT.map(([v, l]) => html`<button class=${'opt' + (JSON.stringify(v) === JSON.stringify(s.rir || null) ? ' on' : '')}
        onClick=${() => set({ rir: v })}>${l}</button>`)}</div></div>
    <div class="actions">
      <button class="btn alt" disabled=${i === 0} onClick=${() => { onMove(-1); onClose(); }}>Move up</button>
      <button class="btn alt" disabled=${i === count - 1} onClick=${() => { onMove(1); onClose(); }}>Move down</button>
    </div>
    <div class="actions"><button class="btn quiet" onClick=${onDelete}>Remove from this day</button>
      <span class="spacer"></span><button class="btn" style="flex:none" onClick=${onClose}>Done</button></div>
  </${Sheet}>`;
}
