// Pieces shared by several views: task rows, the task sheet, calendar export.
import { db } from '../db.js';
import { h, icon, btn, sheet, toast, fmt, chip, download } from '../ui.js';
import { go } from '../nav.js';

export function taskMeta(t, snap) {
  const hive = t.hiveId && snap.allHives.find((x) => x.id === t.hiveId);
  const n = t.dueOn ? fmt.days(t.dueOn) : null;
  const overdue = n != null && n < 0 && t.status !== 'done';
  const due = n == null ? null : overdue ? `overdue ${-n} ${-n === 1 ? 'day' : 'days'}` : `due ${fmt.rel(t.dueOn)}`;
  return { hive, overdue, text: [hive && `Hive ${hive.number}`, t.status === 'done' ? 'done' : due].filter(Boolean).join(' · ') };
}

export function taskRow(t, snap, refresh) {
  const m = taskMeta(t, snap);
  const done = t.status === 'done';
  const toggle = async () => {
    await db.put('tasks', done ? { ...t, status: 'open', doneOn: null } : { ...t, status: 'done', doneOn: fmt.isoDay() });
    if (!done) toast('Task done', { undo: async () => { await db.put('tasks', t); refresh(); } });
    refresh();
  };
  return h('div', { class: 'listrow' },
    h('button', { class: 'checkbtn' + (done ? ' done' : ''), type: 'button', 'aria-label': (done ? 'Reopen: ' : 'Mark done: ') + t.title, onClick: toggle }, h('span', {}, done && icon('check', 16, 3))),
    h('button', { class: 'rowbtn', type: 'button', onClick: () => taskSheet(t, snap, refresh) },
      h('div', { class: 'title' }, t.title),
      h('div', { class: 'meta' + (m.overdue ? ' alert' : '') }, m.overdue && icon('alert', 13, 2.4), m.text)));
}

export function taskSheet(t, snap, refresh) {
  const m = taskMeta(t, snap);
  const set = async (patch, msg) => { await db.put('tasks', { ...t, ...patch }); close(); toast(msg); refresh(); };
  const close = sheet({
    title: t.title,
    content: [
      h('div', { class: 'row' }, chip(t.source === 'rule' ? 'Suggested by advisor' : t.source === 'ai' ? 'Suggested by AI' : 'Your task', t.source === 'manual' ? '' : 'gold', t.source === 'manual' ? null : 'spark'), m.text && h('span', { class: 'small muted' }, m.text)),
      t.why && h('p', {}, t.why),
      h('div', { class: 'btnrow' },
        btn('Snooze 3 days', { kind: 'quiet', icon: 'clock', onClick: () => set({ status: 'snoozed', snoozeUntil: fmt.addDays(3), dueOn: fmt.addDays(3) }, 'Snoozed for 3 days') }),
        btn('Add to Calendar', { kind: 'quiet', icon: 'calendar', onClick: () => { download('aloha-honey-task.ics', ics([t]), 'text/calendar'); } })),
      h('div', { class: 'btnrow' },
        m.hive && btn(`Open Hive ${m.hive.number}`, { kind: 'quiet', icon: 'hive', onClick: () => { close(); go('hives/' + m.hive.id); } }),
        btn('Dismiss', { kind: 'danger', onClick: () => set({ status: 'dismissed' }, 'Task dismissed') }))
    ],
    actions: [btn('Mark done', { kind: 'primary', icon: 'check', onClick: () => set({ status: 'done', doneOn: fmt.isoDay() }, 'Task done') })]
  });
}

// Calendar file with an alarm at 09:00 on the due day. Apple Calendar does the alerting.
export function ics(tasks) {
  const esc = (s) => String(s || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aloha Honey//Apiary//EN'];
  for (const t of tasks) {
    const day = (t.dueOn || fmt.isoDay()).replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${t.id}@alohahoney`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day}`, `SUMMARY:${esc(t.title)}`, `DESCRIPTION:${esc(t.why)}`,
      'BEGIN:VALARM', 'TRIGGER:PT9H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(t.title)}`, 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function sectionHead(title, right) {
  return h('div', { class: 'section-head' }, h('h2', {}, title), right);
}
