// Import from notes: paste → match names → check flagged lines → review → import.
// Nothing is saved until the last step, and the import can be undone from the toast.

import { html, useState, useMemo, toast, fmtDate, setsText, plural } from './ui.js';
import { save, saveMany, remove, uid } from './db.js';
import { localDate, weekStartOf, weekday } from './model.js';
import { parseNotes, parseSets, guessKind, nameKey, nameScore, clearMatch } from './notes-parse.js';
import { useLibrary, fromLibrary } from './library.js';
import { ExercisePicker, defaultTargets } from './workout.js';

const STEPS = ['paste', 'names', 'lines', 'review'];
const titleCase = s => s.replace(/\s+/g, ' ').trim().replace(/^./, c => c.toUpperCase());

export function ImportScreen({ prefs, template, workouts, exercises, back }) {
  const lib = useLibrary();
  const [step, setStep] = useState('paste');
  const [text, setRaw] = useState('');
  const [choice, setChoice] = useState({});   // name key → { type: 'mine', id } | { type: 'lib', entry } | { type: 'new' } | { type: 'skip' }
  const [decided, setDecided] = useState({}); // line id → 'import' | 'skip'
  const [edits, setEdits] = useState({});     // line id → sets typed on the review screen
  const [picking, setPicking] = useState(null);
  const [busy, setBusy] = useState(false);

  const today = localDate();
  const parsed = useMemo(() => parseNotes(text, today), [text]);
  const done = useMemo(() => new Set(workouts.filter(w => w.importKey).map(w => w.importKey)), [workouts]);
  const sessions = parsed.sessions.filter(s => !done.has(s.key));
  const repeats = parsed.sessions.length - sessions.length;

  // one entry per distinct exercise name
  const names = useMemo(() => {
    const m = new Map();
    for (const s of sessions) for (const l of s.lines) {
      const k = nameKey(l.name) || l.name.toLowerCase();
      const g = m.get(k) || { key: k, spellings: new Map(), count: 0 };
      g.count++;
      g.spellings.set(l.name, (g.spellings.get(l.name) || 0) + 1);
      m.set(k, g);
    }
    for (const g of m.values()) {
      g.label = [...g.spellings].sort((a, b) => b[1] - a[1])[0][0];
      const close = exercises.filter(e => clearMatch(g.label, e.name));
      g.exact = exercises.find(e => nameKey(e.name) === g.key) || (close.length === 1 ? close[0] : null);
      g.suggest = g.exact ? [] : [
        ...exercises.map(e => ({ type: 'mine', id: e.id, name: e.name, score: nameScore(g.label, e.name) })),
        ...lib.map(e => ({ type: 'lib', entry: e, name: e.name, score: nameScore(g.label, e.name) - 0.01 })),
      ].filter(x => x.score > 0.25).sort((a, b) => b.score - a.score).slice(0, 3);
    }
    return [...m.values()].sort((a, b) => !!a.exact - !!b.exact || b.count - a.count);
  }, [parsed, done, exercises, lib]);

  const choiceFor = g => choice[g.key] ?? (g.exact ? { type: 'mine', id: g.exact.id } : null);
  const kindFor = g => {
    const c = choiceFor(g);
    if (c?.type === 'mine') return exercises.find(e => e.id === c.id)?.kind || 'weight';
    if (c?.type === 'lib') return c.entry.kind;
    return guessKind(g.label);
  };
  const byKey = useMemo(() => Object.fromEntries(names.map(g => [g.key, g])), [names]);

  // every line, read with the kind of the exercise it's matched to
  const lines = sessions.flatMap(s => s.lines.map(l => {
    const g = byKey[nameKey(l.name) || l.name.toLowerCase()];
    const kind = kindFor(g);
    const r = parseSets(l.data, kind, l.name);
    const issues = [...l.issues, ...r.issues];
    const sets = edits[l.id] || r.sets;
    const skipName = choiceFor(g)?.type === 'skip';
    const decision = skipName ? 'skip' : decided[l.id] || (!issues.length ? 'import' : sets.length ? null : 'skip');
    return { ...l, session: s, g, kind, sets, note: r.note, issues, decision, skipName };
  }));
  const flagged = lines.filter(l => l.issues.length && !l.skipName);
  const open = flagged.filter(l => !l.decision).length;
  const unmatched = names.filter(g => !choiceFor(g)).length;
  const keep = lines.filter(l => l.decision === 'import' && l.sets.length);
  const keepSessions = sessions.filter(s => keep.some(l => l.session === s));

  const pick = (g, c) => setChoice(o => ({ ...o, [g.key]: c }));

  async function run() {
    setBusy(true);
    const importId = uid();
    const made = [];
    const exId = {};
    for (const g of names) {
      const c = choiceFor(g);
      if (!c || c.type === 'skip' || !keep.some(l => l.g === g)) continue;
      if (c.type === 'mine') exId[g.key] = c.id;
      else if (c.type === 'lib') { const e = await fromLibrary(c.entry); exId[g.key] = e.id; }
      else {
        const e = await save('exercises', {
          name: titleCase(g.label), kind: guessKind(g.label), sided: /single|one[\s-]?(arm|leg)/i.test(g.label), step: 5,
          equipment: '', primary: [], secondary: [], source: 'custom', libraryId: null,
        });
        made.push(e); exId[g.key] = e.id;
      }
    }
    const taken = new Set(workouts.filter(w => w.dayId).map(w => `${w.weekStart}|${w.dayId}`));
    const allSets = [];
    const ws = [];
    for (const s of keepSessions) {
      const weekStart = weekStartOf(s.date, prefs.weekStart);
      const day = template?.days.find(d => d.weekday === weekday(s.date) && d.name.toLowerCase() === s.name.toLowerCase());
      const onDay = day && !taken.has(`${weekStart}|${day.id}`);
      if (onDay) taken.add(`${weekStart}|${day.id}`);
      const w = {
        id: uid(), weekStart, date: s.date, dayId: onDay ? day.id : null, templateId: onDay ? template.id : null,
        name: s.name, status: 'done', gym: s.gym, items: [], startedAt: null, finishedAt: null,
        note: s.note, importId, importKey: s.key,
      };
      for (const l of keep.filter(x => x.session === s)) {
        const exerciseId = exId[l.g.key];
        let item = w.items.find(i => i.exerciseId === exerciseId); // "more sets of the line above" joins it
        if (!item) {
          item = { id: uid(), slotId: null, exerciseId, options: [exerciseId], targets: [], minSets: 0, rir: null, note: '' };
          w.items.push(item);
        }
        for (const st of l.sets) {
          item.targets.push(defaultTargets(l.kind)[0]);
          allSets.push({
            workoutId: w.id, itemId: item.id, exerciseId, date: s.date, n: item.targets.length, side: null,
            weight: st.weight, reps: st.reps, sec: st.sec, rir: null, note: [st.note, l.note].filter(Boolean).join('; '),
            approx: !!st.approx, importId,
          });
        }
        item.minSets = item.targets.length;
      }
      ws.push(w);
    }
    await saveMany('workouts', ws);
    const savedSets = await saveMany('sets', allSets);
    setBusy(false);
    back();
    toast(`Imported ${ws.length} workout${ws.length === 1 ? '' : 's'}`, async () => {
      for (const s of savedSets) await remove('sets', s.id);
      for (const w of ws) await remove('workouts', w.id);
      for (const e of made) await remove('exercises', e.id);
    });
  }

  const i = STEPS.indexOf(step);
  const prev = () => (i ? setStep(STEPS[i - 1]) : back());
  const next = () => setStep(STEPS[i + 1]);
  const first = parsed.sessions[0]?.date, last = parsed.sessions[parsed.sessions.length - 1]?.date;

  return html`<div class="screen no-tabs imp">
    <div class="nav"><button class="link" onClick=${prev}>‹ ${i ? 'Back' : 'You'}</button><span class="mute small">${i + 1} of 4</span></div>

    ${step === 'paste' && html`
      <h1 class="title">Import from notes</h1>
      <p class="sub">Copy your workout note from the Notes app and paste it here. Nothing is saved until the last step.</p>
      <textarea class="imp-text" rows="10" placeholder=${'Upper 10/13 - Gym\nIncline bench - (70x8) (70x7)\n…'} value=${text}
        onInput=${e => setRaw(e.target.value)}></textarea>
      <label class="btn quiet imp-file">Or choose a text file
        <input type="file" accept=".txt,text/plain" onChange=${async e => { const f = e.target.files[0]; if (f) setRaw(await f.text()); }} /></label>
      ${text.trim() && html`<div class="list" style="margin-top:14px">
        <div class="li"><span class="t">${parsed.sessions.length ? `${plural(parsed.sessions.length, 'workout')} found` : 'No workouts found'}
          <small>${parsed.sessions.length ? `${fmtDate(first)} – ${fmtDate(last)} · ${parsed.sessions.reduce((t, s) => t + s.lines.length, 0)} exercise lines`
            : 'Each workout needs a heading with a date, like "Upper 10/13 - Gym".'}</small></span></div>
        ${repeats > 0 && html`<div class="li"><span class="t">${repeats} already imported<small>They'll be left out.</small></span></div>`}
        ${parsed.ignored.length > 0 && html`<div class="li"><span class="t">Skipping ${parsed.ignored.length} line${parsed.ignored.length > 1 ? 's' : ''} before the first date
          <small>${parsed.ignored.slice(0, 3).join(' · ')}</small></span></div>`}
      </div>`}
      <div class="actions"><button class="btn" disabled=${!sessions.length} onClick=${next}>Next: match names</button></div>`}

    ${step === 'names' && html`
      <h1 class="title">Match names</h1>
      <p class="sub">Each name from your notes, once. Pick the exercise it means; one choice covers every workout.</p>
      ${unmatched > 0 && html`<div class="actions"><button class="btn alt" onClick=${() => setChoice(o => {
        const n = { ...o }; for (const g of names) if (!choiceFor(g)) n[g.key] = { type: 'new' }; return n;
      })}>Make the other ${unmatched} new exercises</button></div>`}
      ${names.map(g => {
        const c = choiceFor(g);
        const chosen = c?.type === 'mine' ? exercises.find(e => e.id === c.id)?.name : c?.type === 'lib' ? c.entry.name : null;
        return html`<section class=${'card imp-name' + (c ? '' : ' todo')} key=${g.key}>
          <div class="imp-head"><b>${g.label}</b><span class="mute small">${g.count}×</span></div>
          ${g.spellings.size > 1 && html`<p class="mute small">Also written ${[...g.spellings.keys()].filter(x => x !== g.label).slice(0, 3).join(', ')}</p>`}
          <div class="opts">
            ${g.exact && html`<button class=${'opt small' + (c?.type === 'mine' && c.id === g.exact.id ? ' on' : '')}
              onClick=${() => pick(g, { type: 'mine', id: g.exact.id })}>${g.exact.name}</button>`}
            ${g.suggest.map(x => html`<button class=${'opt small' + ((c?.type === 'mine' && c.id === x.id) || (c?.type === 'lib' && c.entry.id === x.entry?.id) ? ' on' : '')}
              onClick=${() => pick(g, x.type === 'mine' ? { type: 'mine', id: x.id } : { type: 'lib', entry: x.entry })}>${x.name}${x.type === 'lib' ? html`<span class="tag">Library</span>` : ''}</button>`)}
            ${chosen && !g.suggest.some(x => x.name === chosen) && chosen !== g.exact?.name && html`<button class="opt small on">${chosen}</button>`}
            <button class=${'opt small' + (c?.type === 'new' ? ' on' : '')} onClick=${() => pick(g, { type: 'new' })}>New: ${titleCase(g.label)}</button>
            <button class="opt small" onClick=${() => setPicking(g)}>Other…</button>
            <button class=${'opt small' + (c?.type === 'skip' ? ' on' : '')} onClick=${() => pick(g, { type: 'skip' })}>Don't import</button>
          </div>
        </section>`;
      })}
      <div class="actions sticky"><button class="btn" disabled=${unmatched > 0} onClick=${next}>${unmatched ? `${unmatched} left to match` : `Next: check ${flagged.length} lines`}</button></div>
      ${picking && html`<${ExercisePicker} title=${`“${picking.label}” is…`} exercises=${exercises}
        onClose=${() => setPicking(null)} onPick=${id => { pick(picking, { type: 'mine', id }); setPicking(null); }} />`}`}

    ${step === 'lines' && html`
      <h1 class="title">Check these lines</h1>
      <p class="sub">The lines that needed a guess. Fix the numbers if they're off, then import or skip each one.</p>
      ${!flagged.length && html`<div class="empty-state"><h2>Nothing to check</h2><p>Every line read cleanly.</p></div>`}
      ${flagged.map(l => html`<${LineCard} key=${l.id} l=${l}
        onDecide=${d => setDecided(o => ({ ...o, [l.id]: d }))}
        onSets=${sets => { setEdits(o => ({ ...o, [l.id]: sets })); setDecided(o => ({ ...o, [l.id]: o[l.id] || null })); }} />`)}
      <div class="actions sticky"><button class="btn" disabled=${open > 0} onClick=${next}>${open ? `${open} left to check` : 'Next: review'}</button></div>`}

    ${step === 'review' && html`
      <h1 class="title">Ready to import</h1>
      <p class="sub">${plural(keepSessions.length, 'workout')} · ${plural(keep.reduce((t, l) => t + l.sets.length, 0), 'set')}${keepSessions.length ? ` · ${fmtDate(keepSessions[0].date)} – ${fmtDate(keepSessions[keepSessions.length - 1].date)}` : ''}
        ${lines.length - keep.length > 0 ? html`<br />${lines.length - keep.length} lines skipped` : ''}</p>
      <div class="list" style="margin-top:14px">
        ${keepSessions.map(s => html`<details class="li imp-sess" key=${s.key}>
          <summary><span class="t">${fmtDate(s.date)} · ${s.name}<small>${[s.gym, `${keep.filter(l => l.session === s).length} exercises`].filter(Boolean).join(' · ')}</small></span></summary>
          ${keep.filter(l => l.session === s).map(l => html`<p class="imp-line"><b>${choiceLabel(choiceFor(l.g), l.g, exercises)}</b>
            <span class="num">${setsText(l.sets, l.kind)}</span></p>`)}
        </details>`)}
      </div>
      <p class="hint" style="margin-top:12px">Rough numbers show with a ~. You can undo the import right after.</p>
      <div class="actions sticky"><button class="btn" disabled=${busy || !keepSessions.length} onClick=${run}>${busy ? 'Importing…' : `Import ${plural(keepSessions.length, 'workout')}`}</button></div>`}
  </div>`;
}

function choiceLabel(c, g, exercises) {
  if (c?.type === 'mine') return exercises.find(e => e.id === c.id)?.name || g.label;
  if (c?.type === 'lib') return c.entry.name;
  return titleCase(g.label);
}

/** One flagged line: what was written, what it was read as (editable), and import / skip. */
function LineCard({ l, onDecide, onSets }) {
  const put = (k, key, v) => onSets(l.sets.map((s, j) => (j === k ? { ...s, [key]: v === '' ? null : +v, approx: key === 'reps' ? false : s.approx } : s)));
  const field = l.kind === 'time' ? [['sec', 'sec']] : l.kind === 'weight' ? [['weight', 'lb'], ['reps', 'reps']]
    : l.kind === 'bodyweight' ? [['weight', '+lb'], ['reps', 'reps']] : [['reps', 'reps']];
  return html`<section class=${'card imp-check' + (l.decision ? '' : ' todo')}>
    <div class="imp-head"><b>${l.name}</b><span class="mute small">${fmtDate(l.session.date)} · ${l.session.name}</span></div>
    <p class="imp-raw">${l.raw}</p>
    <ul class="imp-why">${l.issues.map(x => html`<li>${x}</li>`)}</ul>
    ${l.sets.map((s, k) => html`<div class="imp-set num" key=${k}>
      <span class="mute">${k + 1}</span>
      ${field.map(([key, unit]) => html`<label><input inputmode="decimal" value=${s[key] ?? ''} placeholder="—"
        onChange=${e => put(k, key, e.target.value)} /><span>${key === 'reps' && s.approx ? '~' : ''}${unit}</span></label>`)}
      <button class="mute" aria-label="Remove set" onClick=${() => onSets(l.sets.filter((_, j) => j !== k))}>×</button>
    </div>`)}
    <button class="add-set" onClick=${() => onSets([...l.sets, { ...(l.sets[l.sets.length - 1] || { weight: null, reps: null, sec: null }), approx: false, note: '' }])}>+ Add set</button>
    ${l.note && html`<p class="mute small" style="margin:4px 0 0">Note: ${l.note}</p>`}
    <div class="seg imp-seg">
      <button class=${l.decision === 'import' ? 'on' : ''} disabled=${!l.sets.length} onClick=${() => onDecide('import')}>Looks right</button>
      <button class=${l.decision === 'skip' ? 'on' : ''} onClick=${() => onDecide('skip')}>Skip line</button>
    </div>
  </section>`;
}
