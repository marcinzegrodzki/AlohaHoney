// Demo data so the app can be explored before real records exist. Every record carries demo: true.
import { db } from './db.js';
import { markColour } from './logic.js';

const iso = (offsetDays, hour = 11) => { const d = new Date(); d.setDate(d.getDate() + offsetDays); d.setHours(hour, 10, 0, 0); return d.toISOString(); };
const day = (offsetDays) => iso(offsetDays).slice(0, 10);

export async function seedDemo() {
  const year = new Date().getFullYear();
  const defs = [
    // number, name, kind, brood boxes, supers, colour, queen year, days since last inspection
    [1, 'Kai', 'production', 2, 2, '#E4B04A', year - 1, 3],
    [2, 'Lani', 'production', 2, 3, '#F4DFA6', year, 5],
    [3, 'Makana', 'production', 2, 1, '#8FC2A6', year - 1, 12],
    [4, 'Leilani', 'production', 2, 2, '#E4B04A', year - 1, 6],
    [5, 'Nalu', 'production', 2, 1, '#F4DFA6', year - 2, 20],
    [6, 'Nuc A', 'nuc', 1, 0, '#8FC2A6', year, 4],
    [7, 'Koa', 'new', 1, 0, '#E4B04A', year, 8],
    [8, 'Plum tree swarm', 'swarm', 1, 0, '#F4DFA6', year, 2]
  ];
  const hives = [];
  for (const [number, name, kind, brood, supers, colour, qYear, ago] of defs) {
    const boxes = [...Array(brood).fill({ type: 'brood', frames: 10 }), ...Array(supers).fill({ type: 'super', frames: 10 })];
    const hive = await db.put('hives', { demo: true, number, name, kind, status: 'active', boxes, colour, startedOn: day(-400 + number * 30), notes: '' });
    await db.put('queens', { demo: true, hiveId: hive.id, year: qYear, markColour: markColour(qYear), status: 'laying', introducedOn: `${qYear}-06-01` });
    hives.push({ hive, ago });
  }
  const varroa4 = [0.7, 1, 1.3, 2, 2.3, 2.7];
  for (const { hive, ago } of hives) {
    const n = hive.kind === 'production' ? 6 : 2;
    for (let k = n - 1; k >= 0; k--) {
      const last = k === 0;
      const idx = n - 1 - k;
      const rec = {
        demo: true, hiveId: hive.id, date: iso(-(ago + k * 9)), durationMin: 9 + ((hive.number + k) % 6), draft: false,
        queenSeen: (hive.number + k) % 3 !== 0, eggs: true, larvae: true, cappedBrood: true,
        broodPattern: 3 + ((hive.number + k) % 3), framesBrood: Math.min(9, 4 + idx), framesBees: Math.min(18, 8 + idx * 2),
        queenCells: 'none', storesHoney: 'ok', storesPollen: 'ok', temperament: 4, space: 'ok', health: ['Healthy'], actions: [], photoIds: [], notes: ''
      };
      if (hive.number === 4) { rec.varroa = { method: 'sugar roll', count: Math.round(varroa4[idx] * 3), sample: 300, per100: varroa4[idx] }; if (last) { rec.queenCells = 'charged'; rec.cellType = 'swarm'; rec.notes = 'Three charged cells on the bottom bars of frame 6.'; } }
      if (hive.number === 1 && last) rec.varroa = { method: 'alcohol wash', count: 11, sample: 300, per100: 3.7 };
      if (hive.number === 2 && last) rec.space = 'tight';
      if (hive.number === 3 && last) rec.storesHoney = 'low';
      if (hive.number === 5 && last) { rec.queenSeen = false; rec.eggs = false; rec.larvae = false; rec.temperament = 2; }
      await db.put('inspections', rec);
    }
  }
  const h3 = hives[2].hive;
  await db.put('treatments', { demo: true, hiveId: h3.id, product: 'Formic acid strips', activeIngredient: 'formic acid', dose: '2 strips', startOn: day(-12), endOn: day(2), withdrawalEndOn: day(2), reason: 'Autumn varroa treatment', notes: '' });
  await db.put('feedings', { demo: true, hiveId: h3.id, date: iso(-12), feed: 'syrup-2:1', amount: 4, unit: 'l', notes: '' });
  const stock = [
    ['Fondant', 'feed', 2, 'kg', 5], ['Sugar', 'feed', 25, 'kg', 10], ['Honey, bulk', 'honey', 64, 'kg', 0],
    ['Jars 500 g', 'packaging', 120, 'pcs', 50], ['Wax, rendered', 'wax', 6.5, 'kg', 0], ['Oxalic acid', 'treatment', 1, 'pack', 1]
  ];
  for (const [name, category, qty, unit, minQty] of stock) await db.put('stock', { demo: true, name, category, qty, unit, minQty });
  await db.put('tasks', { demo: true, title: 'Clean and store empty supers', dueOn: day(3), source: 'manual', priority: 2, status: 'open', repeat: 'none' });
  await db.put('tasks', { demo: true, title: 'Render wax cappings', dueOn: day(10), source: 'manual', priority: 3, status: 'open', repeat: 'none' });
  return hives.length;
}
