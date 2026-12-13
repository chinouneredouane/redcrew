// RedCrew – app state persisted in localStorage (works offline).
// The roster comes only from the crew member's own eCrew account (AIMS); there is no demo data.
import { diff, startOfDayUTC, hhmm, KINDS, legRoute, dutyRoute, toICAO } from './data.js';
import { getWeather, makeBriefing } from './weather.js';
import { parseAny } from './importer.js';

const KEY = 'redcrew.v1';
export const AIRLINE = 'Domestic Airlines';
/** Company crew portal (AIMS eCrew). Opened in the browser – RedCrew never handles eCrew passwords. */
export const ECREW_URL = 'https://nwecrew.tassiliairlines.com/eCrew/Dashboard';
export const ECREW_SCHEDULE_URL = 'https://nwecrew.tassiliairlines.com/eCrew/CrewSchedule';

const defaults = () => ({
  settings: { onboarded: false, utc: false, notifications: true, autoSync: true },
  profile: null,         // { name, staff, rank, base, fleet } read from eCrew
  source: 'none',        // 'none' | 'ecrew'
  imported: null,        // { at, label, duties } – last eCrew import (stays on this device)
  snapshot: null,        // { fetchedAt, duties } – what the app shows
  history: [],           // previous versions of the roster (newest first)
  changes: [],           // detected differences between imports
  archive: [],           // saved briefings
  favorites: [],         // extra weather stations (ICAO)
  lastSync: null,
  cloud: { passphrase: '', updated: 0, checkedAt: 0, error: null }, // automatic sync via GitHub Actions
});

function load() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY)) || {};
    const s = { ...defaults(), ...stored, settings: { ...defaults().settings, ...stored.settings } };
    // Migration: drop any demo data from earlier versions.
    if (s.source !== 'ecrew' || !s.imported) {
      Object.assign(s, { source: 'none', imported: null, snapshot: null, history: [], changes: [], archive: [] });
    }
    s.cloud = { ...defaults().cloud, ...(stored.cloud || {}) };
    s.favorites = (s.favorites || []).filter(f => /^[A-Z]{4}$/.test(f) && !['EGLL', 'KJFK'].includes(f));
    delete s.revision; delete s.queue; delete s.checked;
    return s;
  } catch { return defaults(); }
}

export const state = load();
export const ui = { loading: false, error: null, online: navigator.onLine, syncing: null };
const listeners = new Set();
export const subscribe = fn => listeners.add(fn);

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota */ }
  listeners.forEach(fn => fn());
}
export function saveQuiet() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota */ }
}

export const duties = () => state.snapshot?.duties ?? [];
export const hasRoster = () => state.source === 'ecrew' && duties().length > 0;
export const unseen = () => state.changes.filter(c => !c.seen).length;
export const homeBase = () => toICAO(state.profile?.base || 'ALG');

export async function bootstrap() { /* roster is local; nothing to fetch */ }

/** Re-reads the saved eCrew import (used after app updates / migrations). */
export async function refresh() {
  if (!state.imported) return [];
  state.snapshot = { fetchedAt: state.imported.at, duties: structuredClone(state.imported.duties) };
  save();
  return [];
}

/**
 * Saves a roster read from eCrew. A new import replaces the days it covers and keeps other
 * imported days (e.g. the next period). Differences with the saved roster are listed as changes.
 */
export function importRoster(newDuties, label, profile) {
  const had = state.source === 'ecrew' && state.snapshot;
  let merged = newDuties;
  if (had && newDuties.length) {
    const lo = newDuties[0].day, hi = newDuties[newDuties.length - 1].day;
    merged = [...state.imported.duties.filter(d => d.day < lo || d.day > hi), ...newDuties].sort((a, b) => a.day - b.day);
  }
  const found = had ? diff(state.snapshot.duties, merged) : [];
  if (had && found.length) state.history = [state.snapshot, ...state.history].slice(0, 6);
  state.source = 'ecrew';
  state.imported = { at: Date.now(), label, duties: merged };
  state.snapshot = { fetchedAt: Date.now(), duties: structuredClone(merged) };
  state.changes = [...found, ...state.changes].slice(0, 200);
  if (profile) state.profile = { ...state.profile, ...profile };
  state.settings.onboarded = true;
  if (found.length && state.settings.notifications) notify(found);
  save();
  return found;
}

/** Removes the roster and profile from this device. */
export function disconnect() {
  Object.assign(state, defaults());
  save();
}

// ---------- Automatic sync (GitHub Actions → encrypted file → this phone) ----------
export const CLOUD_URL = 'https://raw.githubusercontent.com/chinouneredouane/redcrew/main/web/data/roster.enc';
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function decryptRoster(file, passphrase) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(file.salt), iterations: file.iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(file.iv) }, key, b64(file.ct));
  return new TextDecoder().decode(plain);
}

/** Downloads the encrypted roster published by the eCrew sync and imports it if it changed. */
export async function cloudSync({ force = false } = {}) {
  if (!state.cloud.passphrase || !navigator.onLine) return null;
  try {
    const res = await fetch(`${CLOUD_URL}?t=${Date.now()}`, { cache: 'no-store' });
    state.cloud.checkedAt = Date.now();
    if (res.status === 404) { state.cloud.error = 'Waiting for the first eCrew sync'; save(); return null; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const file = await res.json();
    if (!force && file.updated <= state.cloud.updated && state.source === 'ecrew') { state.cloud.error = null; save(); return []; }
    let text;
    try { text = await decryptRoster(file, state.cloud.passphrase); }
    catch { state.cloud.error = 'Wrong passphrase'; save(); return null; }
    const r = parseAny(text);
    if (!r.duties.length) throw new Error('empty roster');
    state.cloud.updated = file.updated; state.cloud.error = null;
    return importRoster(r.duties, 'eCrew auto-sync', r.profile);
  } catch (e) {
    state.cloud.error = navigator.onLine ? `Sync check failed (${e.message})` : null; save();
    return null;
  }
}

// ---------- Background refresh of weather & briefings ----------
export async function syncAll({ quiet = false } = {}) {
  if (!navigator.onLine || ui.syncing || !hasRoster()) return null;
  const step = text => { ui.syncing = text; save(); };
  const result = { stations: 0, briefings: 0 };
  try {
    step('Downloading weather…');
    const stations = [...new Set([...airportsOfInterest(), ...state.favorites])];
    result.stations = (await getWeather(stations, true)).filter(s => !s.sample).length;

    step('Preparing briefings…');
    for (const { leg } of upcomingLegs(3)) {
      const b = await makeBriefing(leg);
      state.archive = [b, ...state.archive.filter(x => !(x.flightNumber === b.flightNumber && x.departure === b.departure))].slice(0, 30);
      result.briefings++;
    }

    step('Checking for app updates…');
    try { await (await navigator.serviceWorker?.getRegistration())?.update(); } catch { /* offline again */ }

    state.lastSync = Date.now();
    if (!quiet) window.dispatchEvent(new CustomEvent('toast', { detail: `✓ Weather & ${result.briefings} briefings updated` }));
    return result;
  } finally {
    ui.syncing = null; save();
  }
}

window.addEventListener('online', () => {
  ui.online = true; save();
  if (state.settings.onboarded) cloudSync().then(() => state.settings.autoSync && syncAll());
});
window.addEventListener('offline', () => {
  ui.online = false; save();
  window.dispatchEvent(new CustomEvent('toast', { detail: '✈︎ Offline – your roster is saved on this phone' }));
});

// ---------- Queries ----------
export const dutiesInMonth = monthStart => {
  const d = new Date(monthStart);
  return duties().filter(x => {
    const y = new Date(x.day);
    return y.getUTCFullYear() === d.getUTCFullYear() && y.getUTCMonth() === d.getUTCMonth();
  });
};
export const pairing = code => duties().filter(d => d.pairing === code);
export const nextDuty = () => duties().find(d => KINDS[d.kind].working && d.end > Date.now());
export function upcomingLegs(days = 7) {
  const now = Date.now(), limit = now + days * 86_400_000;
  return duties().flatMap(d => d.legs.map((leg, i) => ({ duty: d, leg, index: i })))
    .filter(x => x.leg.arr > now && x.leg.dep < limit);
}
export function airportsOfInterest() {
  const seen = [homeBase()];
  for (const { leg } of upcomingLegs()) for (const a of [leg.from, leg.to]) if (!seen.includes(a) && /^[A-Z]{4}$/.test(a)) seen.push(a);
  return seen;
}
export const todayKey = () => new Date(startOfDayUTC(Date.now())).toISOString().slice(0, 10);
/** Data range covered by the import, e.g. to show "published until". */
export function coverage() {
  const d = duties();
  return d.length ? { from: d[0].day, to: d[d.length - 1].day } : null;
}

// ---------- Notifications ----------
export async function requestNotifications() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  try { return (await Notification.requestPermission()) === 'granted'; } catch { return false; }
}

async function notify(changes) {
  const title = changes.length === 1 ? 'Roster changed' : `${changes.length} roster changes`;
  const body = changes.length === 1 ? (changes[0].after ?? 'Duty removed') : 'Open RedCrew to review the changes.';
  window.dispatchEvent(new CustomEvent('toast', { detail: `🔔 ${title}` }));
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' });
    else new Notification(title, { body });
  } catch { /* not supported */ }
}

// ---------- Calendar export (.ics) ----------
const icsDate = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export async function exportICS(list) {
  const events = [];
  for (const d of list.filter(x => KINDS[x.kind].working)) {
    const items = d.kind === 'flight'
      ? [{ uid: `duty-${d.id}`, title: `✈ ${d.label || ''} ${dutyRoute(d)}`.trim(), s: d.start, e: d.end,
        desc: `Report ${hhmm(d.start, true)} · Debrief ${hhmm(d.end, true)}${d.hotel ? ` · Hotel: ${d.hotel}` : ''}` }]
      : [{ uid: `${d.kind}-${d.id}`, title: d.label || KINDS[d.kind].title, s: d.start, e: d.end, desc: '' }];
    for (const it of items) {
      events.push(['BEGIN:VEVENT', `UID:${it.uid}@redcrew`, `DTSTAMP:${icsDate(Date.now())}`,
        `DTSTART:${icsDate(it.s)}`, `DTEND:${icsDate(it.e)}`, `SUMMARY:${it.title}`, `DESCRIPTION:${it.desc}`, 'END:VEVENT'].join('\r\n'));
    }
  }
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RedCrew//EN', ...events, 'END:VCALENDAR'].join('\r\n');
  const file = new File([ics], 'redcrew-roster.ics', { type: 'text/calendar' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'RedCrew roster' }); return events.length; } catch { /* cancelled */ }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  document.body.appendChild(a); a.click(); a.remove();
  return events.length;
}

export { hhmm, dutyRoute, legRoute };
