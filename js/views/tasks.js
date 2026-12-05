// Tasks: due, upcoming and done, with advisor suggestions explained and a calendar export for alerts.
import { db } from '../db.js';
import { h, btn, card, fmt, sheet, toast, field, download } from '../ui.js';
import { snapshot, sortTasks } from '../logic.js';
import { rules } from '../advisor.js';
import { refresh } from '../nav.js';
import { taskRow, sectionHead, ics } from './parts.js';

function addSheet(snap) {
  const v = { title: '', hiveId: '', dueOn: fmt.isoDay() };
  const close = sheet({
    title: 'New task',
    content: [
      field('What needs doing?', h('input', { class: 'input', placeholder: 'For example: order foundation', onInput: (e) => (v.title = e.target.value) })),
      field('Hive (optional)', h('select', { class: 'input', onChange: (e) => (v.hiveId = e.target.value) }, h('option', { value: '' }, 'Whole apiary'), snap.hives.map((x) => h('option', { value: x.id }, `Hive ${x.number}${x.name ? ' · ' + x.name : ''}`)))),
      field('Due', h('input', { class: 'input', type: 'date', value: v.dueOn, onInput: (e) => (v.dueOn = e.target.value) }))
    ],
    actions: [btn('Add task', { kind: 'primary', onClick: async () => {
      if (!v.title.trim()) { toast('Give the task a name'); return; }
      await db.put('tasks', { title: v.title.trim(), hiveId: v.hiveId || null, dueOn: v.dueOn || null, source: 'manual', priority: 2, status: 'open', repeat: 'none' });
      close(); toast('Task added'); refresh();
    } })]
  });
}

function rulesSheet() {
  sheet({ title: 'How suggestions work', content: [h('p', { class: 'muted' }, 'The advisor reads your inspections, treatments, stock and the season, and suggests tasks. Each one states its reason. Thresholds can be changed in More.'), rules.map((r) => h('div', {}, h('b', {}, r.title), h('div', { class: 'small muted' }, r.explain)))] });
}

export async function render(el) {
  const snap = await snapshot();
  const today = fmt.isoDay();
  const open = sortTasks(snap.open);
  const now = open.filter((t) => !t.dueOn || t.dueOn <= today);
  const later = open.filter((t) => t.dueOn && t.dueOn > today).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const done = snap.tasks.filter((t) => t.status === 'done' && !t.closedBy).sort((a, b) => ((a.doneOn || '') < (b.doneOn || '') ? 1 : -1)).slice(0, 8);
  el.append(h('div', { class: 'pagehead' }, h('h1', {}, 'Tasks'), btn('Add', { kind: 'primary', icon: 'plus', aria: 'Add task', onClick: () => addSheet(snap) })));
  const group = (title, list, empty) => {
    el.append(sectionHead(title, h('span', { class: 'small muted' }, String(list.length))));
    el.append(list.length ? card({ class: 'flush' }, list.map((t) => taskRow(t, snap, refresh))) : card({}, h('p', { class: 'muted' }, empty)));
  };
  group('Due now', now, 'Nothing is due. Enjoy the quiet.');
  group('Upcoming', later, 'No upcoming tasks.');
  if (done.length) group('Recently done', done, '');
  el.append(h('div', { class: 'btnrow' },
    btn('Add all to Calendar', { kind: 'quiet', icon: 'calendar', disabled: !open.length, onClick: () => { download('aloha-honey-tasks.ics', ics(open), 'text/calendar'); toast('Open the file to add the tasks, with alerts, to Calendar'); } }),
    btn('How suggestions work', { kind: 'quiet', icon: 'spark', onClick: rulesSheet })));
  el.append(h('p', { class: 'small muted' }, 'Alerts come from your Calendar: export tasks and each one reminds you at 09:00 on its due day.'));
}
