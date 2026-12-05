// Hives: list grouped by kind, and one hive's record with quick actions.
import { db } from '../db.js';
import { h, icon, btn, card, chip, fmt, sheet, toast, field, segmented, stepper, confirmSheet } from '../ui.js';
import { snapshot, hiveStatus, KINDS, kindLabel, HIVE_COLOURS, markColour, inspectionSummary, QUICK_EVENTS } from '../logic.js';
import * as advisor from '../advisor.js';
import { go, refresh } from '../nav.js';
import { taskRow, sectionHead } from './parts.js';

const count = (hive, type) => (hive.boxes || []).filter((b) => b.type === type).length;

function stackDrawing(hive) {
  const boxes = [...(hive.boxes || [])].reverse();
  return h('div', { class: 'stack', role: 'img', 'aria-label': `Hive stack: ${count(hive, 'brood')} brood boxes, ${count(hive, 'super')} supers` },
    h('div', { class: 'roof' }), boxes.map((b) => h('div', { class: 'box ' + b.type, style: { background: hive.colour || HIVE_COLOURS[0] } })), h('div', { class: 'floor' }));
}

function hiveForm(hive, snap) {
  const isNew = !hive;
  const q = hive ? snap.queenOf(hive.id) : null;
  const next = Math.max(0, ...snap.allHives.map((x) => x.number || 0)) + 1;
  const v = { number: hive?.number ?? next, name: hive?.name ?? '', kind: hive?.kind ?? 'production', brood: hive ? count(hive, 'brood') : 1, supers: hive ? count(hive, 'super') : 0, colour: hive?.colour ?? HIVE_COLOURS[0], queenYear: q?.year ?? '' };
  const sw = h('div', { class: 'swatches' });
  const paint = () => [...sw.children].forEach((b, i) => b.setAttribute('aria-pressed', String(HIVE_COLOURS[i] === v.colour)));
  HIVE_COLOURS.forEach((c) => sw.append(h('button', { type: 'button', 'aria-label': 'Colour ' + c, style: { background: c }, onClick: () => { v.colour = c; paint(); } })));
  paint();
  const save = async () => {
    const boxes = [...Array(v.brood).fill({ type: 'brood', frames: 10 }), ...Array(v.supers).fill({ type: 'super', frames: 10 })];
    const saved = await db.put('hives', { ...(hive || { status: 'active', startedOn: fmt.isoDay() }), number: v.number, name: v.name.trim(), kind: v.kind, boxes, colour: v.colour });
    const year = Number(v.queenYear);
    if (year && (!q || q.year !== year)) {
      if (q) await db.put('queens', { ...q, status: 'superseded' });
      await db.put('queens', { hiveId: saved.id, year, markColour: markColour(year), status: 'laying', introducedOn: fmt.isoDay() });
    }
    close();
    toast(isNew ? `Hive ${saved.number} added` : 'Hive saved');
    isNew ? go('hives/' + saved.id) : refresh();
  };
  const close = sheet({
    title: isNew ? 'Add hive' : `Edit hive ${hive.number}`,
    content: [
      field('Hive number', stepper(v.number, (n) => (v.number = n), { min: 1, max: 99, label: 'hive number' })),
      field('Name (optional)', h('input', { class: 'input', value: v.name, onInput: (e) => (v.name = e.target.value) })),
      field('Kind', segmented(KINDS, v.kind, (k) => (v.kind = k))),
      field('Brood boxes', stepper(v.brood, (n) => (v.brood = n), { min: 1, max: 4, label: 'brood boxes' })),
      field('Supers', stepper(v.supers, (n) => (v.supers = n), { min: 0, max: 6, label: 'supers' })),
      field('Hive colour', sw),
      field('Queen year', h('input', { class: 'input', type: 'number', inputmode: 'numeric', value: v.queenYear, placeholder: String(new Date().getFullYear()), onInput: (e) => (v.queenYear = e.target.value) }), 'The mark colour follows the international year colours.')
    ],
    actions: [btn(isNew ? 'Add hive' : 'Save', { kind: 'primary', onClick: save })]
  });
}

// A beekeeper usually feeds or treats the whole apiary in one round.
function scopeField(hive, v) {
  return field('Apply to', segmented([{ value: 'one', label: `Hive ${hive.number}` }, { value: 'all', label: 'All hives' }], v.scope, (x) => (v.scope = x)));
}
const targets = (hive, v, snap) => (v.scope === 'all' ? snap.hives : [hive]);

function logSheet(hive, snap) {
  const hv = { frames: 8, kg: 15 };
  const log = async (e) => {
    if (e.box) {
      const boxes = [...(hive.boxes || [])];
      if (e.box[0] === 'add') boxes.push({ type: e.box[1], frames: 10 });
      else { const at = boxes.map((b) => b.type).lastIndexOf(e.box[1]); if (at < 0 || (e.box[1] === 'brood' && count(hive, 'brood') <= 1)) { toast('Nothing to remove'); return; } boxes.splice(at, 1); }
      await db.put('hives', { ...hive, boxes });
    }
    await db.put('events', { hiveId: hive.id, date: new Date().toISOString(), type: e.type, details: e.label });
    close(); toast(`${e.label}, hive ${hive.number}`); refresh();
  };
  const close = sheet({
    title: `Log for hive ${hive.number}`,
    content: [
      h('div', { class: 'seg chips' }, QUICK_EVENTS.map((e) => h('button', { type: 'button', onClick: () => log(e) }, e.label))),
      h('h3', {}, 'Honey taken'),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Frames', stepper(hv.frames, (n) => (hv.frames = n), { min: 1, max: 60, label: 'frames' }))), h('div', { class: 'grow' }, field('Honey, kg', stepper(hv.kg, (n) => (hv.kg = n), { min: 0, max: 200, label: 'kilograms' })))),
      btn('Save harvest', { kind: 'primary', block: true, onClick: async () => {
        const year = new Date().getFullYear();
        const n = (await db.all('harvests', (x) => (x.date || '').startsWith(String(year)))).length + 1;
        await db.put('harvests', { date: new Date().toISOString(), hiveIds: [hive.id], frames: hv.frames, kg: hv.kg, batchCode: `${year}-${String(n).padStart(2, '0')}` });
        close(); toast(`Harvest saved, batch ${year}-${String(n).padStart(2, '0')}`); refresh();
      } })
    ]
  });
}

function feedSheet(hive, snap) {
  const v = { feed: 'syrup-1:1', amount: 2, unit: 'l', scope: 'one' };
  const close = sheet({
    title: `Feed hive ${hive.number}`,
    content: [
      scopeField(hive, v),
      field('Feed', segmented([{ value: 'syrup-1:1', label: 'Syrup 1:1' }, { value: 'syrup-2:1', label: 'Syrup 2:1' }, { value: 'fondant', label: 'Fondant' }, { value: 'pollen-patty', label: 'Pollen patty' }], v.feed, (x) => { v.feed = x; v.unit = x.startsWith('syrup') ? 'l' : 'kg'; })),
      field('Amount (litres for syrup, kg otherwise)', stepper(v.amount, (n) => (v.amount = n), { min: 0.5, max: 30, step: 0.5, label: 'amount' }))
    ],
    actions: [btn('Save feeding', { kind: 'primary', onClick: async () => {
      const { scope, ...rec } = v;
      const list = targets(hive, v, snap);
      for (const x of list) await db.put('feedings', { hiveId: x.id, date: new Date().toISOString(), ...rec });
      close(); toast(list.length > 1 ? `Feeding recorded for ${list.length} hives` : 'Feeding recorded'); refresh();
    } })]
  });
}

function treatSheet(hive, snap) {
  const v = { product: '', dose: '', startOn: fmt.isoDay(), endOn: fmt.addDays(14), withdrawalEndOn: '', reason: '', batchNo: '', scope: 'one' };
  const input = (key, type = 'text', ph = '') => h('input', { class: 'input', type, value: v[key], placeholder: ph, onInput: (e) => (v[key] = e.target.value) });
  const close = sheet({
    title: `Treat hive ${hive.number}`,
    content: [
      scopeField(hive, v),
      field('Product', input('product', 'text', 'Name on the label')), field('Dose', input('dose', 'text', 'As on the label')), field('Batch number', input('batchNo', 'text', 'From the packaging')),
      field('Start', input('startOn', 'date')), field('Remove on', input('endOn', 'date')),
      field('Withdrawal period ends', input('withdrawalEndOn', 'date'), 'From the product label. Supers go back on after this date.'),
      field('Reason', input('reason', 'text', 'For example: varroa 3.7 per 100'))
    ],
    actions: [btn('Save treatment', { kind: 'primary', onClick: async () => {
      if (!v.product.trim()) { toast('Enter the product name'); return; }
      const { scope, ...rec } = v;
      const list = targets(hive, v, snap);
      for (const x of list) await db.put('treatments', { hiveId: x.id, ...rec });
      await advisor.run(); close(); toast(list.length > 1 ? `Treatment recorded for ${list.length} hives` : 'Treatment recorded'); refresh();
    } })]
  });
}

async function inspectionSheet(i, hive) {
  const yn = (b) => (b == null ? '–' : b ? 'Yes' : 'No');
  const rows = [['Date', `${fmt.date(i.date)}, ${fmt.time(i.date)}`], ['Duration', i.durationMin ? i.durationMin + ' min' : '–'], ['Weather', i.weather ? `${Math.round(i.weather.tempC)}°, wind ${Math.round(i.weather.windKmh)} km/h` : '–'],
    ['Queen seen', yn(i.queenSeen)], ['Eggs', yn(i.eggs)], ['Larvae', yn(i.larvae)], ['Capped brood', yn(i.cappedBrood)], ['Brood pattern', i.broodPattern ? i.broodPattern + ' of 5' : '–'],
    ['Frames of brood', fmt.num(i.framesBrood)], ['Frames of bees', fmt.num(i.framesBees)], ['Queen cells', (i.queenCells || '–') + (i.cellType ? ', ' + i.cellType : '')],
    ['Honey stores', i.storesHoney || '–'], ['Pollen stores', i.storesPollen || '–'], ['Temperament', i.temperament ? i.temperament + ' of 5' : '–'], ['Space', i.space || '–'],
    ['Health', (i.health || []).join(', ') || '–'], ['Varroa', i.varroa && i.varroa.count != null ? `${i.varroa.count} mites, ${i.varroa.method}${i.varroa.per100 != null ? ` (${fmt.num(i.varroa.per100)} per 100)` : ''}` : '–'],
    ['Actions', (i.actions || []).join(', ') || '–'], ['Next visit', i.nextVisitOn ? fmt.date(i.nextVisitOn) : '–']];
  const thumbs = h('div', { class: 'thumbs' });
  for (const id of i.photoIds || []) { const url = await db.photo.url(id); if (url) thumbs.append(h('img', { src: url, alt: 'Inspection photo' })); }
  sheet({ title: `Hive ${hive.number} inspection`, content: [h('dl', { class: 'kv' }, rows.map(([k, val]) => [h('dt', {}, k), h('dd', {}, val)])), i.notes && h('p', {}, i.notes), thumbs] });
}

function varroaChart(list) {
  const pts = list.filter((i) => i.varroa && i.varroa.per100 != null).slice(0, 8).reverse();
  if (pts.length < 2) return null;
  const max = Math.max(4, ...pts.map((p) => p.varroa.per100)) * 1.15;
  const x = (k) => 20 + (k * 280) / (pts.length - 1);
  const y = (val) => 84 - (val / max) * 70;
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(p.varroa.per100).toFixed(1)}`).join('');
  const svg = `<svg role="img" aria-label="Varroa per 100 bees over the last ${pts.length} counts, latest ${fmt.num(pts[pts.length - 1].varroa.per100)}" viewBox="0 0 320 104" style="width:100%;height:104px;display:block">
    <path d="M10 ${y(3)}H310" stroke="var(--alert-solid)" stroke-width="1.5" stroke-dasharray="5 4" fill="none"/><text x="10" y="${y(3) - 6}" font-size="11" fill="var(--alert-fg)" font-weight="600">Threshold 3</text>
    <path d="M10 84H310" stroke="var(--line)" fill="none"/><path d="${line}" stroke="var(--gold)" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${pts.map((p, k) => `<circle cx="${x(k).toFixed(1)}" cy="${y(p.varroa.per100).toFixed(1)}" r="4" fill="var(--gold)"/>`).join('')}
    <text x="20" y="99" font-size="11" fill="var(--muted)">${fmt.short(pts[0].date)}</text><text x="300" y="99" font-size="11" fill="var(--muted)" text-anchor="end">${fmt.short(pts[pts.length - 1].date)}</text></svg>`;
  const latest = pts[pts.length - 1].varroa.per100;
  const holder = h('div');
  holder.innerHTML = svg;
  return card({ 'aria-label': 'Varroa trend' }, h('div', { class: 'row between' }, h('h3', {}, 'Varroa per 100 bees'), h('b', { style: { color: latest > 3 ? 'var(--alert)' : 'var(--gold)' } }, fmt.num(latest))), holder);
}

function moreSheet(hive, snap) {
  const setStatus = async (status, msg) => { await db.put('hives', { ...hive, status }); await db.put('events', { hiveId: hive.id, date: new Date().toISOString(), type: status === 'dead' ? 'died' : 'other', details: 'Status set to ' + status }); close(); toast(msg); ['dead', 'sold'].includes(status) ? go('hives') : refresh(); };
  const close = sheet({
    title: `Hive ${hive.number}`,
    content: [
      btn('Edit hive, boxes and queen', { kind: 'quiet', block: true, onClick: () => { close(); hiveForm(hive, snap); } }),
      h('div', { class: 'btnrow' }, btn('Mark healthy', { kind: 'quiet', onClick: () => setStatus('active', 'Marked as active') }), btn('Mark weak', { kind: 'quiet', onClick: () => setStatus('weak', 'Marked as weak') }), btn('Mark queenless', { kind: 'quiet', onClick: () => setStatus('queenless', 'Marked as queenless') })),
      h('div', { class: 'btnrow' }, btn('Colony died', { kind: 'danger', onClick: () => setStatus('dead', 'Recorded. The hive stays in your history.') }), btn('Sold', { kind: 'danger', onClick: () => setStatus('sold', 'Recorded. The hive stays in your history.') })),
      btn('Delete hive', { kind: 'danger', block: true, onClick: async () => { close(); if (await confirmSheet(`Delete hive ${hive.number}? Its records stay in the audit log.`)) { await db.remove('hives', hive.id); toast('Hive deleted', { undo: async () => { await db.restore('hives', hive.id); refresh(); } }); go('hives'); } } })
    ]
  });
}

async function detail(el, id, snap) {
  const hive = snap.allHives.find((x) => x.id === id);
  if (!hive) { go('hives'); return; }
  const list = snap.byHive.get(id) || [];
  const last = list[0];
  const st = hiveStatus(hive, last, snap.open);
  const q = snap.queenOf(id);
  el.append(h('div', { class: 'pagehead' }, h('a', { class: 'backlink', href: '#/hives' }, icon('back', 22, 2.4), 'Hives'), h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'More actions', onClick: () => moreSheet(hive, snap) }, icon('dots'))));
  el.append(h('div', { class: 'row between', style: { alignItems: 'flex-start' } },
    h('div', {}, h('h1', {}, `Hive ${hive.number}`), h('div', { class: 'small muted', style: { marginTop: '4px' } }, [hive.name, kindLabel(hive.kind), `${count(hive, 'brood')} brood, ${count(hive, 'super')} supers`].filter(Boolean).join(' · '))),
    chip(st.label, st.tone)));
  el.append(card({ 'aria-label': 'Overview', style: { flexDirection: 'row', alignItems: 'center', gap: '18px' } }, stackDrawing(hive),
    h('dl', { class: 'facts grow', style: { margin: 0 } },
      h('div', {}, h('dt', {}, 'Queen'), h('dd', {}, q ? `${q.year} · ${q.markColour} mark · ${q.status}` : 'Not recorded')),
      h('div', {}, h('dt', {}, 'Last inspection'), h('dd', {}, last ? fmt.rel(last.date) : 'None yet')),
      h('div', {}, h('dt', {}, 'Last findings'), h('dd', {}, last ? inspectionSummary(last) : '–')))));
  el.append(h('div', { class: 'row', style: { gap: '8px' } },
    btn('Inspect', { kind: 'primary', tile: true, icon: 'frame', href: '#/inspect/' + id }),
    btn('Log', { kind: 'quiet', tile: true, icon: 'note', onClick: () => logSheet(hive, snap) }),
    btn('Feed', { kind: 'quiet', tile: true, icon: 'drop', onClick: () => feedSheet(hive, snap) }),
    btn('Treat', { kind: 'quiet', tile: true, icon: 'treat', onClick: () => treatSheet(hive, snap) })));
  const mine = snap.open.filter((t) => t.hiveId === id);
  if (mine.length) { el.append(sectionHead('Open tasks')); el.append(card({ class: 'flush' }, mine.map((t) => taskRow(t, snap, refresh)))); }
  const chart = varroaChart(list);
  if (chart) el.append(chart);
  el.append(sectionHead('Inspections', h('span', { class: 'small muted' }, String(list.length))));
  el.append(list.length
    ? card({ class: 'flush' }, list.slice(0, 12).map((i) => h('div', { class: 'listrow', style: { paddingLeft: '12px' } }, h('button', { class: 'rowbtn', type: 'button', onClick: () => inspectionSheet(i, hive) }, h('div', { class: 'title' }, `${fmt.date(i.date)} · ${fmt.rel(i.date)}`), h('div', { class: 'meta' }, inspectionSummary(i))), icon('next', 18))))
    : card({}, h('p', { class: 'muted' }, 'No inspections yet. Tap Inspect to record the first one.')));
  const [treatments, feedings, events, harvests] = await Promise.all([db.all('treatments', (t) => t.hiveId === id), db.all('feedings', (f) => f.hiveId === id), db.all('events', (e) => e.hiveId === id), db.all('harvests', (x) => (x.hiveIds || []).includes(id))]);
  if (treatments.length || feedings.length || events.length || harvests.length) {
    el.append(sectionHead('Log: treatments, feeding, events'));
    const rows = [...treatments.map((t) => ({ d: t.startOn, title: `Treatment: ${t.product}`, meta: `${fmt.date(t.startOn)} to ${t.endOn ? fmt.date(t.endOn) : 'open'}${t.withdrawalEndOn ? ' · withdrawal ends ' + fmt.date(t.withdrawalEndOn) : ''}` })),
      ...feedings.map((f) => ({ d: f.date, title: `Fed ${fmt.num(f.amount, f.unit)} ${f.feed.replace('-', ' ')}`, meta: fmt.date(f.date) })),
      ...events.map((e) => ({ d: e.date, title: e.details || e.type, meta: fmt.date(e.date) })),
      ...harvests.map((x) => ({ d: x.date, title: `Harvest: ${fmt.num(x.kg, 'kg')} from ${x.frames} frames`, meta: `${fmt.date(x.date)} · batch ${x.batchCode}` }))].sort((a, b) => (a.d < b.d ? 1 : -1));
    el.append(card({ class: 'flush' }, rows.slice(0, 12).map((r) => h('div', { class: 'listrow', style: { paddingLeft: '16px' } }, h('div', { class: 'grow' }, h('div', { class: 'title' }, r.title), h('div', { class: 'meta' }, r.meta))))));
  }
}

export async function render(el, id) {
  const snap = await snapshot();
  if (id && id !== 'new') return detail(el, id, snap);
  el.append(h('div', { class: 'pagehead' }, h('h1', {}, 'Hives'), h('div', { class: 'row', style: { gap: '8px' } }, btn('Map', { kind: 'quiet', icon: 'map', href: '#/map' }), btn('Add', { kind: 'primary', icon: 'plus', aria: 'Add hive', onClick: () => hiveForm(null, snap) }))));
  if (!snap.hives.length) el.append(card({ class: 'empty' }, icon('hive', 40, 1.5), h('p', {}, 'No hives yet. Add your first one to start keeping records.')));
  for (const kind of KINDS) {
    const group = snap.hives.filter((x) => x.kind === kind.value);
    if (!group.length) continue;
    el.append(sectionHead(kind.label + (kind.value === 'production' ? ' colonies' : 's'), h('span', { class: 'small muted' }, String(group.length))));
    for (const hive of group) {
      const last = snap.last(hive.id);
      const st = hiveStatus(hive, last, snap.open);
      const q = snap.queenOf(hive.id);
      el.append(card({ class: 'hivecard', style: { flexDirection: 'row' }, onClick: () => go('hives/' + hive.id), 'aria-label': `Hive ${hive.number}, ${st.label}` },
        h('div', { class: 'hivenum', style: { background: hive.colour || HIVE_COLOURS[0] } }, hive.number),
        h('div', { class: 'grow' }, h('div', { class: 'row between' }, h('b', {}, hive.name || `Hive ${hive.number}`), chip(st.label, st.tone)),
          h('div', { class: 'small muted', style: { marginTop: '4px' } }, [q && `Queen ${q.year}`, last ? `inspected ${fmt.rel(last.date)}` : 'not inspected yet'].filter(Boolean).join(' · ')),
          st.task && h('div', { class: 'small', style: { marginTop: '2px' } }, st.task.title))));
    }
  }
  const gone = snap.allHives.filter((x) => ['dead', 'sold', 'merged'].includes(x.status));
  if (gone.length) el.append(h('p', { class: 'small muted' }, `${gone.length} former ${gone.length === 1 ? 'hive is' : 'hives are'} kept in your history.`));
  if (id === 'new') hiveForm(null, snap);
}
