// Sync between devices through a private GitHub repository that the beekeeper owns.
// Every device works offline on its own copy. When online, it pulls the shared file, merges record by
// record (the newer change wins, deletes travel as soft deletes) and pushes the result back.
// The token and the AI key never leave the device. Photos stay on the device that took them.
import { db } from './db.js';

const KEY = 'ah.sync';
const DIRTY = 'ah.sync.dirty';
const FILE = 'apiary-data.json';
const API = 'https://api.github.com';

export function config() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
export function saveConfig(patch) { localStorage.setItem(KEY, JSON.stringify({ ...config(), ...patch })); }
export const configured = () => { const c = config(); return Boolean(c.token && c.repo); };

function encode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

function gh(path, opts = {}) {
  return fetch(API + path, { ...opts, headers: { Authorization: 'Bearer ' + config().token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) } });
}

async function run() {
  if (!configured()) throw new Error('Sync is not set up yet.');
  if (navigator.onLine === false) throw new Error('You are offline. Sync runs when you are back online.');
  const c = config();
  const file = `/repos/${c.repo}/contents/${FILE}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    let sha = null;
    let pulled = { added: 0, updated: 0, skipped: 0 };
    const res = await gh(file);
    if (res.status === 401 || res.status === 403) throw new Error('GitHub refused the token. It needs read and write access to Contents on that repository.');
    if (res.ok) {
      const meta = await res.json();
      sha = meta.sha;
      const text = meta.content ? decode(meta.content) : await (await gh(file, { headers: { Accept: 'application/vnd.github.raw+json' } })).text();
      pulled = await db.importAll(text, { mode: 'merge', quiet: true });
    } else if (res.status !== 404) throw new Error('GitHub answered ' + res.status + '.');
    if (sha && localStorage.getItem(DIRTY) !== '1') { saveConfig({ lastSyncAt: new Date().toISOString(), lastError: null }); return pulled; }
    localStorage.removeItem(DIRTY);
    const put = await gh(file, { method: 'PUT', body: JSON.stringify({ message: 'Apiary sync from ' + (c.device || 'a device'), content: encode(await db.exportAll({ forSync: true })), ...(sha ? { sha } : {}) }) });
    if (put.ok) { saveConfig({ lastSyncAt: new Date().toISOString(), lastError: null }); return pulled; }
    localStorage.setItem(DIRTY, '1');
    if (put.status === 404) throw new Error('Repository not found. Check the name, and that the token can reach it.');
    if (put.status !== 409 && put.status !== 422) throw new Error('GitHub answered ' + put.status + '.');
  }
  throw new Error('Another device was syncing at the same moment. Try again.');
}

let running = null;
export function syncNow() {
  if (!running) running = run().catch((err) => { saveConfig({ lastError: err.message }); throw err; }).finally(() => { running = null; });
  return running;
}

// Background sync: at start, when the connection returns, and shortly after local changes.
export function auto(onPulled) {
  let timer = null;
  const quiet = () => { if (configured() && navigator.onLine !== false) syncNow().then((p) => { if (p.added + p.updated > 0 && onPulled) onPulled(p); }).catch(() => {}); };
  db.on((e) => {
    if (e.type === 'import' || e.store === 'weatherLog') return;
    localStorage.setItem(DIRTY, '1');
    clearTimeout(timer);
    timer = setTimeout(quiet, 20000);
  });
  window.addEventListener('online', quiet);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && localStorage.getItem(DIRTY) === '1') quiet(); });
  quiet();
}
