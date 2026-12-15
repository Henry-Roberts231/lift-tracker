// App root: loads data, shows first run or the tabs, and a simple screen stack.
import { html, render, useState, useEffect, useLive, Toaster, Icons } from './ui.js';
import { db, getPrefs, alive } from './db.js';
import { Today } from './today.js';
import { Welcome, SplitScreen, DayScreen } from './split.js';
import { History, WorkoutScreen, Exercises, ExerciseScreen, You } from './screens.js';

const TABS = [['today', 'Today'], ['history', 'History'], ['exercises', 'Exercises'], ['you', 'You']];

function App() {
  const prefs = useLive(() => getPrefs(), [], null);
  const template = useLive(() => (prefs?.activeTemplateId ? db.templates.get(prefs.activeTemplateId) : Promise.resolve(null)), [prefs?.activeTemplateId], null);
  const allEx = useLive(() => db.exercises.toArray(), [], []);
  const workouts = useLive(() => db.workouts.toArray().then(r => r.filter(alive)), [], []);
  const [tab, setTab] = useState('today');
  const [stack, setStack] = useState([]);

  useEffect(() => { scrollTo(0, 0); }, [tab, stack.length]);

  if (!prefs) return null;
  if (!prefs.activeTemplateId) return html`<${Welcome} onDone=${s => s && setStack([s])} />`;
  if (!template) return null;

  const exercises = allEx.filter(alive);
  const exMap = Object.fromEntries(allEx.map(e => [e.id, e])); // includes deleted, so old workouts still show names
  const gyms = [...new Set(workouts.filter(w => w.gym).sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0)).map(w => w.gym))];
  const go = s => setStack(st => [...st, s]);
  const back = () => setStack(st => st.slice(0, -1));
  const common = { prefs, template, workouts, exercises, exMap, gyms, go, back };

  const top = stack[stack.length - 1];
  let screen;
  if (top?.type === 'split') screen = html`<${SplitScreen} ...${common} />`;
  else if (top?.type === 'day') screen = html`<${DayScreen} key=${top.dayId} ...${common} dayId=${top.dayId} />`;
  else if (top?.type === 'workout') screen = html`<${WorkoutScreen} ...${common} id=${top.id} />`;
  else if (top?.type === 'exercise') screen = html`<${ExerciseScreen} ...${common} id=${top.id} />`;
  else if (tab === 'today') screen = html`<${Today} ...${common} />`;
  else if (tab === 'history') screen = html`<${History} ...${common} />`;
  else if (tab === 'exercises') screen = html`<${Exercises} ...${common} />`;
  else screen = html`<${You} ...${common} />`;

  return html`
    ${screen}
    ${!top && html`<nav class="tabbar">
      ${TABS.map(([k, l]) => html`<button class=${tab === k ? 'on' : ''} aria-current=${tab === k ? 'page' : null}
        onClick=${() => setTab(k)}>${Icons[k]}${l}</button>`)}
    </nav>`}
    <${Toaster} />`;
}

render(html`<${App} />`, document.getElementById('app'));
