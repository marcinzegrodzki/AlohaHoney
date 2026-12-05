// Data layer: IndexedDB with an append-only audit log, soft delete, backup export and import.

const NAME = 'aloha-honey';
const VERSION = 1;
export const STORES = ['hives', 'queens', 'inspections', 'events', 'treatments', 'feedings', 'harvests', 'stock', 'stockMoves', 'tasks', 'flora', 'mapObjects', 'notes', 'weatherLog', 'settings', 'audit', 'photos'];
const NO_AUDIT = new Set(['audit', 'photos', 'weatherLog']);
const SCHEMA = 1;

export const DEFAULT_SETTINGS = {
  id: 'main',
  apiaryName: 'Aloha Honey',
  owner: '',
  location: { name: 'Olešnice', lat: 49.5575, lon: 16.4217 },
  sound: true,
  ai: { mode: 'off', apiKey: '', model: '' },
  lastBackupAt: null,
  thresholds: {
    seasonStart: 4, seasonEnd: 9, swarmStart: 5, swarmEnd: 7,
    inspectDays: 14, inspectDaysSwarm: 9, varroaPer100: 3,
    flightTemp: 12, flightWind: 25,
    inspectTempMin: 15, inspectTempBest: 18, inspectTempMax: 30, inspectWind: 20, inspectRain: 30,
    winterPrepMonth: 10
  }
};

let opening;
const subs = new Set();

function open() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return opening;
}
const wait = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
async function os(name, mode = 'readonly') { return (await open()).transaction(name, mode).objectStore(name); }
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const now = () => new Date().toISOString();
const emit = (e) => subs.forEach((fn) => { try { fn(e); } catch (err) { console.error(err); } });

function diff(before, after) {
  const out = {};
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const k of keys) {
    if (k === 'updatedAt') continue;
    const a = JSON.stringify(before ? before[k] : undefined);
    const b = JSON.stringify(after ? after[k] : undefined);
    if (a !== b) out[k] = [before ? before[k] : undefined, after ? after[k] : undefined];
  }
  return out;
}
async function audit(store, recordId, type, d) {
  if (store === 'settings' && d && d.ai) d = { ...d, ai: ['hidden', 'hidden'] }; // keys never enter the log
  await wait((await os('audit', 'readwrite')).put({ id: uid(), ts: now(), store, recordId, type, diff: d }));
}

async function get(store, id) { return wait((await os(store)).get(id)); }

async function all(store, filter) {
  const rows = (await wait((await os(store)).getAll())).filter((r) => !r.deletedAt);
  return filter ? rows.filter(filter) : rows;
}

async function put(store, record) {
  const before = record.id ? await get(store, record.id) : null;
  const saved = { ...record, id: record.id || uid(), createdAt: (before && before.createdAt) || record.createdAt || now(), updatedAt: now() };
  await wait((await os(store, 'readwrite')).put(saved));
  // Drafts are work in progress: the audit log records the inspection once it is saved.
  const draft = saved.draft === true && (!before || before.draft === true);
  if (!NO_AUDIT.has(store) && !draft) await audit(store, saved.id, before && !before.draft ? 'update' : 'create', diff(before && !before.draft ? before : null, saved));
  emit({ store, id: saved.id, type: before ? 'update' : 'create' });
  return saved;
}

async function remove(store, id) {
  const before = await get(store, id);
  if (!before) return;
  const saved = { ...before, deletedAt: now(), updatedAt: now() };
  await wait((await os(store, 'readwrite')).put(saved));
  if (!NO_AUDIT.has(store)) await audit(store, id, 'delete', { deletedAt: [undefined, saved.deletedAt] });
  emit({ store, id, type: 'delete' });
}

async function restore(store, id) {
  const before = await get(store, id);
  if (!before) return;
  const { deletedAt, ...rest } = before;
  await put(store, rest);
}

async function settings() {
  const rec = (await get('settings', 'main')) || {};
  return { ...DEFAULT_SETTINGS, ...rec, location: { ...DEFAULT_SETTINGS.location, ...(rec.location || {}) }, ai: { ...DEFAULT_SETTINGS.ai, ...(rec.ai || {}) }, thresholds: { ...DEFAULT_SETTINGS.thresholds, ...(rec.thresholds || {}) } };
}
async function saveSettings(patch) { return put('settings', { ...(await settings()), ...patch, id: 'main' }); }

// Demo data carries demo: true and can be removed in one go.
async function clearDemo() {
  let n = 0;
  const stamp = now();
  for (const s of STORES) {
    if (s === 'audit' || s === 'settings') continue;
    const store = await os(s, 'readwrite');
    const rows = await wait(store.getAll());
    // Soft delete, so the removal also reaches the other devices at the next sync.
    for (const r of rows) if (r.demo && !r.deletedAt) { store.put({ ...r, deletedAt: stamp, updatedAt: stamp }); n++; }
  }
  await audit('*', 'demo', 'delete', { cleared: [n, 0] });
  emit({ store: '*', type: 'clear' });
  return n;
}

const toDataUrl = (blob) => new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); });

async function exportAll({ photos = false, forSync = false } = {}) {
  const stores = {};
  for (const s of STORES) {
    if (s === 'photos' && !photos) continue;
    const rows = await wait((await os(s)).getAll());
    if (s === 'photos') stores[s] = await Promise.all(rows.map(async (p) => ({ ...p, blob: undefined, dataUrl: await toDataUrl(p.blob) })));
    else if (s === 'settings') stores[s] = rows.map((r) => ({ ...r, ai: { ...(r.ai || {}), apiKey: '' } })); // secrets never leave the device
    else stores[s] = rows;
  }
  if (!forSync) await saveSettings({ lastBackupAt: now() });
  return JSON.stringify({ app: NAME, schema: SCHEMA, exportedAt: now(), stores });
}

async function importAll(json, { mode = 'merge', quiet = false } = {}) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (!data || data.app !== NAME || !data.stores) throw new Error('This file is not an Aloha Honey backup.');
  if (data.schema > SCHEMA) throw new Error('This backup comes from a newer version of the app.');
  const counts = { added: 0, updated: 0, skipped: 0 };
  for (const s of STORES) {
    const rows = data.stores[s];
    if (!rows) continue;
    const store = await os(s, 'readwrite');
    if (mode === 'replace' && s !== 'audit') store.clear();
    const existing = mode === 'replace' ? [] : await wait(store.getAll());
    const byId = new Map(existing.map((r) => [r.id, r]));
    for (let r of rows) {
      if (s === 'photos' && r.dataUrl) r = { id: r.id, createdAt: r.createdAt, blob: await (await fetch(r.dataUrl)).blob() };
      const old = byId.get(r.id);
      if (s === 'settings' && old) r = { ...r, ai: { ...(r.ai || {}), apiKey: (old.ai && old.ai.apiKey) || '' }, lastBackupAt: old.lastBackupAt || r.lastBackupAt || null };
      if (!old) { (await os(s, 'readwrite')).put(r); counts.added++; }
      else if ((r.updatedAt || '') > (old.updatedAt || '')) { (await os(s, 'readwrite')).put(r); counts.updated++; }
      else counts.skipped++;
    }
  }
  if (!quiet) await audit('*', 'import', 'create', { imported: [0, counts.added + counts.updated], mode: [undefined, mode] });
  if (!quiet || counts.added + counts.updated > 0) emit({ store: '*', type: 'import' });
  return counts;
}

// Photos are resized to 1280px JPEG before saving.
async function savePhoto(file) {
  let blob = file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
  } catch (e) { /* keep the original file */ }
  const id = uid();
  await wait((await os('photos', 'readwrite')).put({ id, createdAt: now(), blob }));
  return id;
}
async function photoUrl(id) { const p = await get('photos', id); return p ? URL.createObjectURL(p.blob) : null; }

export const db = {
  ready: open(), get, all, put, remove, restore, settings, saveSettings, clearDemo, exportAll, importAll,
  on(fn) { subs.add(fn); return () => subs.delete(fn); },
  photo: { save: savePhoto, url: photoUrl },
  auditLog: async (limit = 200) => (await wait((await os('audit')).getAll())).sort((a, b) => (a.ts < b.ts ? 1 : -1)).slice(0, limit)
};
export default db;
