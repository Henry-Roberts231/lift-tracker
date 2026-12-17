// The workout screen: exercise cards, set rows, and the big-number set editor.
import { html, useState, useEffect, useRef, useLive, Sheet, Keypad, Menu, Reveal, Swipe, toast, fmtW, fmtDate, setText, setsText, calm } from './ui.js';
import { db, save, remove, uid, alive } from './db.js';
import { rowsFor, prefill, targetText, localDate } from './model.js';
import { sessionsBefore, cueFor } from './progress.js';
import { MUSCLES, MUSCLE_LABEL, muscleText } from './muscles.js';
import { useLibrary, fromLibrary, findExercises, normName } from './library.js';

const rowKey = r => `${r.itemId}:${r.n}:${r.side || ''}`;
const sameRow = r => s => s.itemId === r.itemId && s.n === r.n && (s.side || null) === (r.side || null);

export const KINDS = [
  ['weight', 'Weight × reps'], ['bodyweight', 'Bodyweight'], ['time', 'Timed hold'], ['reps', 'Reps only'],
];

export function defaultTargets(kind) {
  const t = kind === 'time' ? { sec: 30 } : kind === 'reps' ? { min: 5, max: 5 }
    : kind === 'bodyweight' ? { amrap: true } : { min: 8, max: 12 };
  return [t, { ...t }, { ...t }];
}

const lastSummary = (last, ex) => (last.length ? `Last ${setsText(last, ex.kind)}` : '');

function rowTarget(t) {
  if (!t) return '';
  if (t.amrap) return 'max reps';
  if (t.sec != null) return `${t.sec} sec`;
  return t.min === t.max ? `${t.min} reps` : `${t.min}–${t.max} reps`;
}

/**
 * w:      stored workout, or a preview (id = null) that is saved on the first change
 * ensure: () => Promise<stored workout>
 */
export function WorkoutView({ w, ensure, exMap, exercises, gyms }) {
  const loaded = useLive(() => w.id
    ? db.sets.where('workoutId').equals(w.id).toArray().then(r => r.filter(alive)) : Promise.resolve([]), [w.id], null);
  const logged = loaded || [];
  const done = w.status === 'done';
  const exKey = w.items.map(i => i.exerciseId).join(',');
  const hist = useLive(async () => {
    const out = {};
    for (const id of new Set(w.items.map(i => i.exerciseId))) out[id] = await sessionsBefore(id, w.date || localDate(), w.id);
    return out;
  }, [exKey, w.date, w.id], {});
  const lasts = Object.fromEntries(Object.entries(hist).map(([id, ss]) => [id, ss[0] || []]));
  // Cues are for what's next: not shown on a finished workout.
  const cues = w.status === 'done' ? {} : Object.fromEntries(w.items.map(it => [it.id, cueFor(it, exMap[it.exerciseId], hist[it.exerciseId] || [])]));
  const [picked, setPicked] = useState(null);
  const [sheet, setSheet] = useState(null);

  // Exercises open as cards in the order you tap them; the rest wait in a short list.
  // An exercise with logged sets is always a card (e.g. workouts from before this, or imported).
  // A finished workout shows only what was done, plus anything opened here to add a forgotten lift.
  const [reopened, setReopened] = useState([]);
  const order = (w.order || []).filter(id => w.items.some(i => i.id === id));
  const hasSets = it => logged.some(s => s.itemId === it.id);
  const shown = [
    ...w.items.filter(it => !order.includes(it.id) && hasSets(it)),
    ...order.map(id => w.items.find(i => i.id === id)),
  ].filter(it => !done || hasSets(it) || reopened.includes(it.id));
  const waiting = loaded ? w.items.filter(it => !shown.includes(it)) : [];
  const [focus, setFocus] = useState(null); // item to scroll to after it opens
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(`item-${focus}`);
    if (!el) return;
    setFocus(null);
    // Wait for the set that was open above to fold shut, or the page moves under the scroll.
    // (No cleanup: clearing focus re-renders, which would cancel it.)
    setTimeout(() => el.isConnected && el.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }), calm() ? 0 : 280);
  });

  const rows = shown.flatMap(it => rowsFor(it, exMap[it.exerciseId], logged).map(r => ({ ...r, itemId: it.id }))
    .filter(r => !done || !hasSets(it) || logged.some(sameRow(r)))); // finished: no grey sets that weren't done
  // The set that opens by itself: the next one in the exercise you started last.
  const lastStarted = shown[shown.length - 1];
  const firstOpen = w.status === 'done' || !lastStarted ? null : rows.find(r => r.itemId === lastStarted.id && !logged.find(sameRow(r)));
  const activeKey = picked || (firstOpen && rowKey(firstOpen));

  const current = async () => (w.id ? db.workouts.get(w.id) : ensure());
  async function updateW(fn) {
    const cur = await current();
    return save('workouts', fn(structuredClone(cur)));
  }

  async function logSet(row, item, vals) {
    let cur = await current();
    if (cur.status === 'planned' || cur.status === 'skipped') {
      cur = await save('workouts', {
        ...cur, status: 'active', startedAt: Date.now(), date: cur.date || localDate(), gym: cur.gym || gyms[0] || '',
      });
    }
    const existing = logged.find(sameRow(row));
    await save('sets', {
      ...(existing || {}), workoutId: cur.id, itemId: item.id, exerciseId: item.exerciseId,
      date: cur.date, n: row.n, side: row.side || null, approx: false, ...vals,
    });
    setPicked(null);
  }

  function quick(row, item) {
    const s = logged.find(sameRow(row));
    if (s) {
      remove('sets', s.id);
      toast(`Set ${row.n}${row.side ? ' ' + row.side : ''} unchecked`, () => save('sets', { ...s, deleted: 0 }));
      return;
    }
    const ex = exMap[item.exerciseId];
    const pre = prefill(row, item, logged, lasts[item.exerciseId] || [], cues[item.id]);
    // Nothing sensible to pre-fill → open the editor instead of logging blanks.
    const missing = ex.kind === 'time' ? pre.sec == null
      : pre.reps == null || (ex.kind === 'weight' && pre.weight == null);
    if (missing) { setPicked(rowKey(row)); return; }
    logSet(row, item, { weight: pre.weight, reps: pre.reps, sec: pre.sec, rir: null, note: '' });
  }

  async function removeRow(item, n) {
    const mine = logged.filter(s => s.itemId === item.id);
    await updateW(c => {
      const it = c.items.find(i => i.id === item.id);
      if (n <= it.targets.length) it.targets.splice(n - 1, 1);
      it.minSets = Math.min(it.minSets ?? it.targets.length, it.targets.length);
      return c;
    });
    for (const s of mine.filter(s => s.n === n)) await remove('sets', s.id);
    for (const s of mine.filter(s => s.n > n)) await save('sets', { ...s, n: s.n - 1 });
    setPicked(null);
  }

  const addSet = item => updateW(c => {
    const it = c.items.find(i => i.id === item.id);
    const t = it.targets[it.targets.length - 1] || defaultTargets(exMap[it.exerciseId]?.kind)[0];
    it.targets.push({ ...t });
    return c;
  });

  async function removeItem(item) {
    const idx = w.items.findIndex(i => i.id === item.id);
    const mine = logged.filter(s => s.itemId === item.id);
    await updateW(c => ({ ...c, items: c.items.filter(i => i.id !== item.id) }));
    for (const s of mine) await remove('sets', s.id);
    toast(`Removed ${exMap[item.exerciseId]?.name}`, async () => {
      await updateW(c => { c.items.splice(idx, 0, item); return c; });
      for (const s of mine) await save('sets', { ...s, deleted: 0 });
    });
  }

  async function start(item) {
    if (done) setReopened(r => [...r, item.id]);
    await updateW(c => ({ ...c, order: [...(c.order || []).filter(id => id !== item.id), item.id] }));
    setPicked(null); // its first set opens, as the first open set on the page
    setFocus(item.id);
  }
  const unstart = item => updateW(c => ({ ...c, order: (c.order || []).filter(id => id !== item.id) }));

  async function swap(item, exId) {
    await updateW(c => { c.items.find(i => i.id === item.id).exerciseId = exId; return c; });
    for (const s of logged.filter(s => s.itemId === item.id)) await save('sets', { ...s, exerciseId: exId });
  }

  async function addItem(exId) {
    const ex = await db.exercises.get(exId); // may have just been added from the library
    const id = uid();
    await updateW(c => {
      c.items.push({
        id, slotId: null, exerciseId: exId, options: [exId],
        targets: defaultTargets(ex?.kind), minSets: 3, rir: null, note: '',
      });
      c.order = [...(c.order || []), id];
      return c;
    });
    if (done) setReopened(r => [...r, id]);
    setPicked(null);
    setFocus(id);
  }

  const finish = () => updateW(c => ({ ...c, status: 'done', finishedAt: Date.now() }));

  const doneSets = logged.length;
  const mins = w.startedAt ? Math.round(((w.finishedAt || Date.now()) - w.startedAt) / 60000) : 0;

  return html`
    <div class="meta">
      ${(w.gym || !done) && html`<button class=${'pill' + (w.gym ? '' : ' ghost')} onClick=${() => setSheet({ type: 'gym' })}>${w.gym || 'Add gym'}</button>`}
      <span class="spacer"></span>
      <span class="mute small">${[w.date && fmtDate(w.date), done && `Done${mins ? ` · ${mins} min` : ''}`].filter(Boolean).join(' · ')}</span>
    </div>

    ${!w.items.length && html`<div class="empty-state"><h2>No exercises yet</h2><p>Add one to start logging.</p></div>`}

    ${shown.map(item => {
      const ex = exMap[item.exerciseId] || { name: 'Unknown exercise', kind: 'weight' };
      const last = lasts[item.exerciseId] || [];
      const itemRows = rows.filter(r => r.itemId === item.id);
      const sub = [targetText(item), ex.sided && 'L then R'].filter(Boolean).join(' · ');
      const lastLine = lastSummary(last, ex);
      const cue = cues[item.id];
      return html`<section class="card" key=${item.id} id=${`item-${item.id}`}>
        <div class="card-head">
          <button class="name" style="flex:1" onClick=${() => setSheet({ type: 'swap', item })}>${ex.name}<small class="num">${sub}</small>${lastLine && html`<small class="num">${lastLine}</small>`}</button>
          <button class="more" aria-label="Exercise options" onClick=${() => setSheet({ type: 'item', item })}>•••</button>
        </div>
        ${cue && html`<p class=${'cue ' + cue.type}><b>${cue.title}</b><span>${cue.why}</span></p>`}
        ${itemRows.map(row => {
          const s = logged.find(sameRow(row));
          const key = rowKey(row);
          return html`<${SetRow} key=${key} row=${row} item=${item} ex=${ex} set=${s} open=${key === activeKey}
            pre=${prefill(row, item, logged, last, cue)} lastSet=${last.find(x => x.n === row.n && (x.side || null) === (row.side || null))}
            onToggle=${() => setPicked(key === activeKey ? 'none' : key)} onQuick=${() => quick(row, item)}
            onLog=${v => logSet(row, item, v)} onRemove=${() => removeRow(item, row.n)} />`;
        })}
        <button class="add-set" onClick=${() => addSet(item)}>+ Add set</button>
      </section>`;
    })}

    ${waiting.length > 0 && html`
      <div class="section">${done ? 'Not done' : shown.length ? 'Still to do' : 'Tap what you start first'}</div>
      <div class=${'list up-next' + (done ? ' quiet' : '')}>${waiting.map(item => {
        const ex = exMap[item.exerciseId] || { name: 'Unknown exercise', kind: 'weight' };
        return html`<button class="li" key=${item.id} onClick=${() => start(item)}>
          <span class="t">${ex.name}</span><span class="go">${done ? 'Log' : 'Start'}</span></button>`;
      })}</div>`}

    <div class="actions"><button class="btn alt" onClick=${() => setSheet({ type: 'add' })}>+ Add exercise</button></div>
    ${w.status === 'active' && html`<div class="actions"><button class="btn" onClick=${finish}>Finish workout · ${doneSets} sets</button></div>`}

    ${sheet?.type === 'gym' && html`<${GymSheet} value=${w.gym} gyms=${gyms} onClose=${() => setSheet(null)}
      onPick=${g => { setSheet(null); updateW(c => ({ ...c, gym: g })); }} />`}
    ${sheet?.type === 'swap' && html`<${ExercisePicker} title="Swap exercise" exercises=${exercises}
      exclude=${sheet.item.exerciseId} first=${sheet.item.options.filter(id => id !== sheet.item.exerciseId)} firstLabel="Options for this slot"
      onClose=${() => setSheet(null)} onPick=${id => { setSheet(null); swap(sheet.item, id); }} />`}
    ${sheet?.type === 'add' && html`<${ExercisePicker} title="Add exercise" exercises=${exercises}
      onClose=${() => setSheet(null)} onPick=${id => { setSheet(null); addItem(id); }} />`}
    ${sheet?.type === 'item' && html`<${Menu} title=${exMap[sheet.item.exerciseId]?.name} onClose=${() => setSheet(null)} items=${[
      { label: 'Swap exercise', hint: 'For this workout only', onClick: () => setSheet({ type: 'swap', item: sheet.item }) },
      ...(hasSets(sheet.item) ? [] : [{ label: 'Not yet', hint: 'Back to the list', onClick: () => unstart(sheet.item) }]),
      { label: 'Add a set', onClick: () => addSet(sheet.item) },
      { label: 'Remove from this workout', hint: 'Your split stays the same', onClick: () => removeItem(sheet.item) },
    ]} />`}
  `;
}

function rowText(s, ex) {
  const k = ex.kind;
  const r = s.reps == null ? '—' : `${s.approx ? '~' : ''}${s.reps}`;
  if (k === 'time') return html`<b>${s.sec ?? '—'}</b> <em>sec</em>`;
  if (k === 'reps') return html`<b>${r}</b> <em>reps</em>`;
  if (k === 'bodyweight') return html`${s.weight ? html`<em>+</em><b>${fmtW(s.weight)}</b> <em>lb</em>` : html`<b>BW</b>`} × <b>${r}</b>`;
  return html`<b>${fmtW(s.weight)}</b> <em>lb</em> × <b>${r}</b>`;
}

const RIR = [0, 1, 2, 3, 4];

/**
 * One set: the row, and under it the big-number editor when open.
 * Tapping the row again closes the editor; swiping the row left reveals Remove.
 */
function SetRow({ row, item, ex, set, pre, lastSet, open, onToggle, onQuick, onLog, onRemove }) {
  const [live, setLive] = useState(null); // the editor's values while it is open
  const shown = (open && live) || set || pre;
  const check = () => (open && live && !set ? onLog(live) : onQuick());
  return html`<${Swipe} label="Remove" disabled=${open} onAction=${onRemove}>
    <div class=${'row num' + (set ? '' : ' todo') + (open ? ' open' : '')}>
      <span class="i">${row.n}${row.side ? html`<small> ${row.side}</small>` : ''}</span>
      <button class="v" style="text-align:left;min-height:48px" aria-expanded=${open} onClick=${onToggle}>${rowText(shown, ex)}</button>
      <span class="x">${set?.rir != null ? `${set.rir === 4 ? '4+' : set.rir} left` : ''}${set?.note ? ' ✎' : ''}</span>
      <button class=${'check' + (set ? ' on' : '')} aria-label=${set ? 'Uncheck set' : open ? 'Log set' : 'Log set as shown'} onClick=${check}></button>
    </div>
    <${Reveal} open=${open}>
      <${SetEditor} row=${row} ex=${ex} set=${set} pre=${pre} lastSet=${lastSet} onLive=${setLive} onLog=${onLog} onRemove=${onRemove} />
    </${Reveal}>
  </${Swipe}>`;
}

function SetEditor({ row, ex, set, pre, lastSet, onLive, onLog, onRemove }) {
  const init = set || pre;
  const [v, setV] = useState({ weight: init.weight, reps: init.reps, sec: init.sec, rir: set?.rir ?? null, note: set?.note || '' });
  const [kp, setKp] = useState(null);
  const [noteOpen, setNoteOpen] = useState(!!v.note);
  // Last time's numbers can arrive after this opens (right after the app starts):
  // follow them until you change something yourself.
  const touched = useRef(false);
  useEffect(() => {
    if (!set && !touched.current) setV(o => ({ ...o, weight: pre.weight, reps: pre.reps, sec: pre.sec }));
  }, [pre.weight, pre.reps, pre.sec]);
  useEffect(() => { onLive(v); }, [v]);
  useEffect(() => () => onLive(null), []);
  const step = ex.step || 5;
  const put = (k, val) => { touched.current = true; setV(o => ({ ...o, [k]: val })); };
  const fields = ex.kind === 'time' ? [['sec', 'sec', 1, 'Seconds']]
    : ex.kind === 'reps' ? [['reps', 'reps', 1, 'Reps']]
    : [['weight', ex.kind === 'bodyweight' ? '+ lb' : 'lb', step, ex.kind === 'bodyweight' ? 'Added weight' : 'Weight'], ['reps', 'reps', 1, 'Reps']];
  const show = (k, val) => k === 'weight' && ex.kind === 'bodyweight' && !val ? 'BW' : val == null ? '—' : k === 'weight' ? fmtW(val) : val;
  const label = `Set ${row.n}${row.side ? (row.side === 'L' ? ' · Left' : ' · Right') : ''}`;

  return html`<div class="editor">
    <div class="top num"><span>${rowTarget(row.target)}</span><span>${lastSet && `Last ${setText(lastSet, ex.kind)}`}</span></div>
    <div class="nums">
      ${fields.map(([k, unit, st, name]) => html`<div class="numbox" key=${k}>
        <button class=${'big num' + (v[k] == null ? ' empty' : '')} aria-label=${`${name}: ${show(k, v[k])}. Tap to type.`}
          onClick=${() => setKp({ k, unit, name })}>${show(k, v[k])}<small>${unit}</small></button>
        <div class="pm">
          <button aria-label=${`Less ${name}`} onClick=${() => put(k, Math.max(0, +((v[k] ?? 0) - st).toFixed(2)))}>−</button>
          <button aria-label=${`More ${name}`} onClick=${() => put(k, +((v[k] ?? 0) + st).toFixed(2))}>+</button>
        </div>
      </div>`)}
    </div>
    ${(ex.kind === 'weight' || ex.kind === 'bodyweight') && html`<div class="seg">
      <span>Reps left</span>
      ${RIR.map(r => html`<button class=${v.rir === r ? 'on' : ''} aria-pressed=${v.rir === r}
        onClick=${() => put('rir', v.rir === r ? null : r)}>${r === 4 ? '4+' : r}</button>`)}
    </div>`}
    ${noteOpen && html`<textarea class="note-in" rows="2" placeholder="Note" value=${v.note} onInput=${e => put('note', e.target.value)}></textarea>`}
    <div class="actions">
      <button class="btn" onClick=${() => onLog(v)}>${set ? 'Save' : `Log ${label.toLowerCase().replace(' · ', ' ')}`}</button>
    </div>
    <div class="actions" style="margin-top:4px">
      ${!noteOpen && html`<button class="btn quiet" onClick=${() => setNoteOpen(true)}>Note</button>`}
      <span class="spacer"></span>
      <button class="btn quiet" onClick=${onRemove}>Remove set</button>
    </div>
    ${kp && html`<${Keypad} label=${kp.name} unit=${kp.unit} value=${v[kp.k]} decimals=${kp.k === 'weight'}
      onClose=${() => setKp(null)} onDone=${val => { put(kp.k, val); setKp(null); }} />`}
  </div>`;
}

function GymSheet({ value, gyms, onPick, onClose }) {
  const [q, setQ] = useState(value || '');
  return html`<${Sheet} title="Gym" onClose=${onClose}>
    <input placeholder="Type a gym name" value=${q} onInput=${e => setQ(e.target.value)}
      onKeyDown=${e => e.key === 'Enter' && onPick(q.trim())} />
    ${gyms.length > 0 && html`<div class="section">Recent</div>
      <div class="list">${gyms.map(g => html`<button class=${'li' + (g === value ? ' on' : '')} onClick=${() => onPick(g)}><span class="t">${g}</span></button>`)}</div>`}
    <div class="actions">
      ${value && html`<button class="btn alt" onClick=${() => onPick('')}>Clear</button>`}
      <button class="btn" onClick=${() => onPick(q.trim())}>Done</button>
    </div>
  </${Sheet}>`;
}

/** Horizontal row of filter chips. options: [[value, label]] */
export function FilterRow({ options, value, onChange, all = 'All' }) {
  return html`<div class="filters">
    <button class=${'opt' + (value == null ? ' on' : '')} onClick=${() => onChange(null)}>${all}</button>
    ${options.map(([v, l]) => html`<button key=${v} class=${'opt' + (value === v ? ' on' : '')} onClick=${() => onChange(value === v ? null : v)}>${l}</button>`)}
  </div>`;
}

const MUSCLE_FILTERS = MUSCLES.filter(m => m[2]).map(([id, l]) => [id, l]);
const muscleLine = muscleText;

export function ExercisePicker({ title, exercises, first = [], firstLabel, exclude, onPick, onClose }) {
  const lib = useLibrary();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState(null);
  const [creating, setCreating] = useState(false);
  const ql = q.trim();
  const searching = ql || muscle;
  const top = first.map(id => exercises.find(e => e.id === id)).filter(Boolean);
  // The suggestions at the top are only listed apart while not searching; a search covers them too.
  const mine = findExercises(exercises.filter(e => e.id !== exclude && (searching || !first.includes(e.id))), ql, muscle);
  const have = new Set(exercises.flatMap(e => [e.libraryId, normName(e.name)]));
  const libHits = searching ? findExercises(lib.filter(e => !have.has(e.id) && !have.has(normName(e.name))), ql, muscle).slice(0, 40) : [];
  const exact = exercises.some(e => normName(e.name) === normName(ql));
  if (creating) {
    return html`<${Sheet} title="New exercise" onClose=${onClose}>
      <${ExerciseForm} initial=${{ name: q.trim(), primary: muscle ? [muscle] : [] }} onCancel=${() => setCreating(false)}
        onSave=${async e => onPick((await save('exercises', e)).id)} />
    </${Sheet}>`;
  }
  const item = (e, onClick) => html`<button class="li" key=${e.id} onClick=${onClick}><span class="t">${e.name}${muscleLine(e) && html`<small>${muscleLine(e)}</small>`}</span></button>`;
  return html`<${Sheet} title=${title} onClose=${onClose}>
    <input placeholder="Search exercises" value=${q} onInput=${e => setQ(e.target.value)} />
    <${FilterRow} options=${MUSCLE_FILTERS} value=${muscle} onChange=${setMuscle} all="All muscles" />
    ${!searching && top.length > 0 && html`<div class="section">${firstLabel}</div>
      <div class="list">${top.map(e => item(e, () => onPick(e.id)))}</div>`}
    <div class="section">Your exercises</div>
    <div class="list">
      ${mine.map(e => item(e, () => onPick(e.id)))}
      ${!mine.length && html`<div class="li"><span class="t mute">No matches</span></div>`}
    </div>
    ${libHits.length > 0 && html`<div class="section">Library</div>
      <div class="list">${libHits.map(e => item(e, async () => onPick((await fromLibrary(e)).id)))}</div>`}
    ${ql && !exact && html`<div class="list" style="margin-top:12px"><button class="li" onClick=${() => setCreating(true)}>
      <span class="t">Create “${q.trim()}”<small>New exercise</small></span></button></div>`}
    ${!searching && html`<p class="hint" style="margin-top:14px">Search or pick a muscle to browse ${lib.length || 'the'} library exercises.</p>`}
  </${Sheet}>`;
}

function MusclePicker({ value, other, onChange }) {
  return html`<div class="opts">${MUSCLES.map(([id, l]) => html`<button key=${id}
    class=${'opt small' + (value.includes(id) ? ' on' : '')} disabled=${other.includes(id)}
    onClick=${() => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id])}>${l}</button>`)}</div>`;
}

export function ExerciseForm({ initial, onSave, onCancel }) {
  const [e, setE] = useState({ kind: 'weight', sided: false, step: 5, equipment: '', primary: [], secondary: [], source: 'custom', libraryId: null, ...initial });
  const put = (k, v) => setE(o => ({ ...o, [k]: v }));
  return html`
    <div class="field"><label>Name</label><input value=${e.name} onInput=${x => put('name', x.target.value)} placeholder="e.g. Hack squat" /></div>
    <div class="field"><label>How it's logged</label>
      <div class="opts">${KINDS.map(([k, l]) => html`<button class=${'opt' + (e.kind === k ? ' on' : '')} onClick=${() => put('kind', k)}>${l}</button>`)}</div></div>
    <div class="field"><label>Sides</label>
      <div class="opts">
        <button class=${'opt' + (!e.sided ? ' on' : '')} onClick=${() => put('sided', false)}>Both at once</button>
        <button class=${'opt' + (e.sided ? ' on' : '')} onClick=${() => put('sided', true)}>One side at a time (L then R)</button>
      </div></div>
    ${e.kind === 'weight' && html`<div class="field"><label>Smallest weight jump</label>
      <div class="opts">${[2.5, 5, 10].map(s => html`<button class=${'opt' + (e.step === s ? ' on' : '')} onClick=${() => put('step', s)}>${s} lb</button>`)}</div></div>`}
    <div class="field"><label>Main muscles (count as 1 set)</label>
      <${MusclePicker} value=${e.primary || []} other=${e.secondary || []} onChange=${v => put('primary', v)} /></div>
    <div class="field"><label>Also works (count as ½ set)</label>
      <${MusclePicker} value=${e.secondary || []} other=${e.primary || []} onChange=${v => put('secondary', v)} /></div>
    <div class="actions sticky">
      <button class="btn alt" onClick=${onCancel}>Cancel</button>
      <button class="btn" disabled=${!e.name?.trim()} onClick=${() => onSave({ ...e, name: e.name.trim() })}>Save</button>
    </div>`;
}
