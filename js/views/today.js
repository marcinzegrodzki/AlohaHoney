// Today: weather for bees and beekeeper, the next best step, due tasks, hives needing attention.
import { db } from '../db.js';
import { h, icon, btn, card, chip, fmt, brand, toast } from '../ui.js';
import { snapshot, hiveStatus, sortTasks } from '../logic.js';
import * as weather from '../weather.js';
import { seedDemo } from '../seed.js';
import * as advisor from '../advisor.js';
import { go, refresh } from '../nav.js';
import { taskRow, sectionHead } from './parts.js';

function greeting(owner) {
  const hr = new Date().getHours();
  const word = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  return owner ? `${word}, ${owner}` : word;
}

function fillWeather(box, wx, th, place) {
  if (wx.error) { box.replaceChildren(h('div', { class: 'overline' }, 'Weather'), h('p', { class: 'muted' }, wx.error), btn('Try again', { kind: 'quiet', onClick: refresh })); return; }
  const hourNow = wx.hours.find((x) => x.time.slice(0, 13) === (wx.now.time || '').slice(0, 13)) || wx.hours[0];
  const score = weather.bee({ ...hourNow, t: wx.now.t ?? hourNow.t, wind: wx.now.wind ?? hourNow.wind }, th);
  const st = weather.strip(wx, th);
  const win = weather.bestWindow(wx, st.date, th);
  const day = wx.days.find((d) => d.date === st.date) || wx.days[0];
  const pad = (n) => String(n).padStart(2, '0');
  box.replaceChildren(...[
    h('div', { class: 'row between', style: { alignItems: 'flex-start' } },
      h('div', {}, h('div', { class: 'temp' }, Math.round(wx.now.t) + '°'), h('div', { class: 'small muted', style: { marginTop: '4px' } }, `Feels ${Math.round(wx.now.feels)}° · ${weather.describe(wx.now.code).toLowerCase()}`)),
      h('div', { class: 'side' }, chip(weather.FLIGHT_WORDS[score.flight], score.flight >= 2 ? 'gold' : '', score.flight >= 2 ? 'check' : 'x'),
        h('div', { class: 'small muted' }, `Wind ${Math.round(wx.now.wind)} km/h · Rain ${hourNow.rainProb ?? 0}%`, h('br'), `${place} · ${Math.round(day.tMin)}° to ${Math.round(day.tMax)}°`))),
    h('div', { class: 'best' }, h('span', { class: 'small muted' }, `Best time to inspect, ${st.label.toLowerCase()}`), h('b', {}, win ? `${pad(win.start)}:00 to ${pad(win.end)}:00` : 'No good window')),
    h('div', { class: 'bars', role: 'img', 'aria-label': 'Inspection conditions by hour: ' + st.hours.map((x) => `${x.hour}h ${['poor', 'weak', 'fair', 'good'][x.score]}`).join(', ') },
      st.hours.map((x) => h('div', { class: 's' + x.score }, h('i'), x.hour))),
    weather.alerts(wx).map((a) => h('div', { class: 'row small', style: { color: 'var(--alert)', fontWeight: 600 } }, icon('alert', 14, 2.4), a)),
    wx.stale && h('div', { class: 'small muted' }, `Offline. Forecast saved ${fmt.rel(new Date(wx.fetchedAt).toISOString())} at ${fmt.time(new Date(wx.fetchedAt).toISOString())}.`)
  ].flat().filter(Boolean));
}

export async function render(el) {
  const snap = await snapshot();
  const s = snap.settings;
  el.append(h('img', { class: 'floral', src: 'assets/floral.png', alt: '' }));
  el.append(h('div', { class: 'pagehead' }, brand(), h('span', { class: 'small muted' }, fmt.short(new Date()))));
  el.append(h('h1', {}, greeting(s.owner)));

  if (!snap.allHives.length) {
    el.append(card({},
      h('div', { class: 'overline' }, 'Welcome'),
      h('p', {}, 'Your apiary is empty. Add your first hive, or load demo data to look around first. Demo data can be removed again in More.'),
      h('div', { class: 'btnrow' },
        btn('Add my first hive', { kind: 'primary', icon: 'plus', onClick: () => go('hives/new') }),
        btn('Load demo data', { onClick: async () => { await seedDemo(); await advisor.run(); toast('Demo apiary loaded'); refresh(); } }))));
    return;
  }

  const wxBox = card({ class: 'wx', 'aria-label': 'Weather' }, h('div', { class: 'overline' }, 'Weather'), h('p', { class: 'muted' }, 'Loading forecast…'));
  el.append(wxBox);
  weather.get().then((wx) => fillWeather(wxBox, wx, s.thresholds, s.location.name)).catch(() => {});

  const todayIso = fmt.isoDay();
  const due = sortTasks(snap.open.filter((t) => !t.dueOn || t.dueOn <= fmt.addDays(1)));
  const top = due.find((t) => t.source !== 'manual' && t.dueOn && t.dueOn <= todayIso);
  if (top) {
    const hive = top.hiveId && snap.hives.find((x) => x.id === top.hiveId);
    el.append(card({ 'aria-label': 'Next best step' },
      h('div', { class: 'overline' }, 'Next best step'),
      h('p', {}, h('b', {}, top.title + '. '), top.why),
      h('div', { class: 'btnrow' },
        hive ? btn(`Inspect hive ${hive.number}`, { kind: 'primary', href: '#/inspect/' + hive.id }) : btn('Open tasks', { kind: 'primary', href: '#/tasks' }),
        hive && btn('Hive record', { href: '#/hives/' + hive.id }))));
  }

  el.append(sectionHead('Tasks', h('a', { href: '#/tasks', class: 'small', style: { fontWeight: 600 } }, `See all ${snap.open.length}`)));
  el.append(due.length
    ? card({ class: 'flush' }, due.slice(0, 4).map((t) => taskRow(t, snap, refresh)))
    : card({}, h('p', { class: 'muted' }, 'Nothing due today or tomorrow.')));

  const flagged = snap.hives.map((hive) => ({ hive, st: hiveStatus(hive, snap.last(hive.id), snap.open) })).filter((x) => x.st.tone !== 'ok');
  if (flagged.length) {
    el.append(sectionHead('Hives to look at'));
    el.append(card({ class: 'flush' }, flagged.slice(0, 5).map(({ hive, st }) => h('div', { class: 'listrow', style: { paddingLeft: '12px' } },
      h('button', { class: 'rowbtn', type: 'button', onClick: () => go('hives/' + hive.id) },
        h('div', { class: 'title' }, `Hive ${hive.number} · ${hive.name || ''}`),
        h('div', { class: 'meta' }, st.task ? st.task.title : st.label)),
      chip(st.label, st.tone)))));
  }

  if (!s.lastBackupAt || fmt.days(s.lastBackupAt) < -14) {
    el.append(card({}, h('div', { class: 'row' }, icon('save', 20), h('div', { class: 'grow small' }, s.lastBackupAt ? `Last backup ${fmt.rel(s.lastBackupAt)}.` : 'No backup yet.', ' Your records live on this device only.'), btn('Back up', { kind: 'quiet', href: '#/more' }))));
  }
  return db.on((e) => { if (e.store === '*') refresh(); });
}
