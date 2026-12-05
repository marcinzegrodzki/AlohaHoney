// More: apiary settings, backup, demo data, audit log, and what is coming next.
import { db } from '../db.js';
import { h, icon, btn, card, fmt, sheet, toast, field, download, confirmSheet } from '../ui.js';
import { seedDemo } from '../seed.js';
import * as advisor from '../advisor.js';
import { refresh } from '../nav.js';
import { sectionHead } from './parts.js';
import * as sync from '../sync.js';

function auditSheet(rows) {
  sheet({
    title: 'Change history',
    content: [h('p', { class: 'small muted' }, 'Every create, change and delete is recorded here and cannot be edited.'),
      rows.length ? rows.map((r) => h('div', { class: 'small' }, h('b', {}, `${r.type} · ${r.store}`), h('div', { class: 'muted' }, `${fmt.date(r.ts)} ${fmt.time(r.ts)} · ${Object.keys(r.diff || {}).slice(0, 5).join(', ')}`))) : h('p', { class: 'muted' }, 'No changes yet.')]
  });
}

export async function render(el) {
  const s = await db.settings();
  const hives = await db.all('hives');
  const hasDemo = hives.some((x) => x.demo);
  const v = { owner: s.owner, name: s.location.name, lat: s.location.lat, lon: s.location.lon, apiKey: s.ai.apiKey };
  const input = (key, attrs = {}) => h('input', { class: 'input', value: v[key] ?? '', onInput: (e) => (v[key] = e.target.value), ...attrs });
  const latIn = input('lat', { type: 'number', step: 'any', inputmode: 'decimal' });
  const lonIn = input('lon', { type: 'number', step: 'any', inputmode: 'decimal' });

  el.append(h('div', { class: 'pagehead' }, h('h1', {}, 'More')));
  el.append(card({ onClick: () => (location.hash = '#/map'), style: { flexDirection: 'row', alignItems: 'center' } }, icon('map', 28), h('div', { class: 'grow' }, h('b', {}, 'Apiary map'), h('div', { class: 'small muted' }, '3D draft of your hives')), icon('next', 20)));

  el.append(sectionHead('Apiary'));
  el.append(card({},
    field('Your first name (for the greeting)', input('owner', { autocomplete: 'given-name' })),
    field('Place name', input('name')),
    h('div', { class: 'row' }, h('div', { class: 'grow' }, field('Latitude', latIn)), h('div', { class: 'grow' }, field('Longitude', lonIn))),
    h('div', { class: 'btnrow' },
      btn('Use my position', { kind: 'quiet', icon: 'pin', onClick: () => {
        if (!navigator.geolocation) { toast('This device does not share its position'); return; }
        navigator.geolocation.getCurrentPosition((p) => { v.lat = +p.coords.latitude.toFixed(4); v.lon = +p.coords.longitude.toFixed(4); latIn.value = v.lat; lonIn.value = v.lon; toast('Position set. Tap Save.'); }, () => toast('Position not available'));
      } }),
      btn('Save', { kind: 'primary', onClick: async () => {
        const lat = Number(v.lat); const lon = Number(v.lon);
        if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) { toast('Check latitude and longitude'); return; }
        await db.saveSettings({ owner: String(v.owner || '').trim(), location: { name: String(v.name || '').trim() || 'My apiary', lat, lon } });
        localStorage.removeItem('ah.weather'); toast('Saved');
      } })),
    h('p', { class: 'small muted' }, 'The location drives the forecast and the inspection window on Today.')));

  el.append(sectionHead('Your data'));
  el.append(card({},
    h('p', { class: 'small muted' }, `Records are stored on this device only. ${s.lastBackupAt ? 'Last backup ' + fmt.rel(s.lastBackupAt) + '.' : 'No backup made yet.'} To move data to your iPad, export here and import there.`),
    h('div', { class: 'btnrow' },
      btn('Export backup', { kind: 'primary', icon: 'save', onClick: async () => { download(`aloha-honey-backup-${fmt.isoDay()}.json`, await db.exportAll({ photos: true })); toast('Backup file created'); } }),
      h('label', { class: 'btn quiet' }, 'Import backup', h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' }, onChange: async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { const c = await db.importAll(await f.text(), { mode: 'merge' }); await advisor.run(); toast(`Imported: ${c.added} new, ${c.updated} updated`); refresh(); } catch (err) { toast(err.message); }
      } }))),
    h('div', { class: 'btnrow' },
      hasDemo
        ? btn('Remove demo data', { kind: 'danger', onClick: async () => { if (await confirmSheet('Remove all demo records? Your own records stay.', 'Remove')) { await db.clearDemo(); await advisor.run(); toast('Demo data removed'); refresh(); } } })
        : btn('Load demo data', { kind: 'quiet', onClick: async () => { await seedDemo(); await advisor.run(); toast('Demo apiary loaded'); refresh(); } }),
      btn('Change history', { kind: 'quiet', icon: 'note', onClick: async () => auditSheet(await db.auditLog(80)) }))));

  const sc = sync.config();
  const sv = { repo: sc.repo || '', token: sc.token || '', device: sc.device || '' };
  const sin = (key, attrs = {}) => h('input', { class: 'input', value: sv[key], onInput: (e) => (sv[key] = e.target.value), autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', ...attrs });
  const status = h('p', { class: 'small muted' }, sc.lastError ? 'Last attempt failed: ' + sc.lastError : sc.lastSyncAt ? `Last synced ${fmt.rel(sc.lastSyncAt)} at ${fmt.time(sc.lastSyncAt)}.` : 'Not set up on this device yet.');
  el.append(sectionHead('Sync between devices'));
  el.append(card({},
    h('p', { class: 'small muted' }, 'Each device keeps working offline. When it is online it merges with a private file in your own GitHub repository, so iPhone, iPad and laptop stay the same. Photos stay on the device that took them.'),
    field('Repository (owner/name)', sin('repo', { placeholder: 'yourname/aloha-honey-data' })),
    field('Access token, or a setup code from another device', sin('token', { type: 'password', autocomplete: 'off', placeholder: 'github_pat_… or ah1.…' }), 'Stored on this device only.'),
    field('Name of this device', sin('device', { placeholder: 'iPhone' })),
    h('div', { class: 'btnrow' },
      btn('Save and sync now', { kind: 'primary', onClick: async () => {
        // A setup code from another device fills in repository and token in one paste.
        const code = [sv.token, sv.repo].map((x) => String(x).trim()).find((x) => x.startsWith('ah1.'));
        if (code) { try { const c = JSON.parse(atob(code.slice(4))); sv.repo = c.repo; sv.token = c.token; } catch (e) { toast('That setup code is not complete'); return; } }
        sync.saveConfig({ repo: sv.repo.trim().replace(/^https:\/\/github.com\//, '').replace(/\/$/, ''), token: sv.token.trim(), device: sv.device.trim() || 'device' });
        status.textContent = 'Syncing…';
        try { const p = await sync.syncNow(); await advisor.run(); toast(`Synced: ${p.added} new, ${p.updated} updated`); refresh(); } catch (err) { status.textContent = 'Sync failed: ' + err.message; toast('Sync failed'); }
      } }),
      btn('Copy setup code', { kind: 'quiet', disabled: !sync.configured(), onClick: async () => {
        const c = sync.config();
        const code = 'ah1.' + btoa(JSON.stringify({ repo: c.repo, token: c.token }));
        try { await navigator.clipboard.writeText(code); toast('Setup code copied. Paste it into the token field on your other device.'); }
        catch (e) { sheet({ title: 'Setup code', content: [h('p', { class: 'small muted' }, 'Copy this and paste it into the token field on your other device.'), h('textarea', { class: 'input', readonly: true, value: code })] }); }
      } }),
      btn('How to set up', { kind: 'quiet', onClick: () => sheet({ title: 'Set up sync, once', content: [h('ol', { style: { margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '8px' } },
        ['On github.com, create a private repository, for example aloha-honey-data. Tick "Add a README" so it is not empty.',
          'Open Settings > Developer settings > Personal access tokens > Fine-grained tokens and generate a token.',
          'Repository access: only that repository. Permissions: Contents, read and write. Pick a long expiry.',
          'Copy the token. On each device, enter the repository name and the token here and tap Save and sync now.',
          'From then on sync runs by itself when the app opens, when the connection returns, and after changes.'].map((t) => h('li', {}, t)))] }) })),
    status));

  el.append(sectionHead('AI'));
  el.append(card({},
    h('p', { class: 'small muted' }, 'Photo analysis and advice inside the app arrive in the next build. You can already store your Anthropic API key here. It stays on this device.'),
    field('API key', input('apiKey', { type: 'password', autocomplete: 'off', placeholder: 'sk-ant-…' })),
    btn('Save key', { kind: 'quiet', onClick: async () => { await db.saveSettings({ ai: { ...s.ai, apiKey: String(v.apiKey || '').trim(), mode: v.apiKey ? 'api' : 'off' } }); toast('Key saved on this device'); } })));

  el.append(sectionHead('Coming next'));
  el.append(card({ class: 'flush' }, [['Stock, harvest and feeding plan', 'Honey, wax, feed and jars with a full movement history'], ['Flora and bloom calendar', 'What is flowering around the apiary, year by year'], ['Seasons and reports', 'Season comparison and printable treatment records'], ['AI and voice', 'Frame photo checks, spoken answers, week planning'], ['Real apiary map', 'Your site, mapped from photos']]
    .map(([t, m]) => h('div', { class: 'listrow', style: { paddingLeft: '16px' } }, h('div', { class: 'grow' }, h('div', { class: 'title' }, t), h('div', { class: 'meta' }, m))))));
  el.append(h('p', { class: 'small muted' }, 'Aloha Honey apiary app · build 0.3 · advice supports your judgement and never replaces a product label or a vet.'));
}
