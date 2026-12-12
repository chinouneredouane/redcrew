// RedCrew – METAR decoding, flight category, live weather with offline fallback.
import { airport, iata, dayKey, rng } from './data.js';

export const CATEGORY_COLORS = { VFR: '#22c55e', MVFR: '#3b82f6', IFR: '#ef4444', LIFR: '#d946ef', '—': '#8e8e93' };

export function flightCategory(visSM, ceilFt) {
  if (visSM == null && ceilFt == null) return '—';
  const vis = visSM ?? 10, ceil = ceilFt ?? Infinity;
  if (ceil < 500 || vis < 1) return 'LIFR';
  if (ceil < 1000 || vis < 3) return 'IFR';
  if (ceil <= 3000 || vis <= 5) return 'MVFR';
  return 'VFR';
}

const fraction = s => {
  const c = s.replace(/^[MP]/, '');
  const [n, d] = c.split('/');
  return d ? Number(n) / Number(d) : Number(c);
};
const signed = s => s.startsWith('M') ? -Number(s.slice(1)) : Number(s);

export function decodeMETAR(raw) {
  const d = { clouds: [], cavok: false };
  const tokens = [];
  for (const t of raw.trim().split(/\s+/)) {
    if (['RMK', 'TEMPO', 'BECMG', 'NOSIG'].includes(t)) break;
    tokens.push(t);
  }
  tokens.forEach((t, i) => {
    let m;
    if (t === 'CAVOK') { d.cavok = true; d.visSM = 10; }
    else if ((m = t.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
      const f = m[4] === 'MPS' ? 1.944 : 1;
      d.windDir = m[1] === 'VRB' ? null : Number(m[1]);
      d.windKt = Math.round(Number(m[2]) * f);
      d.gustKt = m[3] ? Math.round(Number(m[3]) * f) : null;
    } else if (t.endsWith('SM') && d.visSM == null) {
      let v = fraction(t.slice(0, -2));
      const prev = Number(tokens[i - 1]);
      if (t.includes('/') && Number.isInteger(prev) && prev < 10 && /^\d$/.test(tokens[i - 1])) v += prev;
      d.visSM = v;
    } else if ((m = t.match(/^(\d{4})(NDV)?$/)) && d.visSM == null) {
      const metres = Number(m[1]);
      d.visSM = metres >= 9999 ? 10 : metres / 1609.34;
    } else if ((m = t.match(/^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)(CB|TCU)?$/))) {
      if (m[2] !== '///') {
        const base = Number(m[2]) * 100;
        d.clouds.push(`${m[1]} ${base} ft${m[3] ? ' ' + m[3] : ''}`);
        if (['BKN', 'OVC', 'VV'].includes(m[1])) d.ceilFt = Math.min(d.ceilFt ?? Infinity, base);
      }
    } else if ((m = t.match(/^(M?\d{2})\/(M?\d{2})?$/))) {
      d.tempC = signed(m[1]); d.dewC = m[2] ? signed(m[2]) : null;
    } else if (/^[QA]\d{4}$/.test(t)) {
      d.qnh = t[0] === 'Q' ? `${t.slice(1)} hPa` : `${t.slice(1, 3)}.${t.slice(3)} inHg`;
    }
  });
  d.category = flightCategory(d.visSM, d.cavok ? null : d.ceilFt);
  d.windText = d.windKt == null ? '—' : d.windKt === 0 ? 'Calm'
    : `${d.windDir == null ? 'VRB' : String(d.windDir).padStart(3, '0') + '°'} ${d.windKt}${d.gustKt ? 'G' + d.gustKt : ''} kt`;
  d.visText = d.cavok ? 'CAVOK' : d.visSM == null ? '—' : d.visSM >= 6 ? '10+ km'
    : `${(d.visSM * 1.609).toFixed(d.visSM * 1.609 < 5 ? 1 : 0)} km`;
  d.ceilText = d.cavok || d.ceilFt == null ? 'None' : `${d.ceilFt} ft`;
  return d;
}

export function tafLines(raw) {
  const lines = []; let cur = [];
  for (const t of raw.split(/\s+/)) {
    if (/^(FM\d|TEMPO|BECMG|PROB)/.test(t) && cur.length && !cur[cur.length - 1].startsWith('PROB')) {
      lines.push(cur.join(' ')); cur = [];
    }
    cur.push(t);
  }
  if (cur.length) lines.push(cur.join(' '));
  return lines;
}

// ---------- Fetching ----------
const API = 'https://aviationweather.gov/api/data';
const TTL = 10 * 60 * 1000;
const WX_KEY = 'redcrew.wx';
// icao -> { station, at }. Saved to localStorage so real reports survive offline relaunches.
const cache = new Map((() => { try { return Object.entries(JSON.parse(localStorage.getItem(WX_KEY)) || {}); } catch { return []; } })());
function persist() {
  const real = [...cache].filter(([, v]) => !v.station.sample);
  try { localStorage.setItem(WX_KEY, JSON.stringify(Object.fromEntries(real))); } catch { /* quota */ }
}
export const savedStations = () => [...cache.values()].filter(v => !v.station.sample).length;

function sample(icao) {
  const s = [
    `${icao} 121230Z 24012KT 9999 FEW030 SCT045 09/04 Q1018 NOSIG`,
    `${icao} 121230Z 19018G28KT 6000 -RA BKN012 OVC025 11/09 Q1004`,
    `${icao} 121230Z 00000KT 0400 FG VV002 03/03 Q1027`,
    `${icao} 121230Z 31008KT CAVOK 14/02 Q1021`,
  ];
  const raw = s[[...icao].reduce((a, c) => a + c.charCodeAt(0), 0) % s.length];
  return {
    icao, sample: true,
    metar: { raw, name: airport(icao)?.name, decoded: decodeMETAR(raw) },
    taf: { raw: `TAF ${icao} 121100Z 1212/1318 23012KT 9999 SCT030 TEMPO 1214/1218 5000 SHRA BKN014 BECMG 1300/1302 30008KT` },
  };
}

async function getJSON(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(res.status);
    const text = await res.text();
    return text ? JSON.parse(text) : [];
  } finally { clearTimeout(timer); }
}

export async function getWeather(icaos, force = false) {
  const ids = [...new Set(icaos.map(i => i.toUpperCase()))].sort();
  const stale = ids.filter(id => force || !cache.has(id) || cache.get(id).station.sample || Date.now() - cache.get(id).at > TTL);
  if (stale.length && navigator.onLine) {
    try {
      const q = `ids=${stale.join(',')}&format=json`;
      const [metars, tafs] = await Promise.all([getJSON(`${API}/metar?${q}`), getJSON(`${API}/taf?${q}`)]);
      for (const id of stale) {
        const m = metars.find(x => x.icaoId === id);
        const t = tafs.find(x => x.icaoId === id);
        cache.set(id, {
          at: Date.now(),
          station: {
            icao: id,
            metar: m?.rawOb ? { raw: m.rawOb, name: m.name, observed: m.obsTime ? m.obsTime * 1000 : null, decoded: decodeMETAR(m.rawOb) } : null,
            taf: t?.rawTAF ? { raw: t.rawTAF } : null,
          },
        });
      }
      persist();
    } catch { /* offline or blocked by CORS – fall through to saved data */ }
  }
  // Nothing saved for a station → sample data so the UI still works.
  for (const id of ids) if (!cache.has(id)) cache.set(id, { at: 0, station: sample(id) });
  return ids.map(id => {
    const { station, at } = cache.get(id);
    return { ...station, savedAt: station.sample ? null : at, stale: !station.sample && Date.now() - at > TTL };
  });
}

// ---------- Briefings ----------
export const NOTAM_CATEGORIES = {
  Runway: '🛣', Taxiway: '↱', Navaid: '📡', Lighting: '💡', Obstacle: '⚠︎', Airspace: '◌', Procedure: '☰',
};

export function mockNOTAMs(icao) {
  const r = rng(icao + dayKey(Date.now()));
  const templates = [
    ['Runway', 'RWY 10/28 CLSD 0100-0500 DUE TO MAINT', true],
    ['Taxiway', 'TWY B BTN B2 AND B4 CLSD', false],
    ['Navaid', 'ILS RWY 28 GP U/S', true],
    ['Lighting', 'RWY 16 APCH LGT U/S', false],
    ['Obstacle', 'CRANE 2.1NM E OF ARP 320FT AMSL, LGTD', false],
    ['Airspace', 'TEMPO RESTRICTED AREA ACTIVE SFC-FL095', false],
    ['Procedure', 'RNP APCH RWY 34 NOT AVBL', false],
  ];
  const shuffled = templates.map(t => [r(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const n = 2 + Math.floor(r() * 4);
  return shuffled.slice(0, n).map(([category, text, critical], i) =>
    ({ id: `${icao}-A${1000 + i}/26`, icao, category, text, critical }));
}

export async function makeBriefing(leg, hidden = []) {
  const wx = await getWeather([leg.from, leg.to]);
  const dep = wx.find(s => s.icao === leg.from), arr = wx.find(s => s.icao === leg.to);
  const notams = [...mockNOTAMs(leg.from), ...mockNOTAMs(leg.to)].filter(n => !hidden.includes(n.category));
  const sections = [];
  for (const [label, st] of [['Departure', dep], ['Arrival', arr]]) {
    if (!st?.metar) continue;
    const d = st.metar.decoded;
    let body = `${iata(st.icao)} is ${d.category}. Wind ${d.windText}, visibility ${d.visText}, ceiling ${d.ceilText}.`;
    if (d.tempC != null) body += ` Temperature ${d.tempC}°C.`;
    if (st.taf && /TEMPO|PROB/.test(st.taf.raw)) body += ' Forecast includes temporary deteriorations – review the TAF.';
    sections.push({ title: `${label} weather`, icon: '⛅︎', body });
  }
  const critical = notams.filter(n => n.critical);
  sections.push({
    title: 'NOTAMs', icon: '📄',
    body: critical.length ? critical.map(n => `${iata(n.icao)}: ${n.text}`).join(' ') : `${notams.length} NOTAMs shown, none flagged as critical.`,
  });

  const cats = [dep, arr].map(s => s?.metar?.decoded.category).filter(Boolean);
  const lines = [];
  if (cats.includes('LIFR') || cats.includes('IFR')) lines.push('Instrument conditions expected – check alternates and fuel.');
  else if (cats.includes('MVFR')) lines.push('Marginal conditions at one end; generally workable.');
  else if (cats.length) lines.push('Good weather at both ends.');
  const gust = Math.max(0, ...[dep, arr].map(s => s?.metar?.decoded.gustKt ?? 0));
  if (gust >= 25) lines.push(`Gusts up to ${gust} kt – brief crosswind technique.`);
  lines.push(critical.length ? `${critical.length} critical NOTAM${critical.length > 1 ? 's' : ''} to review.` : 'No critical NOTAMs.');

  return {
    id: crypto.randomUUID?.() ?? String(Date.now()), createdAt: Date.now(),
    flightNumber: leg.flightNumber, route: `${iata(leg.from)} → ${iata(leg.to)}`, departure: leg.dep,
    summary: lines.join(' '), sections, notams,
  };
}

export const spokenText = b =>
  [`Briefing for ${b.flightNumber}, ${b.route.replace('→', 'to')}.`, b.summary, ...b.sections.map(s => `${s.title}. ${s.body}`)].join(' ');
