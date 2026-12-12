// RedCrew – data layer: airports, deterministic mock roster, diffing.

export const DAY = 86_400_000;
export const BASE = 'EIDW';

export const AIRPORTS = [
  { icao: 'EIDW', iata: 'DUB', name: 'Dublin', city: 'Dublin', lat: 53.4213, lon: -6.2701 },
  { icao: 'EGLL', iata: 'LHR', name: 'Heathrow', city: 'London', lat: 51.47, lon: -0.4543 },
  { icao: 'LFPG', iata: 'CDG', name: 'Charles de Gaulle', city: 'Paris', lat: 49.0097, lon: 2.5479 },
  { icao: 'EHAM', iata: 'AMS', name: 'Schiphol', city: 'Amsterdam', lat: 52.3105, lon: 4.7683 },
  { icao: 'LEMD', iata: 'MAD', name: 'Barajas', city: 'Madrid', lat: 40.4983, lon: -3.5676 },
  { icao: 'LEBL', iata: 'BCN', name: 'El Prat', city: 'Barcelona', lat: 41.2974, lon: 2.0833 },
  { icao: 'LIRF', iata: 'FCO', name: 'Fiumicino', city: 'Rome', lat: 41.8003, lon: 12.2389 },
  { icao: 'EDDF', iata: 'FRA', name: 'Frankfurt', city: 'Frankfurt', lat: 50.0379, lon: 8.5622 },
  { icao: 'LPPT', iata: 'LIS', name: 'Humberto Delgado', city: 'Lisbon', lat: 38.7742, lon: -9.1342 },
  { icao: 'DAAG', iata: 'ALG', name: 'Houari Boumediene', city: 'Algiers', lat: 36.691, lon: 3.2154 },
  { icao: 'KJFK', iata: 'JFK', name: 'John F. Kennedy', city: 'New York', lat: 40.6413, lon: -73.7781 },
  { icao: 'KBOS', iata: 'BOS', name: 'Logan', city: 'Boston', lat: 42.3656, lon: -71.0096 },
  // Algeria (domestic network) – coordinates approximate
  { icao: 'DAOO', iata: 'ORN', name: 'Es Sénia', city: 'Oran', lat: 35.6239, lon: -0.6212 },
  { icao: 'DABC', iata: 'CZL', name: 'Mohamed Boudiaf', city: 'Constantine', lat: 36.276, lon: 6.6204 },
  { icao: 'DABB', iata: 'AAE', name: 'Rabah Bitat', city: 'Annaba', lat: 36.8222, lon: 7.8092 },
  { icao: 'DAUH', iata: 'HME', name: 'Oued Irara', city: 'Hassi Messaoud', lat: 31.673, lon: 6.1404 },
  { icao: 'DAAT', iata: 'TMR', name: 'Aguenar', city: 'Tamanrasset', lat: 22.8115, lon: 5.4511 },
  { icao: 'DAAV', iata: 'GJL', name: 'Ferhat Abbas', city: 'Jijel', lat: 36.7951, lon: 5.8736 },
  { icao: 'DAAE', iata: 'BJA', name: 'Soummam', city: 'Béjaïa', lat: 36.712, lon: 5.0699 },
  { icao: 'DAON', iata: 'TLM', name: 'Zenata', city: 'Tlemcen', lat: 35.0167, lon: -1.45 },
  { icao: 'DAUE', iata: 'ELG', name: 'El Golea', city: 'El Menia', lat: 30.5713, lon: 2.8596 },
  { icao: 'DAUU', iata: 'OGX', name: 'Ain Beida', city: 'Ouargla', lat: 31.9172, lon: 5.4128 },
  { icao: 'DAUZ', iata: 'IAM', name: 'Zarzaitine', city: 'In Amenas', lat: 28.0515, lon: 9.6429 },
  { icao: 'DAUA', iata: 'AZR', name: 'Touat', city: 'Adrar', lat: 27.8376, lon: -0.1864 },
  { icao: 'DAUK', iata: 'TGR', name: 'Sidi Mahdi', city: 'Touggourt', lat: 33.0678, lon: 6.0887 },
  { icao: 'DAAP', iata: 'VVZ', name: 'Takhamalt', city: 'Illizi', lat: 26.7235, lon: 8.6225 },
  { icao: 'DAUG', iata: 'GHA', name: 'Noumérat', city: 'Ghardaïa', lat: 32.3841, lon: 3.7941 },
  { icao: 'DAUB', iata: 'BSK', name: 'Mohamed Khider', city: 'Biskra', lat: 34.7933, lon: 5.7382 },
  { icao: 'DAUI', iata: 'INZ', name: 'In Salah', city: 'In Salah', lat: 27.251, lon: 2.512 },
  { icao: 'DAOF', iata: 'TIN', name: 'Commandant Ferradj', city: 'Tindouf', lat: 27.7004, lon: -8.1671 },
  { icao: 'DAUT', iata: 'TMX', name: 'Cheikh Sidi Ameur', city: 'Timimoun', lat: 29.2371, lon: 0.276 },
  { icao: 'DABT', iata: 'BLJ', name: 'Mostépha Ben Boulaid', city: 'Batna', lat: 35.7521, lon: 6.3086 },
  { icao: 'DAAS', iata: 'QSF', name: '8 Mai 1945', city: 'Sétif', lat: 36.1781, lon: 5.3245 },
  { icao: 'DAOR', iata: 'CBH', name: 'Boudghene Ben Ali Lotfi', city: 'Béchar', lat: 31.6457, lon: -2.2699 },
  { icao: 'DAAJ', iata: 'DJG', name: 'Tiska', city: 'Djanet', lat: 24.2928, lon: 9.4524 },
  { icao: 'DABS', iata: 'TEE', name: 'Cheikh Larbi Tébessi', city: 'Tébessa', lat: 35.4316, lon: 8.1207 },
  { icao: 'DAFH', iata: 'HRM', name: 'Tilrempt', city: "Hassi R'Mel", lat: 32.9304, lon: 3.3115 },
  { icao: 'DAUL', iata: 'LOO', name: 'Molay Ahmed Medeghri', city: 'Laghouat', lat: 33.7644, lon: 2.9283 },
  { icao: 'DAOY', iata: 'EBH', name: 'El Bayadh', city: 'El Bayadh', lat: 33.7217, lon: 1.0925 },
  { icao: 'DAOB', iata: 'TID', name: 'Abdelhafid Boussouf', city: 'Tiaret', lat: 35.3411, lon: 1.4632 },
  // International (Tassili-style network)
  { icao: 'LFML', iata: 'MRS', name: 'Provence', city: 'Marseille', lat: 43.4393, lon: 5.2214 },
  { icao: 'LFLL', iata: 'LYS', name: 'Saint-Exupéry', city: 'Lyon', lat: 45.7256, lon: 5.0811 },
  { icao: 'LFPO', iata: 'ORY', name: 'Orly', city: 'Paris', lat: 48.7262, lon: 2.3652 },
  { icao: 'LTFM', iata: 'IST', name: 'Istanbul', city: 'Istanbul', lat: 41.2753, lon: 28.7519 },
  { icao: 'DTTA', iata: 'TUN', name: 'Carthage', city: 'Tunis', lat: 36.851, lon: 10.2272 },
];
const BY_ICAO = Object.fromEntries(AIRPORTS.map(a => [a.icao, a]));
const BY_IATA = Object.fromEntries(AIRPORTS.map(a => [a.iata, a]));
/** IATA → ICAO when known, otherwise the code unchanged. */
export const toICAO = code => BY_IATA[code]?.icao ?? (BY_ICAO[code] ? code : code);
export const isKnownIATA = code => !!BY_IATA[code];
export const airport = icao => BY_ICAO[(icao || '').toUpperCase()];
export const iata = icao => BY_ICAO[icao]?.iata ?? icao;

export function distanceKm(a, b) {
  const x = airport(a), y = airport(b);
  if (!x || !y) return 800;
  const r = d => d * Math.PI / 180;
  const h = Math.sin(r(y.lat - x.lat) / 2) ** 2 +
    Math.cos(r(x.lat)) * Math.cos(r(y.lat)) * Math.sin(r(y.lon - x.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// ---------- Deterministic PRNG (FNV-1a seed + mulberry32) ----------
export function rng(seed) {
  let h = 2166136261 >>> 0;
  for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

// ---------- Time helpers (everything is UTC ms) ----------
export const dayKey = ms => new Date(ms).toISOString().slice(0, 10);
export const startOfDayUTC = ms => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
export const startOfMonthUTC = ms => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
export const addMonthsUTC = (ms, n) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1); };

const pad = n => String(n).padStart(2, '0');
export const hhmm = (ms, utc) => {
  const d = new Date(ms);
  return utc ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}Z` : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const duration = ms => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)}:${pad(m % 60)}`; };

// ---------- Roster model ----------
export const KINDS = {
  flight:   { title: 'Flight Duty',     icon: '✈︎', color: 'var(--accent)', working: true },
  standby:  { title: 'Home Standby',    icon: '☎︎', color: '#f59e0b', working: true },
  reserve:  { title: 'Airport Reserve', icon: '⌂', color: '#eab308', working: true },
  training: { title: 'Training',        icon: '🎓', color: '#a855f7', working: true },
  off:      { title: 'Day Off',         icon: '☾', color: '#8e8e93', working: false },
  leave:    { title: 'Annual Leave',    icon: '☀︎', color: '#14b8a6', working: false },
};
export const ROLES = { CPT: 'Captain', FO: 'First Officer', PUR: 'Purser', CC: 'Cabin Crew' };

export const legRoute = l => `${iata(l.from)} → ${iata(l.to)}`;
export const dutyRoute = d => d.legs.length
  ? [d.legs[0].from, ...d.legs.map(l => l.to)].map(iata).join(' → ')
  : KINDS[d.kind].title;
export const blockTime = d => d.legs.reduce((s, l) => s + (l.arr - l.dep), 0);

export function legSignature(l) {
  return `${l.flightNumber} ${legRoute(l)} ${hhmm(l.dep, true)}-${hhmm(l.arr, true)}`;
}
export function dutySignature(d) {
  if (d.kind === 'flight') return 'FLT ' + d.legs.map(legSignature).join(' | ');
  if (KINDS[d.kind].working) return `${d.kind.toUpperCase()} ${hhmm(d.start, true)}-${hhmm(d.end, true)}`;
  return d.kind.toUpperCase();
}

// ---------- Generation ----------
const FIRST = ['Aoife', 'Liam', 'Sofia', 'Karim', 'Niamh', 'Lucas', 'Yasmine', 'Conor', 'Elena', 'Mateo', 'Sara', 'Owen', 'Amira', 'Jonas', 'Clara', 'Rayan'];
const LAST = ['Byrne', 'Martin', 'Rossi', 'Benali', 'Kelly', 'Dubois', 'Haddad', 'Walsh', 'García', 'Novak', 'Silva', 'Murphy', 'Larsen', 'Costa', 'Meyer', 'Doyle'];

function makeCrew(r) {
  return ['CPT', 'FO', 'PUR', 'CC', 'CC', 'CC'].map(role => ({
    id: String(int(r, 10000, 99999)), name: `${pick(r, FIRST)} ${pick(r, LAST)}`, role,
  }));
}

function makeLeg(from, to, dep, r) {
  const km = distanceKm(from, to);
  const minutes = Math.round(km / 800 * 60 + 25);
  const block = Math.floor(minutes / 5) * 5 * 60000;
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  return {
    flightNumber: `RC${int(r, 100, 999)}`, from, to, dep, arr: dep + block,
    aircraft: km > 3000 ? 'A330-300' : pick(r, ['A320neo', 'A321neo']),
    reg: 'EI-' + [0, 1, 2].map(() => pick(r, letters)).join(''),
  };
}

const simple = (kind, day, h0 = 0, h1 = 24) =>
  ({ id: dayKey(day), kind, day, start: day + h0 * 3600000, end: day + h1 * 3600000, legs: [], crew: [] });

export function generate(seed, start, end) {
  const r = rng(seed);
  const dests = AIRPORTS.slice(0, 12).map(a => a.icao).filter(i => i !== BASE);
  const out = [];
  let day = start;
  const add = d => { if (d.day < end) out.push(d); };
  const next = () => { day += DAY; };

  while (day < end) {
    const roll = int(r, 0, 9);
    if (roll <= 4) {
      const length = pick(r, [1, 1, 2, 3, 4]);
      const code = `P${int(r, 1000, 9999)}`;
      const crew = makeCrew(r);
      let origin = BASE;
      for (let i = 0; i < length; i++) {
        const isLast = i === length - 1;
        let dep = day + int(r, 6, 15) * 3600000 + pick(r, [0, 15, 30, 45]) * 60000;
        let legs;
        if (length === 1) {
          const dest = pick(r, dests);
          const out1 = makeLeg(origin, dest, dep, r);
          legs = [out1, makeLeg(dest, BASE, out1.arr + 50 * 60000, r)];
        } else {
          const dest = isLast ? BASE : pick(r, dests.filter(d => d !== origin));
          legs = [makeLeg(origin, dest, dep, r)];
          origin = dest;
        }
        const layover = isLast ? null : legs[legs.length - 1].to;
        add({
          id: dayKey(day), kind: 'flight', day,
          start: legs[0].dep - 3600000, end: legs[legs.length - 1].arr + 1800000,
          pairing: code, pairingDay: i + 1, pairingLength: length,
          legs, crew, layover, hotel: layover ? `${airport(layover)?.city ?? layover} Airport Hotel` : null,
        });
        next();
      }
      for (let k = int(r, 1, 2); k > 0; k--) { add(simple('off', day)); next(); }
    } else if (roll === 5) { add(simple('standby', day, 5, 17)); next(); }
    else if (roll === 6) { add(simple('reserve', day, 6, 14)); next(); }
    else if (roll === 7) { add(simple('training', day, 8, 16)); next(); }
    else if (int(r, 0, 99) < 12) { for (let k = 0; k < 3; k++) { add(simple('leave', day)); next(); } }
    else { add(simple('off', day)); next(); }
  }
  return out;
}

/** Simulated crew-control change for a given revision number. */
export function mutate(duties, revision, now = Date.now()) {
  const r = rng(`rev-${revision}`);
  const today = startOfDayUTC(now);
  const future = duties.map((d, i) => [d, i]).filter(([d]) => d.day > today);
  const flights = future.filter(([d]) => d.kind === 'flight');
  const offs = future.filter(([d]) => d.kind === 'off');
  const type = int(r, 0, 2);
  if (type === 0 && flights.length) {
    const [, i] = pick(r, flights);
    const shift = pick(r, [-60, -30, 45, 90]) * 60000;
    const d = duties[i];
    d.legs = d.legs.map(l => ({ ...l, dep: l.dep + shift, arr: l.arr + shift }));
    d.start += shift; d.end += shift;
  } else if (type === 1 && offs.length) {
    const [d, i] = pick(r, offs);
    duties[i] = simple('standby', d.day, 6, 18);
  } else if (flights.length) {
    const [, i] = pick(r, flights);
    duties[i].legs[0] = { ...duties[i].legs[0], flightNumber: `RC${int(r, 100, 999)}`, reg: `EI-FN${pick(r, ['A', 'B', 'C'])}` };
  }
}

export async function fetchRoster(staffID, revision) {
  await new Promise(res => setTimeout(res, 500)); // feels like a network call
  const start = startOfMonthUTC(Date.now());
  const duties = generate(staffID, start, addMonthsUTC(start, 2));
  for (let rev = 1; rev <= revision; rev++) mutate(duties, rev);
  return duties;
}

/** Day-by-day comparison over the window both rosters cover, from today on. */
export function diff(oldD, newD, now = Date.now()) {
  if (!oldD.length || !newD.length) return [];
  const lo = Math.max(oldD[0].day, newD[0].day, startOfDayUTC(now));
  const hi = Math.min(oldD[oldD.length - 1].day, newD[newD.length - 1].day);
  const o = Object.fromEntries(oldD.map(d => [d.id, d]));
  const n = Object.fromEntries(newD.map(d => [d.id, d]));
  const ids = [...new Set([...Object.keys(o), ...Object.keys(n)])].sort();
  const out = [];
  for (const id of ids) {
    const a = o[id], b = n[id];
    const day = (b ?? a).day;
    if (day < lo || day > hi) continue;
    const base = { id: crypto.randomUUID?.() ?? String(Math.random()), detectedAt: now, dutyId: id, day, seen: false };
    if (a && b && dutySignature(a) !== dutySignature(b)) out.push({ ...base, kind: 'modified', before: dutySignature(a), after: dutySignature(b) });
    else if (!a && b) out.push({ ...base, kind: 'added', after: dutySignature(b) });
    else if (a && !b) out.push({ ...base, kind: 'removed', before: dutySignature(a) });
  }
  return out;
}
