// Today: week strip (drag a day to move it), then the selected day's workout.
import { html, useState, Sheet, Menu, toast, WD, WD1, fmtDate } from './ui.js';
import { db, save, remove, alive } from './db.js';
import {
  weekStartOf, addDays, localDate, weekday, weekSchedule, previewWorkout, materialize,
  moveDay, setSkipped, moveWorkout, lastPicksFrom,
} from './model.js';
import { WorkoutView } from './workout.js';

const keyOf = e => e.dayId || e.workoutId;

export function Today({ prefs, template, workouts, exercises, exMap, gyms, go }) {
  const today = localDate();
  const [sel, setSel] = useState(today);
  const [selKey, setSelKey] = useState(null);
  const [drag, setDrag] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [settle, setSettle] = useState(null); // { key, date } of a chip that just moved, so it eases in

  const ws = weekStartOf(sel, prefs.weekStart);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const sched = weekSchedule(template, workouts, ws);
  const lastPicks = lastPicksFrom(workouts);
  const onDate = sched.filter(e => e.date === sel);
  const entry = onDate.find(e => keyOf(e) === selKey) || onDate.find(e => e.status !== 'skipped') || onDate[0];
  const unscheduled = sched.filter(e => !e.date);

  const pick = en => { if (en.date) setSel(en.date); setSelKey(keyOf(en)); };

  async function doMove(en, date) {
    const from = en.date;
    const name = en.name;
    setSettle({ key: keyOf(en), date });
    setTimeout(() => setSettle(null), 600);
    if (en.dayId) await moveDay(template, ws, en.dayId, date);
    else await moveWorkout(workouts.find(w => w.id === en.workoutId), date);
    setSel(date); setSelKey(keyOf(en));
    toast(`${name} moved to ${WD[weekday(date)]}`, async () => {
      if (en.dayId) await moveDay(template, ws, en.dayId, from);
      else await moveWorkout(await db.workouts.get(en.workoutId), from);
      if (from) setSel(from);
    });
  }

  function chipDown(e, en) {
    const el = e.currentTarget;
    const start = { x: e.clientX, y: e.clientY };
    let moved = false;
    try { el.setPointerCapture(e.pointerId); } catch {}
    const overAt = ev => document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-date]')?.dataset.date || null;
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return;
      moved = true;
      setDrag({ en, x: ev.clientX, y: ev.clientY, over: overAt(ev) });
    };
    const up = ev => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setDrag(null);
      if (!moved) { pick(en); return; }
      const over = ev.type === 'pointerup' ? overAt(ev) : null;
      if (over && over !== en.date) doMove(en, over);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  const chipClass = en => 'chip ' + (en.status === 'done' ? 'done' : en.status === 'skipped' ? 'skipped' : '')
    + (drag && keyOf(drag.en) === keyOf(en) ? ' lifted' : '')
    + (settle && settle.key === keyOf(en) && settle.date === en.date ? ' settle' : '');
  const chip = en => html`<span key=${keyOf(en)} class=${chipClass(en)}
    role="button" aria-label=${`${en.name}, drag to move`} onPointerDown=${e => chipDown(e, en)} onClick=${e => e.stopPropagation()}>${en.name}</span>`;

  // ── selected day ──
  const stored = entry?.workoutId ? workouts.find(w => w.id === entry.workoutId) : null;
  const w = stored || (entry?.dayId ? previewWorkout(template, ws, entry.dayId, lastPicks) : null);
  const ensure = () => materialize(template, ws, entry.dayId, lastPicks);

  async function skip(on) {
    await setSkipped(template, ws, entry.dayId, on);
    if (on) toast(`${entry.name} skipped this week`, () => setSkipped(template, ws, entry.dayId, false));
  }

  async function deleteExtra() {
    const rec = await db.workouts.get(entry.workoutId);
    const sets = (await db.sets.where('workoutId').equals(rec.id).toArray()).filter(alive);
    await remove('workouts', rec.id);
    for (const s of sets) await remove('sets', s.id);
    toast('Workout deleted', async () => {
      await save('workouts', { ...rec, deleted: 0 });
      for (const s of sets) await save('sets', { ...s, deleted: 0 });
    });
  }

  async function emptyWorkout() {
    const rec = await save('workouts', { weekStart: ws, dayId: null, templateId: null, name: 'Workout', date: sel, status: 'planned', gym: '', items: [] });
    setSelKey(rec.id);
  }

  const others = sched.filter(e => e.date !== sel && e.dayId && e.status === 'planned');
  const range = `${fmtDate(dates[0], { month: 'short', day: 'numeric' })} – ${fmtDate(dates[6], { month: 'short', day: 'numeric' })}`;
  const thisWeek = weekStartOf(today, prefs.weekStart) === ws;

  return html`<div class="screen">
    <div class="nav">
      <button class="link" aria-label="Previous week" onClick=${() => { setSel(addDays(sel, -7)); setSelKey(null); }}>‹</button>
      <button class="strong" onClick=${() => { setSel(today); setSelKey(null); }}>${thisWeek ? range : `${range} · Today`}</button>
      <button class="link" aria-label="Next week" onClick=${() => { setSel(addDays(sel, 7)); setSelKey(null); }}>›</button>
    </div>

    <div class="week">
      ${dates.map(d => html`<div key=${d} data-date=${d}
          class=${'wd' + (d === sel ? ' sel' : '') + (d === today ? ' today' : '') + (drag?.over === d ? ' drop' : '')}
          onClick=${() => { setSel(d); setSelKey(null); }}>
        <span class="l">${WD1[weekday(d)]}</span>
        <span class="d num">${+d.slice(8)}</span>
        <div class="chips">${sched.filter(e => e.date === d).map(chip)}</div>
      </div>`)}
    </div>
    ${unscheduled.length > 0 && html`<div class="meta" style="margin:6px 0 0"><span class="mute small">Unscheduled</span>
      ${unscheduled.map(chip)}</div>`}
    ${!workouts.length && template.days.length > 0 && html`<p class="hint">Drag a day to move it</p>`}

    <div class="day-in" key=${sel}>
    ${!template.days.length ? html`<div class="empty-state">
        <h2>Your week is empty</h2><p>Add the days you train and what you do on each.</p>
        <div class="actions"><button class="btn" onClick=${() => go({ type: 'split' })}>Set up my split</button></div>
      </div>`
    : !entry ? html`
        <h1 class="title">${sel === today ? 'Rest day' : 'Nothing planned'}</h1>
        <p class="sub">${fmtDate(sel, { weekday: 'long', month: 'short', day: 'numeric' })}</p>
        ${others.length > 0 && html`<div class="section">Do one here instead</div>
          <div class="list">${others.map(e => html`<button class="li" onClick=${() => doMove(e, sel)}>
            <span class="t">${e.name}<small>${e.date ? `Planned ${WD[weekday(e.date)]}` : 'Unscheduled'}</small></span><span class="chev"></span></button>`)}</div>`}
        <div class="actions"><button class="btn alt" onClick=${emptyWorkout}>Empty workout</button></div>`
    : html`
        ${onDate.length > 1 && html`<div class="opts" style="margin-top:8px">${onDate.map(e =>
          html`<button class=${'opt' + (e === entry ? ' on' : '')} onClick=${() => setSelKey(keyOf(e))}>${e.name}</button>`)}</div>`}
        <div class="nav" style="margin-top:4px">
          <h1 class="title">${entry.name}</h1>
          <button class="link" aria-label="Day options" style="font-size:20px;letter-spacing:1px" onClick=${() => setSheet('menu')}>•••</button>
        </div>
        ${entry.status === 'skipped'
          ? html`<p class="sub">Skipped this week.</p>
              <div class="actions"><button class="btn alt" onClick=${() => skip(false)}>Unskip</button></div>`
          : html`<${WorkoutView} key=${keyOf(entry) + ws} w=${w} ensure=${ensure} exMap=${exMap} exercises=${exercises} gyms=${gyms} />`}
      `}
    </div>

    ${drag && html`<span class="chip ghost" style=${`left:${drag.x}px;top:${drag.y}px`}>${drag.en.name}</span>`}

    ${sheet === 'menu' && entry && html`<${Menu} title=${entry.name} onClose=${() => setSheet(null)} items=${[
      { label: 'Move to another day', hint: 'This week only. You can also drag it in the strip.', onClick: () => setSheet('move') },
      entry.dayId && entry.status !== 'skipped' && { label: 'Skip this week', onClick: () => skip(true) },
      entry.dayId && entry.status === 'skipped' && { label: 'Unskip', onClick: () => skip(false) },
      !entry.dayId && { label: 'Delete workout', onClick: deleteExtra },
      entry.dayId && { label: 'Edit this day in my split', hint: 'Changes every week', onClick: () => go({ type: 'day', dayId: entry.dayId }) },
    ]} />`}
    ${sheet === 'move' && entry && html`<${Sheet} title=${`Move ${entry.name} to`} onClose=${() => setSheet(null)}>
      <div class="list">${dates.map(d => html`<button class=${'li' + (d === entry.date ? ' on' : '')} disabled=${d === entry.date}
        onClick=${() => { setSheet(null); doMove(entry, d); }}>
        <span class="t">${fmtDate(d, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
        <span class="r">${sched.filter(e => e.date === d).map(e => e.name).join(', ')}</span></button>`)}</div>
    </${Sheet}>`}
  </div>`;
}
