// Navigation helpers kept apart from app.js so views can import them without a cycle.
export function go(path) {
  const target = '#/' + path;
  if (location.hash === target) refresh();
  else location.hash = target;
}
export function refresh() { window.dispatchEvent(new HashChangeEvent('hashchange')); }
