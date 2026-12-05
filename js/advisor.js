// Advisor rules. They read records, season and stock, and create tasks that say why.
// Advice supports the beekeeper's judgement. It never replaces a product label or a vet.
import { db } from './db.js';
import { fmt } from './ui.js';
import { snapshot, inSeason, inSwarmSeason } from './logic.js';

export const rules = [
  { id: 'R1', title: 'Inspection overdue', explain: 'In the active season each colony is checked every 14 days, every 9 days in swarm season.' },
  { id: 'R2', title: 'Queen cells found', explain: 'Charged or capped queen cells mean a swarm or supersedure is under way. Recheck within 5 to 7 days.' },
  { id: 'R3', title: 'No eggs and no queen seen', explain: 'One visit without eggs can be a break in laying. Recheck in 7 days before deciding the colony is queenless.' },
  { id: 'R4', title: 'Honey stores low', explain: 'A colony with low stores can starve within days in a dearth or in winter.' },
  { id: 'R5', title: 'Varroa above threshold', explain: 'The mite count is above your threshold. Plan a treatment that follows the product label and your vet.' },
  { id: 'R7', title: 'Treatment ending', explain: 'Treatments left in too long lose effect and can leave residues.' },
  { id: 'R8', title: 'Space tight', explain: 'A crowded colony in a flow is more likely to swarm. Add a super.' },
  { id: 'R9', title: 'Winter preparation', explain: 'Entrance reducers, mouse guards, a weight check and ventilation before the cold sets in.' },
  { id: 'R11', title: 'Stock below minimum', explain: 'An item has dropped under the minimum level you set.' }
];

export async function run() {
  const snap = await snapshot();
  const th = snap.settings.thresholds;
  const today = fmt.isoDay();
  const wanted = new Map();
  const want = (key, fields) => wanted.set(key, { ruleKey: key, source: 'rule', status: 'open', repeat: 'none', ...fields });
  const season = inSeason(th);
  const limit = inSwarmSeason(th) ? th.inspectDaysSwarm : th.inspectDays;

  for (const hive of snap.hives) {
    const last = snap.last(hive.id);
    const tag = `Hive ${hive.number}`;
    if (season && (!last || -fmt.days(last.date) > limit)) {
      want(`R1:${hive.id}:${last ? last.id : 'none'}`, { ruleId: 'R1', hiveId: hive.id, title: `Inspect ${tag}`, dueOn: today, priority: 2, why: last ? `Last inspected ${fmt.rel(last.date)}. Your limit is ${limit} days right now.` : 'No inspection recorded yet.' });
    }
    if (!last) continue;
    const base = new Date(last.date);
    if (last.queenCells === 'charged' || last.queenCells === 'capped') {
      want(`R2:${hive.id}:${last.id}`, { ruleId: 'R2', hiveId: hive.id, title: `Recheck queen cells, ${tag}`, dueOn: fmt.addDays(last.queenCells === 'capped' ? 3 : 6, base), priority: 1, why: `${last.queenCells === 'capped' ? 'Capped' : 'Charged'} queen cells seen ${fmt.rel(last.date)}. Recheck and plan swarm control.` });
    }
    if (last.eggs === false && last.queenSeen === false) {
      want(`R3:${hive.id}:${last.id}`, { ruleId: 'R3', hiveId: hive.id, title: `Check for eggs, ${tag}`, dueOn: fmt.addDays(7, base), priority: 1, why: `No eggs and no queen seen ${fmt.rel(last.date)}. Recheck before treating the colony as queenless.` });
    }
    if (last.storesHoney === 'low') {
      want(`R4:${hive.id}:${last.id}`, { ruleId: 'R4', hiveId: hive.id, title: `Feed ${tag}`, dueOn: fmt.addDays(1, base), priority: 2, why: `Honey stores were low ${fmt.rel(last.date)}.` });
    }
    if (last.varroa && last.varroa.per100 != null && last.varroa.per100 > th.varroaPer100) {
      want(`R5:${hive.id}:${last.id}`, { ruleId: 'R5', hiveId: hive.id, title: `Plan varroa treatment, ${tag}`, dueOn: fmt.addDays(3, base), priority: 1, why: `${fmt.num(last.varroa.per100)} mites per 100 bees, above your threshold of ${th.varroaPer100}. Follow the product label and your vet.` });
    }
    if (last.space === 'tight' && season) {
      want(`R8:${hive.id}:${last.id}`, { ruleId: 'R8', hiveId: hive.id, title: `Add a super, ${tag}`, dueOn: fmt.addDays(2, base), priority: 2, why: `Space was tight ${fmt.rel(last.date)}.` });
    }
  }

  for (const t of await db.all('treatments')) {
    if (!t.endOn || fmt.days(t.endOn) > 3 || t.removed) continue;
    const hive = snap.allHives.find((x) => x.id === t.hiveId);
    want(`R7:${t.id}`, { ruleId: 'R7', hiveId: t.hiveId, title: `Remove ${t.product}${hive ? ', Hive ' + hive.number : ''}`, dueOn: t.endOn, priority: 2, why: `The treatment period ends ${fmt.rel(t.endOn)}.` });
  }

  for (const s of await db.all('stock')) {
    if (s.minQty > 0 && s.qty < s.minQty) want(`R11:${s.id}:${today.slice(0, 7)}`, { ruleId: 'R11', title: `Buy ${s.name.toLowerCase()}`, dueOn: fmt.addDays(7), priority: 3, why: `${fmt.num(s.qty, s.unit)} left, your minimum is ${fmt.num(s.minQty, s.unit)}.` });
  }

  const month = new Date().getMonth() + 1;
  if (snap.hives.length && month === th.winterPrepMonth) {
    want(`R9:${today.slice(0, 4)}`, { ruleId: 'R9', title: 'Winter preparation', dueOn: today.slice(0, 8) + '20', priority: 2, why: 'Fit entrance reducers and mouse guards, check weight and ventilation on every hive.' });
  }

  // Create what is new, close open rule tasks whose reason has gone away.
  const existing = snap.tasks.filter((t) => t.source === 'rule');
  const created = [];
  for (const [key, fields] of wanted) {
    // The id comes from the rule key, so two devices that reach the same conclusion create one task, not two.
    if (!existing.some((t) => t.ruleKey === key)) created.push(await db.put('tasks', { id: 'rule:' + key, ...fields }));
  }
  for (const t of existing) {
    if (t.status === 'open' && !wanted.has(t.ruleKey)) await db.put('tasks', { ...t, status: 'done', doneOn: today, closedBy: 'advisor' });
  }
  return created;
}
