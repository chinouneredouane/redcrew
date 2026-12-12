// RedCrew – app state persisted in localStorage (works offline).
import { fetchRoster, diff, startOfDayUTC, hhmm, KINDS, legRoute, dutyRoute, BASE } from './data.js';
import { getWeather, makeBriefing } from './weather.js';

const KEY = 'redcrew.v1';
export const AIRLINES = ['Domestic Airlines'];
/** Company crew portal (AIMS eCrew). Opened in the browser – RedCrew never handles eCrew passwords. */
export const ECREW_URL = 'https://nwecrew.tassiliairlines.com/eCrew/Login?=%2FeCrew%2FDashboard';

const defaults = () => ({
  settings: {
    onboarded: false, staffID: '48213', crewName: '', airline: 'Domestic Airlines',
    utc: false, notifications: true, pro: false, hiddenNotams: [], autoSync: true,
  },
  snapshot: null,        // { fetchedAt, duties }
  history: [],           // previous snapshots (newest first)
  changes: [],
  revision: 0,           // simulated crew-control revisions
  checked: [],           // checked-in duty ids
  archive: [],           // saved briefings
  favorites: ['EGLL', 'KJFK'],
  source: 'demo',        // 'demo' | 'ecrew'
  imported: null,        // { at, label, duties } – roster imported from eCrew (stays on this device)
  queue: [],             // actions made offline, sent when back online: { type, id, at }
  lastSync: null,        // last complete "download everything" run
});


function load() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY)) || {};
    const saved = { ...defaults(), ...stored, settings: { ...defaults().settings, ...stored.settings } };
    if (!AIRLINES.includes(saved.settings.airline)) saved.settings.airline = AIRLINES[0];
    return saved;
  } catch { return defaults(); }
}

export const state = load();
export const ui = { loading: false, error: null, online: navigator.onLine, syncing: null /* step text */ };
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
export const isChecked = id => state.checked.includes(id);
export const unseen = () => state.changes.filter(c => !c.seen).length;

export async function bootstrap() {
  const stale = !state.snapshot || Date.now() - state.snapshot.fetchedAt > 30 * 60 * 1000;
  if (stale) await refresh();
}

export async function refresh({ notifyUser = true } = {}) {
  if (ui.loading) return [];
  ui.loading = true; ui.error = null; save();
  try {
    let fresh;
    if (state.source === 'ecrew' && state.imported) {
      fresh = structuredClone(state.imported.duties); // imported roster: no network needed
    } else {
      if (!navigator.onLine) throw new Error('offline');
      fresh = await fetchRoster(state.settings.staffID, state.revision);
    }
    const found = state.snapshot ? diff(state.snapshot.duties, fresh) : [];
    if (state.snapshot && found.length) state.history = [state.snapshot, ...state.history].slice(0, 6);
    state.snapshot = { fetchedAt: Date.now(), duties: fresh };
    state.changes = [...found, ...state.changes].slice(0, 200);
    if (notifyUser && found.length && state.settings.notifications) notify(found);
    return found;
  } catch {
    ui.error = navigator.onLine ? 'Couldn’t update roster. Showing saved copy.' : 'Offline – showing saved roster.';
    return [];
  } finally {
    ui.loading = false; save();
  }
}

/** Replace the roster with one imported from eCrew. Re-imports are diffed to detect changes. */
export function importRoster(newDuties, label) {
  const wasEcrew = state.source === 'ecrew' && state.snapshot;
  // Merge: a new import replaces the days it covers and keeps earlier/later imported days (e.g. next period).
  let duties = newDuties;
  if (wasEcrew && newDuties.length) {
    const lo = newDuties[0].day, hi = newDuties[newDuties.length - 1].day;
    const kept = state.imported.duties.filter(d => d.day < lo || d.day > hi);
    duties = [...kept, ...newDuties].sort((a, b) => a.day - b.day);
  }
  const found = wasEcrew ? diff(state.snapshot.duties, duties) : [];
  if (wasEcrew && found.length) state.history = [state.snapshot, ...state.history].slice(0, 6);
  if (!wasEcrew) { state.history = []; state.changes = []; state.checked = []; state.archive = []; }
  state.source = 'ecrew';
  state.imported = { at: Date.now(), label, duties };
  state.snapshot = { fetchedAt: Date.now(), duties: structuredClone(duties) };
  state.changes = [...found, ...state.changes].slice(0, 200);
  if (found.length && state.settings.notifications) notify(found);
  save();
  return found;
}

export async function useDemoRoster() {
  Object.assign(state, { source: 'demo', imported: null, snapshot: null, history: [], changes: [], checked: [], archive: [] });
  save();
  return refresh({ notifyUser: false });
}

export async function simulateChange() {
  state.revision += 1;
  return refresh();
}

/** Check-in works offline: it's recorded locally and queued until the connection returns. */
export function checkIn(id) {
  if (!state.checked.includes(id)) state.checked.push(id);
  if (!navigator.onLine) state.queue.push({ type: 'checkin', id, at: Date.now() });
  save();
  return navigator.onLine ? 'sent' : 'queued';
}
export const isQueued = id => state.queue.some(q => q.type === 'checkin' && q.id === id);

// ---------- Offline → online sync ----------
async function flushQueue() {
  if (!state.queue.length) return 0;
  await new Promise(r => setTimeout(r, 400)); // pretend to send to Crew Control
  const n = state.queue.length;
  state.queue = [];
  return n;
}

/** Downloads everything the app needs to work offline: roster, weather, briefings, app update. */
export async function syncAll({ quiet = false } = {}) {
  if (!navigator.onLine || ui.syncing) return null;
  const step = text => { ui.syncing = text; save(); };
  const result = { changes: 0, sent: 0, stations: 0, briefings: 0 };
  try {
    step('Sending queued actions…');
    result.sent = await flushQueue();

    step(state.source === 'ecrew' ? 'Updating roster…' : 'Downloading roster…');
    ui.loading = false;
    result.changes = (await refresh()).length;

    step('Downloading weather…');
    const stations = airportsOfInterest().concat(state.favorites.filter(f => !airportsOfInterest().includes(f)));
    result.stations = (await getWeather(stations, true)).filter(s => !s.sample).length;

    step('Preparing briefings…');
    for (const { leg } of upcomingLegs(3)) {
      const b = await makeBriefing(leg, state.settings.hiddenNotams);
      state.archive = [b, ...state.archive.filter(x => !(x.flightNumber === b.flightNumber && x.departure === b.departure))].slice(0, 30);
      result.briefings++;
    }

    step('Checking for app updates…');
    try { await (await navigator.serviceWorker?.getRegistration())?.update(); } catch { /* offline again */ }

    state.lastSync = Date.now();
    if (!quiet) {
      const parts = [result.sent && `${result.sent} queued sent`, result.changes && `${result.changes} roster changes`, `${result.briefings} briefings`].filter(Boolean);
      window.dispatchEvent(new CustomEvent('toast', { detail: `✓ Up to date · ${parts.join(' · ')}` }));
    }
    return result;
  } finally {
    ui.syncing = null; save();
  }
}

window.addEventListener('online', () => {
  ui.online = true; save();
  if (state.settings.onboarded && state.settings.autoSync) syncAll();
});
window.addEventListener('offline', () => {
  ui.online = false; save();
  window.dispatchEvent(new CustomEvent('toast', { detail: '✈︎ Offline mode – using saved data' }));
});

export function resetData() {
  Object.assign(state, { snapshot: null, history: [], changes: [], revision: 0, checked: [], archive: [], queue: [], lastSync: null, source: 'demo', imported: null });
  save();
}

export function signOut() {
  resetData();
  state.settings.onboarded = false;
  state.settings.crewName = '';
  save();
}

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
  const seen = [BASE];
  for (const { leg } of upcomingLegs()) for (const a of [leg.from, leg.to]) if (!seen.includes(a)) seen.push(a);
  return seen;
}
export const todayKey = () => new Date(startOfDayUTC(Date.now())).toISOString().slice(0, 10);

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
      ? d.legs.map(l => ({ uid: `${l.flightNumber}-${l.dep}`, title: `✈ ${l.flightNumber} ${legRoute(l)}`, s: l.dep, e: l.arr, desc: `${l.aircraft} ${l.reg} · Pairing ${d.pairing}` }))
      : [{ uid: `${d.kind}-${d.id}`, title: KINDS[d.kind].title, s: d.start, e: d.end, desc: '' }];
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

export { hhmm, dutyRoute };
