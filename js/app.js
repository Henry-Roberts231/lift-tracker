// App root: loads data, shows first run or the tabs, and a simple screen stack.
import { html, render, useState, useEffect, useLayoutEffect, useRef, useLive, Toaster, Icons, calm } from './ui.js';
import { db, getPrefs, alive } from './db.js';
import { Today } from './today.js';
import { Welcome, SplitScreen, DayScreen } from './split.js';
import { History, WorkoutScreen, Exercises, ExerciseScreen, You, BodyweightScreen } from './screens.js';
import { fillMissingMuscles } from './library.js';
import { ImportScreen } from './import.js';

fillMissingMuscles(); // exercises saved before muscles existed
navigator.storage?.persist?.(); // ask the browser not to clear this app's data when space runs low

const TABS = [['today', 'Today'], ['history', 'History'], ['exercises', 'Exercises'], ['you', 'You']];

function App() {
  const prefs = useLive(() => getPrefs(), [], null);
  const template = useLive(() => (prefs?.activeTemplateId ? db.templates.get(prefs.activeTemplateId) : Promise.resolve(null)), [prefs?.activeTemplateId], null);
  const allEx = useLive(() => db.exercises.toArray(), [], []);
  const workouts = useLive(() => db.workouts.toArray().then(r => r.filter(alive)), [], []);
  const [tab, setTab] = useState('today');
  const [stack, setStack] = useState([]);

  // Which way the last navigation went: pushes slide in from the right, Back from the left.
  // Kept until the next navigation so data refreshes don't restart the animation.
  const nav = useRef({ len: 0, tab, dir: '', scroll: [] });
  const n = nav.current;
  if (stack.length !== n.len || tab !== n.tab) {
    n.dir = tab !== n.tab ? '' : stack.length > n.len ? 'push' : 'pop';
    if (n.dir === 'push') n.scroll[n.len] = scrollY;
    n.len = stack.length; n.tab = tab;
  }
  useLayoutEffect(() => { scrollTo(0, n.dir === 'pop' ? n.scroll[stack.length] || 0 : 0); }, [tab, stack.length]);
  const stage = useRef();
  useEffect(() => (stack.length ? edgeSwipeBack(() => stage.current) : undefined), [stack.length > 0]);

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
  else if (top?.type === 'bodyweight') screen = html`<${BodyweightScreen} ...${common} />`;
  else if (top?.type === 'import') screen = html`<${ImportScreen} ...${common} />`;
  else if (tab === 'today') screen = html`<${Today} ...${common} />`;
  else if (tab === 'history') screen = html`<${History} ...${common} />`;
  else if (tab === 'exercises') screen = html`<${Exercises} ...${common} />`;
  else screen = html`<${You} ...${common} />`;

  return html`
    <div class=${'stage ' + n.dir} key=${tab + stack.length} ref=${stage}>${screen}</div>
    ${!top && html`<nav class="tabbar">
      ${TABS.map(([k, l]) => html`<button class=${tab === k ? 'on' : ''} aria-current=${tab === k ? 'page' : null}
        onClick=${() => setTab(k)}>${Icons[k]}${l}</button>`)}
    </nav>`}
    <${Toaster} />`;
}

/**
 * Swipe right from the left edge to go back, like iOS. The screen follows the finger;
 * letting go past a third (or with a flick) taps that screen's own "‹" button, so any
 * saving it does on Back still happens.
 */
function edgeSwipeBack(getStage) {
  function down(e) {
    if (e.clientX > 24 || e.button > 0 || document.querySelector('.sheet')) return;
    const el = getStage();
    const btn = [...(el?.querySelectorAll('.nav .link') || [])].find(b => b.textContent.trim().startsWith('‹'));
    if (!btn) return;
    const x0 = e.clientX, y0 = e.clientY, W = innerWidth;
    let mode = null, dx = 0, v = 0, last = { x: x0, t: e.timeStamp };
    const move = ev => {
      dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!mode) {
        if (Math.hypot(dx, dy) < 10) return;
        mode = dx > Math.abs(dy) ? 'back' : 'no';
        if (mode === 'back') { el.style.animation = 'none'; el.style.transition = 'none'; }
      }
      if (mode !== 'back') return;
      el.style.transform = `translateX(${Math.max(0, dx)}px)`;
      if (ev.timeStamp > last.t) { v = (ev.clientX - last.x) / (ev.timeStamp - last.t); last = { x: ev.clientX, t: ev.timeStamp }; }
    };
    const up = ev => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (mode !== 'back') return;
      const go = ev.type === 'pointerup' && (dx > W / 3 || (dx > 40 && v > 0.5));
      if (go && calm()) return btn.click();
      el.style.transition = 'transform .2s cubic-bezier(.2,.8,.2,1)';
      el.style.transform = go ? `translateX(${W}px)` : '';
      if (go) setTimeout(() => btn.click(), 180);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }
  addEventListener('pointerdown', down);
  return () => removeEventListener('pointerdown', down);
}

// iOS Safari only shows :active press states when a touch listener exists.
addEventListener('touchstart', () => {}, { passive: true });

render(html`<${App} />`, document.getElementById('app'));
