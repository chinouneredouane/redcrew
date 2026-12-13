// RedCrew – turn an eCrew (AIMS) roster export into RedCrew duties.
// Everything runs on the device: the roster text never leaves the phone.
//
// Accepts: text copied from the eCrew "Crew Schedule" page, a saved PDF of it,
// a saved web page (.html), plain text, or a calendar file (.ics).
// The parser is tolerant: it looks for dates, flight numbers, airport codes,
// times and duty codes (English + French), line by line.
import { toICAO, isKnownIATA, dayKey, DAY, distanceKm } from './data.js';

const MONTHS = {
  jan: 0, janv: 0, janvier: 0, january: 0, feb: 1, fev: 1, fevr: 1, fevrier: 1, february: 1,
  mar: 2, mars: 2, march: 2, apr: 3, avr: 3, avril: 3, april: 3, may: 4, mai: 4,
  jun: 5, juin: 5, june: 5, jul: 6, juil: 6, juillet: 6, july: 6, aug: 7, aou: 7, aout: 7, august: 7,
  sep: 8, sept: 8, septembre: 8, september: 8, oct: 9, octobre: 9, october: 9,
  nov: 10, novembre: 10, november: 10, dec: 11, decembre: 11, december: 11,
};
const WEEKDAYS = /^(mon|tue|wed|thu|fri|sat|sun|lun|mar|mer|jeu|ven|sam|dim)[a-z]*\.?$/i;

const DUTY_CODES = [
  ['off', /^(OFF|DO|RDO|X|REPOS|RP|FREE|DAY ?OFF|OF)$/],
  ['leave', /^(AL|LVE|LEAVE|VAC|CONGE|CA|ANL|HOL|SICK|SCK|MAL)$/],
  ['standby', /^(SBY|STBY|HSBY|HSB|SB|HS|STANDBY|ASTREINTE|AST)$/],
  ['reserve', /^(RES|RSV|ASBY|ASB|AS|RESERVE|AR)$/],
  ['training', /^(SIM|TRG|TRN|GRD|CRM|SEP|CBT|TRAINING|COURSE|FORMATION|FORM|LPC|OPC|LC|MED|OFFICE|OFC)$/],
];

// Words that look like airport codes but aren't.
const NOT_AIRPORTS = new Set(['OFF', 'SBY', 'RES', 'SIM', 'TRG', 'GRD', 'CRM', 'SEP', 'CBT', 'LVE', 'VAC', 'MED',
  'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN', 'LUN', 'MER', 'JEU', 'VEN', 'SAM', 'DIM',
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
  'UTC', 'LCL', 'LT', 'STD', 'STA', 'ETD', 'ETA', 'ATD', 'ATA', 'REG', 'ACT', 'BLK', 'FDP', 'DHD', 'POS', 'DUT', 'RPT',
  'CPT', 'PUR', 'TOT', 'SUM', 'THE', 'AND', 'FOR', 'DUTY', 'FLT', 'DEP', 'ARR', 'HRS', 'MIN', 'PDF', 'NEW', 'ALL']);

const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const pad = n => String(n).padStart(2, '0');

/** Finds "December 2026" / "décembre 2026" / "12/2026" anywhere in the text. */
function detectMonthYear(text, fallback) {
  const m = strip(text).match(/\b(jan\w*|feb\w*|fev\w*|mar\w*|apr\w*|avr\w*|may|mai|jun\w*|juin|jul\w*|juil\w*|aug\w*|aou\w*|sep\w*|oct\w*|nov\w*|dec\w*)\.?\s+(20\d{2})\b/i);
  if (m) {
    const key = m[1].toLowerCase();
    const month = MONTHS[key] ?? MONTHS[key.slice(0, 4)] ?? MONTHS[key.slice(0, 3)];
    if (month != null) return { year: Number(m[2]), month };
  }
  const n = text.match(/\b(0?[1-9]|1[0-2])[\/\-.](20\d{2})\b/);
  if (n) return { year: Number(n[2]), month: Number(n[1]) - 1 };
  const d = new Date(fallback);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

/** Returns { day (UTC ms), rest (line without the date) } or null. */
function matchDate(line, ctx) {
  const s = strip(line);
  let m;
  // 2026-12-13
  if ((m = s.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/))) return hit(Date.UTC(+m[1], +m[2] - 1, +m[3]), m);
  // 13/12/2026 or 13.12.26
  if ((m = s.match(/\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})\b/))) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    return hit(Date.UTC(y, +m[2] - 1, +m[1]), m);
  }
  // 13Dec, 13 Dec 2026, 13-déc-26
  if ((m = s.match(/\b(\d{1,2})[\s\-\/]?(jan\w*|feb\w*|fev\w*|mar\w*|apr\w*|avr\w*|may|mai|jun\w*|juin|jul\w*|juil\w*|aug\w*|aou\w*|sep\w*|oct\w*|nov\w*|dec\w*)\.?(?:[\s\-\/]?(\d{2,4}))?\b/i))) {
    const key = m[2].toLowerCase();
    const month = MONTHS[key] ?? MONTHS[key.slice(0, 4)] ?? MONTHS[key.slice(0, 3)];
    if (month != null) {
      const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : ctx.year;
      return hit(Date.UTC(y, month, +m[1]), m);
    }
  }
  // "Sat 13" / "Sam. 13" at the start of a line (month from the page header)
  if ((m = s.match(/^\s*(mon|tue|wed|thu|fri|sat|sun|lun|mar|mer|jeu|ven|sam|dim)[a-z]*\.?\s+(\d{1,2})\b/i))) {
    return hit(Date.UTC(ctx.year, ctx.month, +m[2]), m);
  }
  // A line that is only a day number next to a weekday, e.g. "13 Sat"
  if ((m = s.match(/^\s*(\d{1,2})\s+(mon|tue|wed|thu|fri|sat|sun|lun|mar|mer|jeu|ven|sam|dim)[a-z]*\.?\b/i))) {
    return hit(Date.UTC(ctx.year, ctx.month, +m[1]), m);
  }
  return null;

  function hit(day, match) {
    if (Number.isNaN(day)) return null;
    return { day, rest: line.slice(0, match.index) + ' ' + line.slice(match.index + match[0].length) };
  }
}

const TIME_RE = /\b([01]\d|2[0-3])[:hH.]?([0-5]\d)\b/g;
const FLIGHT_RE = /\b(?:DH\s*|DHD\s*|\*)?([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{3,4}[A-Z]?)\b/;

function findAirports(text) {
  const out = [];
  for (const m of text.matchAll(/\b([A-Z]{3,4})\b/g)) {
    const c = m[1];
    if (NOT_AIRPORTS.has(c)) continue;
    if (c.length === 3 && isKnownIATA(c)) out.push(c);
    else if (c.length === 4 && /^[A-Z]{4}$/.test(c) && /^(DA|DT|LF|LT|LE|LI|ED|EG|EH|EI|LP|GM|HE|OE|OM)/.test(c)) out.push(c);
    else if (c.length === 3 && out.length < 2) out.push(c); // unknown 3-letter code: still accept
  }
  return out;
}

/**
 * @param {string} text  roster text
 * @param {{ utcOffset?: number, now?: number }} opts  utcOffset = hours to subtract to get UTC (Algeria = 1, UTC times = 0)
 * @returns {{ duties: object[], legs: number, unknownLines: string[], monthLabel: string }}
 */
export function parseRosterText(text, { utcOffset = 1, now = Date.now() } = {}) {
  const ctx = detectMonthYear(text, now);
  const days = new Map(); // dayKey -> { day, legs, codes, times, report, release }
  const unknown = [];
  let cur = null;
  const off = utcOffset * 3600000;

  const lines = text.replace(/ /g, ' ').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  for (const raw of lines) {
    let line = raw;
    const d = matchDate(line, ctx);
    if (d) {
      cur = d.day; line = d.rest;
      if (!days.has(dayKey(cur))) days.set(dayKey(cur), { day: cur, legs: [], codes: [], times: [] });
    }
    if (cur == null) continue;
    const entry = days.get(dayKey(cur));
    const upper = strip(line).toUpperCase();

    // Report / release times
    const rep = upper.match(/\b(?:C\/I|CI|RPT|REPORT|CHECK-?IN|PRES(?:ENTATION)?)\s*:?\s*([01]\d|2[0-3])[:H.]?([0-5]\d)\b/);
    if (rep) entry.report = cur + (+rep[1] * 60 + +rep[2]) * 60000 - off;
    const rel = upper.match(/\b(?:C\/O|CO|REL|RELEASE|CHECK-?OUT|FIN)\s*:?\s*([01]\d|2[0-3])[:H.]?([0-5]\d)\b/);
    if (rel) entry.release = cur + (+rel[1] * 60 + +rel[2]) * 60000 - off;

    // Flight leg: flight number + 2 airports + 2 times on the same line
    const fm = upper.match(FLIGHT_RE);
    if (fm) {
      const afterFlight = (upper.slice(0, fm.index) + ' ' + upper.slice(fm.index + fm[0].length))
        .replace(/\b(?:C\/I|CI|RPT|REPORT|CHECK-?IN|PRES(?:ENTATION)?|C\/O|CO|REL|RELEASE|CHECK-?OUT|FIN)\s*:?\s*\d{2}[:H.]?\d{2}\b/g, ' ');
      const airports = findAirports(afterFlight);
      const times = [...afterFlight.replace(/\b\d{1,2}[\/.]\d{1,2}[\/.]\d{2,4}\b/g, ' ').matchAll(TIME_RE)].map(t => +t[1] * 60 + +t[2]);
      if (airports.length >= 2 && times.length >= 2) {
        let dep = cur + times[0] * 60000 - off;
        let arr = cur + times[1] * 60000 - off;
        if (arr <= dep) arr += DAY;
        entry.legs.push({
          flightNumber: `${fm[1]}${fm[2]}`, from: toICAO(airports[0]), to: toICAO(airports[1]),
          dep, arr, aircraft: (upper.match(/\b(A3[123]\d|B73\d|B7[3-8]\w?|AT[R7]\d*|ATR\s?72|DH8\w?|Q400|CRJ\d*|E\d{3}|737|330)\b/) || [])[1] ?? '—',
          reg: (upper.match(/\b(7T-?[A-Z]{3})\b/) || [])[1] ?? '—',
          deadhead: /\bDH|DHD|\*|POS\b/.test(upper.slice(Math.max(0, fm.index - 4), fm.index + 2)),
        });
        continue;
      }
    }

    // Duty codes (OFF, SBY, SIM, AL …)
    for (const token of upper.split(/[\s,;|]+/)) {
      for (const [kind, re] of DUTY_CODES) if (re.test(token)) entry.codes.push(kind);
    }
    const times = [...upper.matchAll(TIME_RE)].map(t => +t[1] * 60 + +t[2]);
    if (times.length >= 2 && !entry.legs.length) entry.times = times;
    if (!entry.codes.length && !entry.legs.length && line.length > 3 && !WEEKDAYS.test(line)) unknown.push(raw);
  }

  return { ...build(days, off), unknownLines: unknown.slice(0, 20), monthLabel: `${ctx.month + 1}/${ctx.year}` };
}

function build(days, off) {
  const sorted = [...days.values()].sort((a, b) => a.day - b.day);
  // Base = most common first departure
  const counts = {};
  for (const d of sorted) if (d.legs[0]) counts[d.legs[0].from] = (counts[d.legs[0].from] || 0) + 1;
  const base = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'DAAG';

  const duties = [];
  let pairing = null, legsTotal = 0;
  for (const d of sorted) {
    const id = dayKey(d.day);
    if (d.legs.length) {
      d.legs.sort((a, b) => a.dep - b.dep);
      legsTotal += d.legs.length;
      const first = d.legs[0], last = d.legs[d.legs.length - 1];
      if (!pairing || first.from === base) pairing = { code: `T${id.slice(5).replace('-', '')}`, days: [] };
      const duty = {
        id, kind: 'flight', day: d.day,
        start: d.report ?? first.dep - 60 * 60000, end: d.release ?? last.arr + 30 * 60000,
        pairing: pairing.code, legs: d.legs, crew: [], layover: last.to !== base ? last.to : null, hotel: null, imported: true,
      };
      pairing.days.push(duty);
      duties.push(duty);
      if (last.to === base) pairing = null;
    } else {
      pairing = null;
      const kind = d.codes[0] ?? null;
      if (!kind) continue;
      const [t0, t1] = d.times.length >= 2 ? d.times : kind === 'off' || kind === 'leave' ? [0, 24 * 60] : [6 * 60, 18 * 60];
      let start = d.day + t0 * 60000 - (d.times.length ? off : 0);
      let end = d.day + t1 * 60000 - (d.times.length ? off : 0);
      if (end <= start) end += DAY;
      duties.push({ id, kind, day: d.day, start, end, legs: [], crew: [], imported: true });
    }
  }
  // Number the days inside each multi-day trip
  const byCode = {};
  for (const d of duties) if (d.pairing) (byCode[d.pairing] ??= []).push(d);
  for (const list of Object.values(byCode)) list.forEach((d, i) => { d.pairingDay = i + 1; d.pairingLength = list.length; });
  return { duties, legs: legsTotal, base };
}

// ---------- Calendar file (.ics) ----------
export function parseICS(text, opts = {}) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const events = unfolded.split('BEGIN:VEVENT').slice(1).map(block => {
    const get = k => (block.match(new RegExp(`^${k}[^:\\n]*:(.*)$`, 'm')) || [])[1]?.trim();
    const dt = v => {
      if (!v) return null;
      const m = v.match(/(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
      if (!m) return null;
      const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
      return m[7] || !m[4] ? utc : utc - (opts.utcOffset ?? 1) * 3600000;
    };
    return { start: dt(get('DTSTART')), end: dt(get('DTEND')), summary: (get('SUMMARY') || '').replace(/\\,/g, ',') };
  }).filter(e => e.start);

  // Re-express as text lines the main parser understands, in UTC.
  const lines = events.sort((a, b) => a.start - b.start).map(e => {
    const s = new Date(e.start), en = new Date(e.end ?? e.start);
    const date = `${s.getUTCFullYear()}-${pad(s.getUTCMonth() + 1)}-${pad(s.getUTCDate())}`;
    return `${date} ${e.summary.toUpperCase().replace(/[-–>→]/g, ' ')} ${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())} ${pad(en.getUTCHours())}:${pad(en.getUTCMinutes())}`;
  });
  return parseRosterText(lines.join('\n'), { ...opts, utcOffset: 0 });
}

// ---------- PDF (uses bundled pdf.js, loaded only when needed) ----------
let pdfjsPromise;
function loadPdfJs() {
  pdfjsPromise ??= new Promise((res, rej) => {
    const s = Object.assign(document.createElement('script'), { src: 'vendor/pdfjs/pdf.min.js' });
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js'; res(window.pdfjsLib); };
    s.onerror = rej;
    document.head.appendChild(s);
  });
  return pdfjsPromise;
}

/** Extracts text from a PDF, rebuilding table rows by grouping items on the same line. */
export async function pdfToText(file) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str.trim()) continue;
      const y = it.transform[5], x = it.transform[4];
      let row = rows.find(r => Math.abs(r.y - y) < 3);
      if (!row) rows.push(row = { y, parts: [] });
      row.parts.push({ x, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) out.push(r.parts.sort((a, b) => a.x - b.x).map(p => p.s).join(' '));
  }
  return out.join('\n');
}

/** Reads any supported file and returns its roster text (or parses .ics directly). */
export async function parseFile(file, opts) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.ics')) return parseICS(await file.text(), opts);
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return parseRosterText(await pdfToText(file), opts);
  let text = await file.text();
  if (name.endsWith('.html') || name.endsWith('.htm') || /<html/i.test(text.slice(0, 500))) {
    const doc = new DOMParser().parseFromString(text, 'text/html');
    doc.querySelectorAll('script,style').forEach(n => n.remove());
    // Keep table rows on one line each
    doc.querySelectorAll('tr').forEach(tr => tr.insertAdjacentText('afterend', '\n'));
    doc.querySelectorAll('td,th').forEach(td => td.insertAdjacentText('afterend', ' '));
    text = doc.body.textContent;
  }
  return parseAny(text, opts);
}

/** Older text-only bookmarklet (kept for other eCrew setups). */
export const BOOKMARKLET_TEXT = `javascript:(()=>{const g=w=>{let t='';try{const d=w.document;d.querySelectorAll('tr').forEach(r=>r.setAttribute('data-rc','1'));t+=d.body.innerText+'\\n';for(let i=0;i<w.frames.length;i++)t+=g(w.frames[i])}catch(e){}return t};const t=g(window);const done=()=>alert('RedCrew: roster copied ('+t.length+' characters). Open RedCrew > Import > Paste.');if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done,()=>{prompt('Copy this text, then paste it in RedCrew:',t)})}else{prompt('Copy this text, then paste it in RedCrew:',t)}})()`;


// ---------- AIMS eCrew structured data (exact) ----------
// The eCrew "My Schedule" page keeps the roster in a DayPilot scheduler (window.dp.events.list).
// The RedCrew button reads that list and copies it as "RCECREW1:{json}".
export const ECREW_PREFIX = 'RCECREW1:';

export const BOOKMARKLET = `javascript:(()=>{const find=w=>{try{if(w.dp&&w.dp.events&&w.dp.events.list)return w.dp.events.list;for(let i=0;i<w.frames.length;i++){const r=find(w.frames[i]);if(r)return r}}catch(e){}return null};const L=find(window);if(!L){if(/eCrew/i.test(location.pathname)){alert('RedCrew: opening My Schedule. When it has loaded, tap RedCrew again.');location.href='/eCrew/CrewSchedule'}else{alert('RedCrew: open eCrew first.')}return}let p='';try{p=top.document.body.innerText.slice(0,400)}catch(e){}const ev=L.map(e=>({t:e.type,s:e.start,e:e.end,x:e.text,l:(e.location||'').trim(),r:e.report||'',d:e.debrief||'',h:e.IsDeadhead?1:0}));const out='${ECREW_PREFIX}'+JSON.stringify({v:2,at:Date.now(),p,ev});let done=0;const ok=()=>{if(done)return;done=1;alert('RedCrew: '+ev.length+' duties copied. Open RedCrew and tap Paste.')};const fb=()=>{if(done)return;done=1;prompt('Copy this (Select All > Copy), then paste it in RedCrew:',out)};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(out).then(ok,fb);setTimeout(fb,2000)}else{fb()}})()`;

const CODE_KIND = {
  RLH: 'off', OFF: 'off', '/': 'off', DO: 'off', RDO: 'off', REPOS: 'off',
  SBY: 'standby', EOS: 'standby', HSBY: 'standby',
  AVLB: 'reserve', RES: 'reserve', ASBY: 'reserve',
  CA: 'leave', AL: 'leave', CONGE: 'leave', MAL: 'leave',
  SIM: 'training', TRG: 'training', GRD: 'training', CRM: 'training', MED: 'training', LPC: 'training', OPC: 'training',
};
const TYPE_KIND = { Off: 'off', Standby: 'standby', Vacation: 'leave', Leave: 'leave', Training: 'training', Ground: 'training', Simulator: 'training' };

const utc = s => { const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : NaN; };
const startOfDay = ms => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };

/** Converts eCrew DayPilot events into RedCrew duties (times are UTC as shown in eCrew "Times in UTC"). */
export function parseECrewEvents(events) {
  const days = new Map();
  const dayOf = ms => {
    const k = dayKey(ms);
    if (!days.has(k)) days.set(k, { day: startOfDay(ms), flights: [], other: [], hotels: [] });
    return days.get(k);
  };
  for (const e of events) {
    const s = utc(e.s), en = utc(e.e);
    if (Number.isNaN(s)) continue;
    const [first = '', second = ''] = String(e.x || '').split(/\r?\n/).map(t => t.trim());
    const routeLike = /^[A-Z]{3,4}\s*-/.test(second);
    if ((e.t === 'Flight' || e.t === 'Default') && routeLike) {
      dayOf(s).flights.push({ s, e: en, flight: first, route: second, deadhead: !!e.h });
    } else if (e.t === 'Hotel') {
      const name = first.replace(/^Rest\s*/i, '').replace(/\(\d{1,2}:\d{2}\)\s*$/, '').trim();
      dayOf(s).hotels.push({ s, e: en, at: e.l, name });
    } else {
      const code = first.split(/\s+/)[0].toUpperCase();
      const kind = CODE_KIND[code] ?? TYPE_KIND[e.t] ?? 'standby';
      dayOf(s).other.push({ s, e: en, kind, code: first.trim(), desc: second.trim() });
    }
  }

  const sorted = [...days.values()].sort((a, b) => a.day - b.day);
  const counts = {};
  for (const d of sorted) for (const f of d.flights) { const a = stops(f.route)[0]; if (a) counts[a] = (counts[a] || 0) + 1; }
  const base = toICAO(Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'ALG');

  const duties = [];
  let pairing = null, legsTotal = 0;
  for (const d of sorted) {
    const id = dayKey(d.day);
    if (d.flights.length) {
      d.flights.sort((a, b) => a.s - b.s);
      const legs = d.flights.flatMap(f => estimateLegs(f));
      legsTotal += legs.length;
      const last = legs[legs.length - 1];
      if (!pairing || legs[0].from === base) pairing = { code: `T${id.slice(5).replace('-', '')}` };
      const hotel = d.hotels[d.hotels.length - 1];
      const layover = last.to !== base ? last.to : null;
      duties.push({
        id, kind: 'flight', day: d.day, start: d.flights[0].s, end: d.flights[d.flights.length - 1].e,
        pairing: pairing.code, legs, crew: [], layover,
        hotel: layover && hotel?.name ? hotel.name : layover ? 'Rest' : null,
        label: d.flights.map(f => f.flight).filter((v, i, a) => a.indexOf(v) === i).join(' / '),
        imported: true, estimatedTimes: true,
      });
      if (!layover) pairing = null;
    } else if (d.other.length) {
      pairing = null;
      const o = d.other.sort((a, b) => a.s - b.s)[0];
      const allDay = o.e - o.s >= 23.9 * 3600000;
      duties.push({
        id, kind: o.kind, day: d.day, start: allDay ? d.day : o.s, end: allDay ? d.day + DAY : o.e, legs: [], crew: [],
        label: [o.code, o.desc].filter(Boolean).join(' · '), imported: true,
      });
    }
  }
  const byCode = {};
  for (const d of duties) if (d.pairing) (byCode[d.pairing] ??= []).push(d);
  for (const list of Object.values(byCode)) list.forEach((d, i) => { d.pairingDay = i + 1; d.pairingLength = list.length; });
  return { duties, legs: legsTotal, base, unknownLines: [], exact: true };
}

function stops(route) {
  const out = [];
  for (const c of route.split('-').map(t => t.trim().toUpperCase()).filter(Boolean)) if (out[out.length - 1] !== c) out.push(c);
  return out;
}

/**
 * eCrew's schedule view gives duty start/end (report/debrief) and the route, not per-sector times.
 * Sector times are estimated: report 60 min before first departure, debrief 30 min after last arrival,
 * block time from distance (turboprop ≈ 550 km/h + 15 min), equal ground time between sectors.
 */
function estimateLegs(f) {
  const codes = stops(f.route).map(toICAO);
  if (codes.length < 2) return [];
  const pairs = codes.slice(0, -1).map((a, i) => [a, codes[i + 1]]);
  const blocks = pairs.map(([a, b]) => Math.max(35, Math.round(distanceKm(a, b) / 550 * 60 + 15)) * 60000);
  const windowStart = f.s + 60 * 60000, windowEnd = Math.max(windowStart + 30 * 60000, f.e - 30 * 60000);
  const totalBlock = blocks.reduce((a, b) => a + b, 0);
  const span = windowEnd - windowStart;
  const scale = totalBlock > span ? span / totalBlock : 1;
  const ground = pairs.length > 1 ? Math.max(0, (span - totalBlock * scale) / (pairs.length - 1)) : 0;
  let t = windowStart;
  return pairs.map(([from, to], i) => {
    const dep = t, arr = t + blocks[i] * scale;
    t = arr + ground;
    return { flightNumber: f.flight, from, to, dep: Math.round(dep / 60000) * 60000, arr: Math.round(arr / 60000) * 60000,
      aircraft: '—', reg: '—', deadhead: f.deadhead, estimated: true };
  });
}

/** Detects the RedCrew eCrew format (from the button) and parses it; otherwise falls back to text parsing. */
export function parseAny(text, opts) {
  const t = text.trim();
  const i = t.indexOf(ECREW_PREFIX);
  if (i >= 0) {
    const data = JSON.parse(t.slice(i + ECREW_PREFIX.length));
    return { ...parseECrewEvents(data.ev || []), profile: parseProfile(data.p || '') };
  }
  if (t.startsWith('[') && t.includes('"start"')) {
    const list = JSON.parse(t);
    return parseECrewEvents(list.map(e => ({ t: e.type, s: e.start, e: e.end, x: e.text, l: e.location, r: e.report, d: e.debrief, h: e.IsDeadhead })));
  }
  return parseRosterText(text, opts);
}

/** Reads "CHINOUNE, REDOUANE - 40745 / Captain - ALG - DH8D" from the eCrew header. */
export function parseProfile(text) {
  const m = text.match(/([A-Z][A-Z' .-]+),\s*([A-Z][A-Z' .-]+?)\s*-\s*(\d{3,7})\s*\n\s*([A-Za-zÀ-ÿ /]+?)\s*-\s*([A-Z]{3,4})\s*-\s*([A-Z0-9]{2,5})/);
  if (!m) return null;
  const cap = w => w.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase());
  return { name: `${cap(m[2].trim())} ${cap(m[1].trim())}`, staff: m[3], rank: m[4].trim(), base: m[5], fleet: m[6] };
}
