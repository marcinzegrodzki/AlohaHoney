// Forecast from Open-Meteo (free, no key) plus beekeeping scores for flight and inspection.
import { db } from './db.js';

const KEY = 'ah.weather';
const MAX_AGE = 30 * 60 * 1000;

const CODES = [[0, 'Clear'], [3, 'Partly cloudy'], [48, 'Fog'], [57, 'Drizzle'], [67, 'Rain'], [77, 'Snow'], [82, 'Showers'], [86, 'Snow showers'], [99, 'Thunderstorm']];
export const describe = (code) => (CODES.find(([max]) => code <= max) || CODES[0])[1];

function shape(raw) {
  const hr = raw.hourly;
  const hours = hr.time.map((time, i) => ({
    time, hour: Number(time.slice(11, 13)), date: time.slice(0, 10), t: hr.temperature_2m[i], wind: hr.wind_speed_10m[i], gust: hr.wind_gusts_10m[i],
    rainProb: hr.precipitation_probability ? hr.precipitation_probability[i] : 0, precip: hr.precipitation[i], uv: hr.uv_index ? hr.uv_index[i] : null, isDay: hr.is_day ? hr.is_day[i] === 1 : true
  }));
  const d = raw.daily;
  const days = d.time.map((date, i) => ({ date, tMin: d.temperature_2m_min[i], tMax: d.temperature_2m_max[i], rain: d.precipitation_sum[i], sunrise: d.sunrise[i], sunset: d.sunset[i], windMax: d.wind_speed_10m_max[i] }));
  const c = raw.current || {};
  return { now: { t: c.temperature_2m, feels: c.apparent_temperature, wind: c.wind_speed_10m, humidity: c.relative_humidity_2m, code: c.weather_code, precip: c.precipitation, time: c.time }, hours, days };
}

export async function get({ force = false } = {}) {
  const s = await db.settings();
  const { lat, lon } = s.location;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* no cache */ }
  const sameSpot = cached && cached.lat === lat && cached.lon === lon;
  if (!force && sameSpot && Date.now() - cached.fetchedAt < MAX_AGE) return { ...cached.data, fetchedAt: cached.fetchedAt, stale: false };
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m' +
    '&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m,uv_index,is_day' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset,wind_speed_10m_max' +
    '&wind_speed_unit=kmh&timezone=auto&forecast_days=7';
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Weather service answered ' + res.status);
    const data = shape(await res.json());
    const fetchedAt = Date.now();
    localStorage.setItem(KEY, JSON.stringify({ lat, lon, fetchedAt, data }));
    const today = data.days[0];
    if (today) db.put('weatherLog', { id: today.date, date: today.date, tMin: today.tMin, tMax: today.tMax, rainMm: today.rain, windMax: today.windMax }).catch(() => {});
    return { ...data, fetchedAt, stale: false };
  } catch (err) {
    if (sameSpot) return { ...cached.data, fetchedAt: cached.fetchedAt, stale: true };
    return { error: navigator.onLine === false ? 'You are offline and no forecast is saved yet.' : 'The forecast could not be loaded.' };
  }
}

// Scores 0 to 3 with plain-language reasons. e: {t, wind, rainProb, precip, isDay, hour}
export function bee(e, th) {
  const reasons = [];
  let flight = 3;
  if (!e.isDay) { flight = 0; reasons.push('dark'); }
  if (e.precip > 0.1) { flight = 0; reasons.push('rain'); }
  if (e.t < th.flightTemp - 2) { flight = 0; reasons.push('too cold to fly'); }
  else if (e.t < th.flightTemp) { flight = Math.min(flight, 1); reasons.push('cold'); }
  else if (e.t < th.flightTemp + 3) flight = Math.min(flight, 2);
  if (e.wind > th.flightWind + 10) { flight = 0; reasons.push('strong wind'); }
  else if (e.wind > th.flightWind) { flight = Math.min(flight, 1); reasons.push('windy'); }

  let inspect = 3;
  if (!e.isDay || e.precip > 0.1 || e.t < th.inspectTempMin - 1 || e.wind > th.inspectWind + 10 || e.rainProb > 60) inspect = 0;
  else {
    if (e.t < th.inspectTempMin + 1 || e.wind > th.inspectWind + 5 || e.rainProb > th.inspectRain + 10) inspect = 1;
    else if (e.t < th.inspectTempBest || e.t > th.inspectTempMax || e.wind > th.inspectWind || e.rainProb > th.inspectRain || e.hour < 10 || e.hour > 17) inspect = 2;
  }
  if (e.t > 32) reasons.push('heat: take water and breaks');
  return { flight, inspect, reasons };
}

export const FLIGHT_WORDS = ['No flying', 'Little flying', 'Fair flying', 'Good flying'];

// Best continuous inspection window on a date (YYYY-MM-DD). Returns {start, end, score} or null.
export function bestWindow(wx, date, th) {
  const hours = wx.hours.filter((x) => x.date === date).map((x) => ({ ...x, s: bee(x, th).inspect }));
  let best = null;
  for (const min of [3, 2]) {
    let run = null;
    for (const x of [...hours, { s: -1 }]) {
      if (x.s >= min) run = run ? { ...run, end: x.hour + 1 } : { start: x.hour, end: x.hour + 1, score: min };
      else { if (run && (!best || run.end - run.start > best.end - best.start)) best = run; run = null; }
    }
    if (best) return best;
  }
  return null;
}

// Eight hours to draw: the rest of today, or tomorrow's working day when today is over.
export function strip(wx, th) {
  const nowHour = new Date().getHours();
  const today = wx.days[0] && wx.days[0].date;
  const tomorrow = wx.days[1] && wx.days[1].date;
  const useTomorrow = nowHour >= 16;
  const date = useTomorrow ? tomorrow : today;
  const from = useTomorrow ? 9 : Math.min(Math.max(nowHour, 8), 12);
  const hours = wx.hours.filter((x) => x.date === date && x.hour >= from && x.hour < from + 8).map((x) => ({ hour: x.hour, score: bee(x, th).inspect }));
  return { label: useTomorrow ? 'Tomorrow' : 'Today', date, hours };
}

export function alerts(wx) {
  const out = [];
  const t = wx.days[0];
  const n = wx.days[1];
  if (t && t.tMin <= 0) out.push('Frost tonight');
  if (n && n.tMin <= -8) out.push('Hard frost tomorrow night');
  if (t && t.tMax >= 32) out.push('Heat today: check water and shade');
  if (t && t.windMax >= 50) out.push('Strong wind: check roofs and straps');
  const wet = wx.days.slice(0, 4).filter((d) => d.rain >= 5).length;
  if (wet >= 4) out.push('Long rain spell: bees confined');
  return out;
}
