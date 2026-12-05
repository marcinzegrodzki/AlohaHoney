// Inspection in glove mode: one topic per screen, large targets, autosave after every answer.
import { db } from '../db.js';
import { h, icon, btn, fmt, sheet, segmented, multi, stepper } from '../ui.js';
import { snapshot, hiveStatus, HEALTH, ACTIONS, NOTIFIABLE, inSwarmSeason } from '../logic.js';
import * as advisor from '../advisor.js';
import * as weather from '../weather.js';
import { go } from '../nav.js';

const STEPS = ['Queen and brood', 'Brood', 'Queen cells', 'Stores', 'Temperament and space', 'Health', 'Varroa count', 'Actions done', 'Photos and note', 'Summary'];
const STEP_FIELDS = [['queenSeen', 'eggs', 'larvae', 'cappedBrood'], ['broodPattern', 'framesBrood', 'framesBees'], ['queenCells', 'cellType'], ['storesHoney', 'storesPollen'], ['temperament', 'space']];
const YES_NO = [{ value: true, label: 'Yes' }, { value: false, label: 'No' }];
const LEVELS = [{ value: 'low', label: 'Low' }, { value: 'ok', label: 'OK' }, { value: 'high', label: 'High' }];
const SCALE = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));
const say = (v) => (v === true ? 'Yes' : v === false ? 'No' : v == null ? null : String(v));

let audio;
function tick(on) {
  if (!on) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = 880; g.gain.value = 0.06;
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + 0.05);
  } catch (e) { /* sound is optional */ }
}

async function pick(el, snap) {
  el.classList.add('glove');
  el.append(h('h1', {}, 'Which hive?'));
  if (!snap.hives.length) { el.append(h('p', { class: 'muted' }, 'Add a hive first.'), btn('Add hive', { kind: 'primary', href: '#/hives/new' })); return; }
  const drafts = await db.all('inspections', (i) => i.draft);
  el.append(h('p', { class: 'muted' }, 'Gold border: something is due on that hive.'));
  el.append(h('div', { class: 'hivepick' }, snap.hives.map((hive) => {
    const last = snap.last(hive.id);
    const st = hiveStatus(hive, last, snap.open);
    const draft = drafts.some((d) => d.hiveId === hive.id);
    return h('button', { type: 'button', class: st.tone === 'ok' ? '' : 'due', 'aria-label': `Hive ${hive.number}${draft ? ', resume' : ''}`, onClick: () => go('inspect/' + hive.id) },
      h('b', {}, hive.number), h('small', {}, draft ? 'Resume' : last ? fmt.rel(last.date) : 'New'));
  })));
}

export async function render(el, hiveId) {
  const snap = await snapshot();
  if (!hiveId) return pick(el, snap);
  const hive = snap.hives.find((x) => x.id === hiveId);
  if (!hive) { go('inspect'); return; }
  document.body.classList.add('immersive');
  el.classList.add('glove');
  const prev = snap.last(hive.id);
  const sound = snap.settings.sound;
  let d = (await db.all('inspections', (i) => i.draft && i.hiveId === hive.id))[0];
  if (!d) d = await db.put('inspections', { hiveId: hive.id, draft: true, startedAt: new Date().toISOString(), step: 0, health: [], actions: [], photoIds: [], notes: '' });
  let step = d.step || 0;
  let nextVisit = null;
  let lock = null;
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {});
  if (!d.weather) weather.get().then((wx) => { if (wx.now) save({ weather: { tempC: wx.now.t, windKmh: wx.now.wind } }, true); }).catch(() => {});

  async function save(patch, quiet) {
    d = { ...d, ...patch };
    if (!quiet) tick(sound);
    d = await db.put('inspections', d);
  }
  const hint = (key) => (prev && say(prev[key]) != null ? h('div', { class: 'prev' }, `Last time: ${say(prev[key])}`) : null);
  const q = (label, control, key) => h('div', { class: 'q' }, h('div', { class: 'label' }, label), control, key && hint(key));

  function body() {
    if (step === 0) return [
      !d.queenSeen && d.eggs == null && btn('All normal, quick check', { kind: 'quiet', block: true, icon: 'check', onClick: async () => { await save({ queenSeen: false, eggs: true, larvae: true, cappedBrood: true, broodPattern: 4, queenCells: 'none', storesHoney: 'ok', storesPollen: 'ok', temperament: 4, space: 'ok', health: ['Healthy'] }); step = 9; paint(); } }),
      q('Queen seen?', segmented(YES_NO, d.queenSeen, (v) => save({ queenSeen: v })), 'queenSeen'),
      q('Eggs?', segmented(YES_NO, d.eggs, (v) => save({ eggs: v })), 'eggs'),
      q('Larvae?', segmented(YES_NO, d.larvae, (v) => save({ larvae: v })), 'larvae'),
      q('Capped brood?', segmented(YES_NO, d.cappedBrood, (v) => save({ cappedBrood: v })), 'cappedBrood')];
    if (step === 1) return [
      q('Brood pattern, 1 patchy to 5 solid', segmented(SCALE, d.broodPattern, (v) => save({ broodPattern: v })), 'broodPattern'),
      q('Frames of brood', stepper(d.framesBrood ?? prev?.framesBrood ?? 5, (v) => save({ framesBrood: v }), { max: 22, label: 'frames of brood' }), 'framesBrood'),
      q('Frames of bees', stepper(d.framesBees ?? prev?.framesBees ?? 10, (v) => save({ framesBees: v }), { max: 44, label: 'frames of bees' }), 'framesBees')];
    if (step === 2) {
      const type = h('div');
      const showType = () => type.replaceChildren(...(d.queenCells === 'charged' || d.queenCells === 'capped' ? [q('What kind?', segmented([{ value: 'swarm', label: 'Swarm' }, { value: 'supersedure', label: 'Supersedure' }, { value: 'emergency', label: 'Emergency' }], d.cellType, (v) => save({ cellType: v }), 'onecol'))] : []));
      showType();
      return [segmented([{ value: 'none', label: 'None', hint: 'No cells seen' }, { value: 'cups', label: 'Cups', hint: 'Empty play cups' }, { value: 'charged', label: 'Charged', hint: 'Egg or larva inside' }, { value: 'capped', label: 'Capped', hint: 'Sealed cells' }], d.queenCells, async (v) => { await save({ queenCells: v, cellType: v === 'none' || v === 'cups' ? null : d.cellType }); showType(); }, 'grid2'), hint('queenCells'), type];
    }
    if (step === 3) return [q('Honey stores', segmented(LEVELS, d.storesHoney, (v) => save({ storesHoney: v })), 'storesHoney'), q('Pollen stores', segmented(LEVELS, d.storesPollen, (v) => save({ storesPollen: v })), 'storesPollen')];
    if (step === 4) return [q('Temperament, 1 defensive to 5 calm', segmented(SCALE, d.temperament, (v) => save({ temperament: v })), 'temperament'),
      q('Space', segmented([{ value: 'tight', label: 'Tight' }, { value: 'ok', label: 'OK' }, { value: 'roomy', label: 'Roomy' }], d.space, (v) => save({ space: v })), 'space')];
    if (step === 5) {
      const warn = h('div');
      const showWarn = () => warn.replaceChildren(...((d.health || []).some((x) => NOTIFIABLE.includes(x)) ? [h('div', { class: 'callout', role: 'alert' }, icon('alert', 24), h('div', {}, 'Stop and close the hive. This may be a notifiable disease. Contact your regional veterinary authority or bee inspector. Do not move bees, frames or equipment, and do not treat.'))] : []));
      showWarn();
      return [multi(HEALTH, d.health, async (v) => { await save({ health: v }); showWarn(); }), warn];
    }
    if (step === 6) {
      const v = d.varroa || { method: 'sugar roll', count: 0, sample: 300 };
      const out = h('div', { class: 'label' });
      const board = () => v.method === 'drop board';
      const calc = () => {
        v.per100 = board() ? null : Math.round((v.count / v.sample) * 1000) / 10;
        v.perDay = board() ? Math.round((v.count / (v.days || 3)) * 10) / 10 : null;
        out.textContent = board() ? `${fmt.num(v.perDay)} mites per day (natural drop)` : `${fmt.num(v.per100)} mites per 100 bees`;
      };
      const set = (patch) => { Object.assign(v, patch); calc(); save({ varroa: { ...v, counted: true } }); };
      const extra = h('div');
      const showExtra = () => extra.replaceChildren(board()
        ? q('Days the board was in', stepper(v.days || 3, (n) => set({ days: n }), { min: 1, max: 30, label: 'days' }))
        : q('Bees in the sample', segmented([{ value: 150, label: '150' }, { value: 300, label: '300' }], v.sample, (n) => set({ sample: n }))));
      calc(); showExtra();
      return [h('p', { class: 'muted' }, 'Skip with Next if you did not count today.'),
        q('Method', segmented([{ value: 'sugar roll', label: 'Sugar roll' }, { value: 'alcohol wash', label: 'Alcohol wash' }, { value: 'drop board', label: 'Drop board' }], v.method, (m) => { set({ method: m }); showExtra(); })),
        q('Mites counted', stepper(v.count, (n) => set({ count: n }), { max: 500, label: 'mites' })), extra, out];
    }
    if (step === 7) return [multi(ACTIONS, d.actions, (v) => save({ actions: v }))];
    if (step === 8) {
      const thumbs = h('div', { class: 'thumbs' });
      const showThumbs = async () => { thumbs.replaceChildren(); for (const id of d.photoIds || []) { const url = await db.photo.url(id); if (url) thumbs.append(h('img', { src: url, alt: 'Inspection photo' })); } };
      showThumbs();
      const file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: { display: 'none' }, onChange: async (e) => { const f = e.target.files[0]; if (!f) return; const id = await db.photo.save(f); await save({ photoIds: [...(d.photoIds || []), id] }); showThumbs(); } });
      return [h('label', { class: 'btn block', style: { minHeight: '76px', fontSize: '1.25rem' } }, icon('camera', 28), 'Take a photo', file), thumbs,
        q('Note', h('textarea', { class: 'input', style: { fontSize: '1.125rem' }, placeholder: 'Tap here, then use the microphone key on the keyboard to dictate.', value: d.notes || '', onChange: (e) => save({ notes: e.target.value }, true) }))];
    }
    const cells = d.queenCells === 'charged' || d.queenCells === 'capped';
    const suggested = cells ? 6 : d.eggs === false && d.queenSeen === false ? 7 : inSwarmSeason(snap.settings.thresholds) ? 9 : 14;
    if (nextVisit == null) nextVisit = suggested;
    const rows = [['Queen and brood', [d.queenSeen && 'queen seen', d.eggs && 'eggs', d.eggs === false && 'no eggs', d.larvae && 'larvae', d.cappedBrood && 'capped brood'].filter(Boolean).join(', ') || '–'],
      ['Brood', d.framesBrood != null ? `${d.framesBrood} frames, pattern ${d.broodPattern || '–'}` : '–'], ['Queen cells', (d.queenCells || '–') + (d.cellType ? ', ' + d.cellType : '')],
      ['Stores', `honey ${d.storesHoney || '–'}, pollen ${d.storesPollen || '–'}`], ['Temperament', d.temperament ? d.temperament + ' of 5' : '–'], ['Space', d.space || '–'],
      ['Health', (d.health || []).join(', ') || '–'], ['Varroa', d.varroa && d.varroa.counted ? `${d.varroa.count} mites, ${d.varroa.method}` : 'not counted'], ['Actions', (d.actions || []).join(', ') || '–'], ['Photos', String((d.photoIds || []).length)]];
    return [h('dl', { class: 'kv', style: { fontSize: '1.0625rem' } }, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])), d.notes && h('p', {}, d.notes),
      q(`Next visit (suggested: ${suggested} days)`, segmented([5, 7, 9, 14, 21].map((n) => ({ value: n, label: `${n} d` })), nextVisit, (v) => { nextVisit = v; tick(sound); }))];
  }

  async function finish() {
    const { step: _s, startedAt, ...rest } = d;
    const varroa = d.varroa && d.varroa.counted ? { method: d.varroa.method, count: d.varroa.count, sample: d.varroa.sample, per100: d.varroa.per100, days: d.varroa.days || null, perDay: d.varroa.perDay ?? null } : null;
    const final = await db.put('inspections', { ...rest, varroa, draft: false, date: new Date().toISOString(), durationMin: Math.max(1, Math.round((Date.now() - new Date(startedAt)) / 60000)), nextVisitOn: fmt.addDays(nextVisit ?? 9) });
    const created = await advisor.run();
    const mine = created.filter((t) => t.hiveId === final.hiveId);
    go('hives/' + hive.id);
    const close = sheet({
      title: `Hive ${hive.number} saved`,
      content: [mine.length ? h('div', { class: 'col' }, h('div', { class: 'overline' }, 'New tasks from this inspection'), mine.map((t) => h('div', {}, h('b', {}, t.title), h('div', { class: 'small muted' }, t.why)))) : h('p', { class: 'muted' }, 'No new tasks. Next visit ' + fmt.rel(final.nextVisitOn) + '.')],
      actions: [btn('Done', { kind: 'quiet', onClick: () => close() }), btn('Next hive', { kind: 'primary', onClick: () => { close(); go('inspect'); } })]
    });
  }

  function paint() {
    const mins = Math.max(0, Math.round((Date.now() - new Date(d.startedAt)) / 60000));
    const same = prev && STEP_FIELDS[step] && btn('Same as last time', { kind: 'quiet', block: true, onClick: async () => { const patch = {}; for (const k of STEP_FIELDS[step]) patch[k] = prev[k] ?? null; await save(patch); paint(); } });
    el.replaceChildren(...[
      h('div', { class: 'row between', style: { minHeight: '44px' } }, h('b', { style: { fontSize: '1.25rem' } }, `Hive ${hive.number}`), h('span', { class: 'muted', style: { fontWeight: 600 } }, `${mins} min${d.weather ? ' · ' + Math.round(d.weather.tempC) + '°' : ''}`)),
      h('div', {}, h('div', { class: 'small muted', style: { fontWeight: 700, marginBottom: '6px' } }, `Step ${step + 1} of ${STEPS.length}`), h('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Inspection progress', 'aria-valuemin': 1, 'aria-valuemax': STEPS.length, 'aria-valuenow': step + 1 }, h('i', { style: { width: ((step + 1) / STEPS.length) * 100 + '%' } }))),
      h('h1', {}, STEPS[step]),
      ...body().flat().filter(Boolean), same,
      h('div', { class: 'glove-pad' }),
      h('div', { class: 'glovebar' },
        btn(step === 0 ? 'Pause' : 'Back', { onClick: async () => { if (step === 0) { go('inspect'); return; } step--; await save({ step }, true); paint(); } }),
        step === STEPS.length - 1 ? btn('Save', { kind: 'primary', icon: 'check', onClick: finish }) : btn('Next', { kind: 'primary', onClick: async () => { step++; await save({ step }, true); paint(); } }))
    ].flat().filter(Boolean));
    window.scrollTo(0, 0);
  }
  paint();
  return () => { if (lock) lock.release().catch(() => {}); };
}
