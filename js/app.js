// Boot, router and tab bar.
import { db } from './db.js';
import { h, icon, card, btn } from './ui.js';
import * as advisor from './advisor.js';
import * as sync from './sync.js';
import * as today from './views/today.js';
import * as hives from './views/hives.js';
import * as inspect from './views/inspect.js';
import * as tasks from './views/tasks.js';
import * as map from './views/map.js';
import * as more from './views/more.js';

const routes = { today, hives, inspect, tasks, map, more };
const TABS = [['today', 'Today', 'sun'], ['hives', 'Hives', 'hive'], ['inspect', 'Inspect', 'frame'], ['tasks', 'Tasks', 'tasks'], ['more', 'More', 'dots']];
let cleanup = null;

function paintTabs(active) {
  const nav = document.getElementById('tabs');
  nav.replaceChildren(...TABS.map(([id, label, ic]) => id === 'inspect'
    ? h('a', { class: 'fab', href: '#/inspect', 'aria-label': 'Start inspection', 'aria-current': active === id ? 'page' : null }, icon(ic, 28))
    : h('a', { href: '#/' + id, 'aria-current': active === id ? 'page' : null }, icon(ic, 24, active === id ? 2 : 1.8), label)));
}

async function render() {
  const [name = 'today', param] = location.hash.replace(/^#\/?/, '').split('/');
  const key = routes[name] ? name : 'today';
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  document.body.classList.remove('immersive');
  // A fresh container per render: a slow earlier render can never paint over a newer one.
  const old = document.getElementById('view');
  const el = h('main', { id: 'view', tabindex: '-1' });
  old.replaceWith(el);
  paintTabs(key === 'map' ? 'more' : key);
  try {
    const done = await routes[key].render(el, param ? decodeURIComponent(param) : undefined);
    if (el.isConnected) cleanup = typeof done === 'function' ? done : null;
    else if (typeof done === 'function') done();
  } catch (err) {
    console.error(err);
    el.append(card({}, h('h2', {}, 'Something went wrong'), h('p', { class: 'muted' }, String(err.message || err)), btn('Back to Today', { href: '#/today' })));
  }
  window.scrollTo(0, 0);
}

async function boot() {
  await db.ready;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  try { await advisor.run(); } catch (e) { console.error(e); }
  window.addEventListener('hashchange', render);
  await render();
  sync.auto(async () => { try { await advisor.run(); } catch (e) { console.error(e); } if (!document.body.classList.contains('immersive')) render(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
