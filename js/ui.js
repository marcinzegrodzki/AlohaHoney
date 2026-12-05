// Shared UI helpers: element builder, icons, sheets, toasts, form controls, formatting.

const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  hive: '<path d="M3 9l9-5 9 5M4 9h16v5H4zM5 14h14v6H5z"/>',
  frame: '<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M4 9h16M9 9v10M15 9v10"/>',
  tasks: '<path d="M10 6h10M10 12h10M10 18h10M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  dots: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  alert: '<path d="M12 4l9 16H3zM12 10v4M12 17v.5"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  drop: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
  treat: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
  map: '<path d="M9 4l6 2 5-2v14l-5 2-6-2-5 2V6zM9 4v14M15 6v14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  spark: '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  note: '<path d="M5 4h14v16H5zM9 9h6M9 13h6"/>',
  save: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>'
};

export function icon(name, size = 24, stroke = 2) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size);
  s.setAttribute('height', size);
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', stroke);
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('class', 'icon');
  s.innerHTML = ICONS[name] || '';
  return s;
}

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, val] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, val) : (el.style[p] = val);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
}

export function btn(label, opts = {}) {
  const cls = ['btn', opts.kind, opts.block && 'block', opts.tile && 'tile'].filter(Boolean).join(' ');
  const kids = [opts.icon && icon(opts.icon, opts.tile ? 22 : 20), label];
  if (opts.href) return h('a', { class: cls, href: opts.href, 'aria-label': opts.aria }, kids);
  return h('button', { class: cls, type: 'button', onClick: opts.onClick, 'aria-label': opts.aria, disabled: opts.disabled }, kids);
}

export function chip(text, tone, iconName) {
  const auto = { alert: 'alert', ok: 'check', warn: 'clock' }[tone];
  return h('span', { class: 'chip ' + (tone || '') }, (iconName || auto) && icon(iconName || auto, 14, 2.4), text);
}

export function card(attrs, ...kids) {
  return h(attrs && attrs.onClick ? 'button' : 'section', { ...attrs, class: 'card ' + ((attrs && attrs.class) || '') + (attrs && attrs.onClick ? ' tap' : '') }, kids);
}

export function field(label, control, hint) {
  return h('div', { class: 'field' }, h('span', { class: 'label' }, label), control, hint && h('span', { class: 'small muted' }, hint));
}

// Single-choice buttons. options: [{value, label, hint}]
export function segmented(options, value, onChange, cls = '') {
  const wrap = h('div', { class: 'seg ' + cls, role: 'radiogroup' });
  const paint = () => [...wrap.children].forEach((b, i) => b.setAttribute('aria-checked', String(options[i].value === value)));
  options.forEach((o) => wrap.append(h('button', { type: 'button', role: 'radio', onClick: () => { value = o.value; paint(); onChange(value); } }, o.label, o.hint && h('small', {}, o.hint))));
  paint();
  return wrap;
}

// Multi-choice chips. options: [string]
export function multi(options, values, onChange, cls = '') {
  const set = new Set(values || []);
  const wrap = h('div', { class: 'seg chips ' + cls });
  options.forEach((o) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(set.has(o)), onClick: () => { set.has(o) ? set.delete(o) : set.add(o); b.setAttribute('aria-pressed', String(set.has(o))); onChange([...set]); } }, o);
    wrap.append(b);
  });
  return wrap;
}

export function stepper(value, onChange, { min = 0, max = 99, step = 1, label = 'value' } = {}) {
  const out = h('output', {}, fmt.num(value));
  const set = (v) => { value = Math.min(max, Math.max(min, Math.round(v / step) * step)); out.textContent = fmt.num(value); onChange(value); };
  return h('div', { class: 'stepper' },
    h('button', { type: 'button', 'aria-label': 'Less ' + label, onClick: () => set(value - step) }, '−'),
    out,
    h('button', { type: 'button', 'aria-label': 'More ' + label, onClick: () => set(value + step) }, '+'));
}

export function sheet({ title, content, actions = [] }) {
  const root = document.getElementById('sheet-root');
  const opener = document.activeElement;
  const back = h('div', { class: 'sheet-back', onClick: () => close() });
  const box = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet-head' }, h('h2', {}, title), h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Close', onClick: () => close() }, icon('x'))),
    h('div', { class: 'sheet-body' }, content),
    actions.length ? h('div', { class: 'sheet-actions' }, actions) : null);
  const esc = (e) => { if (e.key === 'Escape') close(); };
  function close() { back.remove(); box.remove(); document.removeEventListener('keydown', esc); if (opener && opener.focus) opener.focus(); }
  document.addEventListener('keydown', esc);
  root.append(back, box);
  box.querySelector('button, input, select, textarea')?.focus();
  return close;
}

export function toast(message, { undo, ms = 4000 } = {}) {
  const root = document.getElementById('toast-root');
  const t = h('div', { class: 'toast', role: 'status' }, message, undo && h('button', { type: 'button', onClick: () => { undo(); t.remove(); } }, 'Undo'));
  root.append(t);
  setTimeout(() => t.remove(), ms);
}

export function confirmSheet(message, yesLabel = 'Delete') {
  return new Promise((resolve) => {
    let done = false;
    const close = sheet({
      title: 'Are you sure?', content: h('p', {}, message),
      actions: [btn('Cancel', { kind: 'quiet', onClick: () => { done = true; close(); resolve(false); } }), btn(yesLabel, { kind: 'danger', onClick: () => { done = true; close(); resolve(true); } })]
    });
    document.querySelector('.sheet-back').addEventListener('click', () => { if (!done) resolve(false); });
  });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const fmt = {
  date(iso) { if (!iso) return ''; const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; },
  short(iso) { const d = new Date(iso); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; },
  days(iso) { return Math.round((startOfDay(new Date(iso)) - startOfDay(new Date())) / 864e5); },
  rel(iso) {
    if (!iso) return 'never';
    const n = fmt.days(iso);
    if (n === 0) return 'today';
    if (n === -1) return 'yesterday';
    if (n === 1) return 'tomorrow';
    return n < 0 ? `${-n} days ago` : `in ${n} days`;
  },
  num(n, unit) { if (n == null || Number.isNaN(n)) return '–'; const s = Number.isInteger(n) ? String(n) : n.toFixed(1); return unit ? `${s} ${unit}` : s; },
  time(iso) { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; },
  isoDay(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; },
  addDays(n, from = new Date()) { const d = new Date(from); d.setDate(d.getDate() + n); return fmt.isoDay(d); }
};

export function brand() {
  return h('div', { class: 'brand' }, h('img', { src: 'assets/logo.png', alt: 'Aloha Honey', width: 104, height: 96 }));
}

export function download(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
