// Apiary map, 3D draft. Hives are laid out in rows for now.
// The real arrangement will be mapped from photos of the site in a later build.
import { h, btn, card, chip, fmt, icon } from '../ui.js';
import { snapshot, hiveStatus, inspectionSummary, HIVE_COLOURS } from '../logic.js';

const count = (hive, type) => (hive.boxes || []).filter((b) => b.type === type).length;

export async function render(el) {
  const snap = await snapshot();
  el.append(h('div', { class: 'pagehead' }, h('a', { class: 'backlink', href: '#/more' }, icon('back', 22, 2.4), 'More'), chip('Draft layout', 'warn')));
  el.append(h('h1', {}, 'Apiary'));
  if (!snap.hives.length) { el.append(card({ class: 'empty' }, h('p', {}, 'Add hives to see them here.'), btn('Add hive', { kind: 'primary', href: '#/hives/new' }))); return; }

  const info = snap.hives.map((hive) => ({ hive, last: snap.last(hive.id), st: hiveStatus(hive, snap.last(hive.id), snap.open) }));
  let selected = (info.find((x) => x.st.tone === 'alert') || info[0]).hive.id;
  const rows = Math.ceil(info.length / 5);
  const gap = rows > 3 ? 44 : 58;
  const ground = h('div', { class: 'g' });
  const details = h('div');

  function paint() {
    ground.replaceChildren(
      h('div', { style: { position: 'absolute', left: '8px', top: '10px', width: '248px', height: '10px', background: '#E6DBBD' } }),
      rows <= 3 && h('div', { class: 'hv', style: { left: '150px', top: '24px', width: '92px', height: '64px', '--h': '52px', '--c': '#C39A6B' } }, h('div', { class: 'f' }), h('div', { class: 's' }), h('div', { class: 't', style: { backgroundColor: '#7A4E2D' } })),
      rows <= 3 && h('div', { class: 'b', style: { left: '40px', top: '50px' } }, h('span', { class: 'trunk' }), h('span', { class: 'tree' })),
      h('div', { class: 'b', style: { left: '244px', top: '236px' } }, h('span', { class: 'trunk' }), h('span', { class: 'tree', style: { background: '#2F6A47' } })),
      ...info.map(({ hive, st }, i) => {
        const height = 12 + count(hive, 'brood') * 16 + count(hive, 'super') * 11;
        const x = 14 + (i % 5) * 46;
        const y = 216 - (rows - 1 - Math.floor(i / 5)) * gap;
        return h('div', { class: 'hv', style: { left: x + 'px', top: y + 'px', '--h': height + 'px', '--c': hive.colour || HIVE_COLOURS[0] } },
          hive.id === selected && h('div', { class: 'ring' }), h('div', { class: 'f' }), h('div', { class: 's' }), h('div', { class: 't' }),
          h('div', { class: 'b', style: { left: '13px', top: '15px', '--z': height + 6 + 'px' } },
            h('button', { type: 'button', class: 'pill' + (st.tone === 'alert' ? ' alert' : '') + (hive.id === selected ? ' sel' : ''), 'aria-label': `Hive ${hive.number}, ${st.label}`, onClick: () => { selected = hive.id; paint(); } },
              h('span', {}, hive.number + (st.tone === 'alert' ? ' !' : '')))));
      }));
    const cur = info.find((x) => x.hive.id === selected);
    details.replaceChildren(card({ 'aria-label': 'Selected hive' },
      h('div', { class: 'row between' }, h('h2', {}, `Hive ${cur.hive.number}${cur.hive.name ? ' · ' + cur.hive.name : ''}`), chip(cur.st.label, cur.st.tone)),
      h('p', { class: 'small muted' }, cur.last ? `Inspected ${fmt.rel(cur.last.date)} · ${inspectionSummary(cur.last)}` : 'Not inspected yet'),
      h('div', { class: 'btnrow' }, btn('Open', { href: '#/hives/' + cur.hive.id }), btn('Inspect', { kind: 'primary', href: '#/inspect/' + cur.hive.id }))));
  }
  paint();
  el.append(h('div', { class: 'scene' }, ground));
  el.append(h('div', { class: 'row small muted' }, h('span', { class: 'chip' }, '1'), 'OK', h('span', { class: 'chip alert' }, '4 !'), 'Needs attention'));
  el.append(details);
  el.append(h('p', { class: 'small muted' }, 'Tap a number to select a hive. The layout is a placeholder until your site photos are mapped.'));
}
