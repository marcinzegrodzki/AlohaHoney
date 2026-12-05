// Small domain helpers shared by views and the advisor.
import { db } from './db.js';
import { fmt } from './ui.js';

export const KINDS = [
  { value: 'production', label: 'Production' },
  { value: 'nuc', label: 'Nuc' },
  { value: 'new', label: 'New colony' },
  { value: 'swarm', label: 'Swarm' }
];
export const kindLabel = (k) => (KINDS.find((x) => x.value === k) || KINDS[0]).label;
export const HIVE_COLOURS = ['#E4B04A', '#F4DFA6', '#8FC2A6', '#9CC7D8', '#E3A9B6', '#C9BDA3'];

// International queen marking colours by last digit of the year.
export function markColour(year) {
  const d = Number(year) % 10;
  return { 1: 'white', 6: 'white', 2: 'yellow', 7: 'yellow', 3: 'red', 8: 'red', 4: 'green', 9: 'green', 5: 'blue', 0: 'blue' }[d];
}

export const NOTIFIABLE = ['Suspected AFB', 'Suspected EFB', 'Small hive beetle', 'Tropilaelaps'];
export const HEALTH = ['Healthy', 'Varroa seen', 'Deformed wings', 'Chalkbrood', 'Sacbrood', 'Drone-laying queen', 'Laying workers', 'Dysentery', 'Nosema signs', 'Wax moth', 'Wasps or hornets', 'Robbing', 'Mice', ...NOTIFIABLE, 'Other'];
export const ACTIONS = ['Fed', 'Treated', 'Added super', 'Removed super', 'Added brood box', 'Added foundation', 'Added excluder', 'Cut drone brood', 'Marked queen', 'Removed queen cells', 'Split', 'United', 'Requeened', 'Took honey frames', 'Reduced entrance', 'Cleaned floor', 'Replaced old comb'];

// One-tap log entries on the hive screen. box: change to the hive's box stack.
export const QUICK_EVENTS = [
  { type: 'box-added', label: 'Added super', box: ['add', 'super'] }, { type: 'box-removed', label: 'Removed super', box: ['remove', 'super'] },
  { type: 'box-added', label: 'Added brood box', box: ['add', 'brood'] }, { type: 'box-removed', label: 'Removed brood box', box: ['remove', 'brood'] },
  { type: 'split', label: 'Split made' }, { type: 'swarmed', label: 'Swarmed' }, { type: 'requeen', label: 'Requeened' }, { type: 'merge', label: 'United' },
  { type: 'other', label: 'Cut drone brood' }, { type: 'other', label: 'Mouse guard on' }, { type: 'other', label: 'Winter insulation on' }, { type: 'move', label: 'Moved' }
];

export function inSeason(th, d = new Date()) { const m = d.getMonth() + 1; return m >= th.seasonStart && m <= th.seasonEnd; }
export function inSwarmSeason(th, d = new Date()) { const m = d.getMonth() + 1; return m >= th.swarmStart && m <= th.swarmEnd; }

// Everything a screen needs to know about the apiary in one read.
export async function snapshot() {
  const [hives, inspections, tasks, queens, settings] = await Promise.all([db.all('hives'), db.all('inspections', (i) => !i.draft), db.all('tasks'), db.all('queens'), db.settings()]);
  const active = hives.filter((x) => !['dead', 'sold', 'merged'].includes(x.status)).sort((a, b) => (a.number || 0) - (b.number || 0));
  const byHive = new Map();
  for (const i of inspections.sort((a, b) => (a.date < b.date ? 1 : -1))) { if (!byHive.has(i.hiveId)) byHive.set(i.hiveId, []); byHive.get(i.hiveId).push(i); }
  const open = tasks.filter((t) => t.status === 'open' || (t.status === 'snoozed' && (t.snoozeUntil || '') <= fmt.isoDay()));
  const queenOf = (hiveId) => queens.filter((q) => q.hiveId === hiveId && q.status !== 'dead' && q.status !== 'superseded').sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  return { hives: active, allHives: hives, inspections, byHive, tasks, open, settings, queenOf, last: (id) => (byHive.get(id) || [])[0] };
}

// One status per hive, shown as icon plus word everywhere.
export function hiveStatus(hive, last, openTasks) {
  const mine = openTasks.filter((t) => t.hiveId === hive.id);
  const urgent = mine.find((t) => t.priority === 1) || mine.find((t) => t.dueOn && fmt.days(t.dueOn) < 0);
  if (hive.status === 'queenless') return { tone: 'alert', label: 'Queenless' };
  if (urgent) return { tone: 'alert', label: 'Needs attention', task: urgent };
  if (hive.status === 'weak') return { tone: 'warn', label: 'Weak' };
  if (mine.length) return { tone: 'warn', label: 'Task due', task: mine[0] };
  if (!last) return { tone: 'warn', label: 'No inspection yet' };
  return { tone: 'ok', label: 'OK' };
}

export function sortTasks(tasks) {
  return [...tasks].sort((a, b) => (a.priority || 2) - (b.priority || 2) || (a.dueOn || '9') .localeCompare(b.dueOn || '9'));
}

export function inspectionSummary(i) {
  const bits = [];
  if (i.queenCells && i.queenCells !== 'none') bits.push(`${i.queenCells} queen cells`);
  if (i.eggs === false && i.queenSeen === false) bits.push('no eggs, no queen seen');
  else if (i.eggs) bits.push('eggs seen');
  if (i.framesBrood != null) bits.push(`${i.framesBrood} frames brood`);
  if (i.storesHoney) bits.push(`honey ${i.storesHoney}`);
  if (i.varroa && i.varroa.per100 != null) bits.push(`varroa ${fmt.num(i.varroa.per100)}/100`);
  return bits.slice(0, 3).join(' · ') || 'Quick check';
}
