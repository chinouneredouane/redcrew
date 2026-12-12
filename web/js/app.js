// RedCrew – UI: hash router + views. No framework, no build step.
import {
  KINDS, ROLES, iata, airport, hhmm, duration, dayKey, blockTime, dutyRoute, legRoute,
  startOfMonthUTC, addMonthsUTC, startOfDayUTC, distanceKm, generate, DAY,
} from './data.js';
import { getWeather, tafLines, CATEGORY_COLORS, makeBriefing, spokenText, NOTAM_CATEGORIES, savedStations } from './weather.js';
import * as S from './store.js';
import { parseAny, parseFile, BOOKMARKLET } from './importer.js';

const { state, ui } = S;
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = ms => hhmm(ms, state.settings.utc);

// ---------- Formatting ----------
const fmt = (ms, opts) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
const longDay = ms => fmt(ms, { weekday: 'long', day: 'numeric', month: 'long' });
const weekday = ms => fmt(ms, { weekday: 'short' }).toUpperCase();
const monthTitle = ms => fmt(ms, { month: 'long', year: 'numeric' });
function relative(ms) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 0) { const m = Math.round(-s / 60); return m < 60 ? `in ${m} min` : m < 1440 ? `in ${Math.round(m / 60)} h` : `in ${Math.round(m / 1440)} d`; }
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

// ---------- Icons ----------
const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  roster: svg('<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>'),
  weather: svg('<path d="M7 18.5h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 12 3.3 3.3 0 0 0 7 18.5Z"/>'),
  brief: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
  changes: svg('<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  chevron: svg('<path d="M9 5l7 7-7 7"/>'),
  more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
  plane: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>',
  speaker: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'),
  stop: svg('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  share: svg('<path d="M12 3v13M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
  external: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  filter: svg('<path d="M4 6h16M7 12h10M10 18h4"/>'),
};

// ---------- Small components ----------
const pill = (text, color) => `<span class="pill" style="--c:${color}">${esc(text)}</span>`;
const stat = (v, l) => `<div class="stat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
const row = (label, value) => `<div class="row"><span>${esc(label)}</span><span class="muted">${esc(value)}</span></div>`;
const code = (icao, time, end = false) => `
  <div class="code ${end ? 'end' : ''}"><b>${esc(iata(icao))}</b><span>${esc(time)}</span><small>${esc(airport(icao)?.city ?? icao)}</small></div>`;

function legCard(leg, href) {
  return `<a class="card leg" ${href ? `href="${href}"` : ''}>
    <div class="leg-top"><b>${esc(leg.flightNumber)}</b><span class="muted small">${esc(leg.aircraft)} · ${esc(leg.reg)}</span>${href ? `<i class="chev">${ICON.chevron}</i>` : ''}</div>
    <div class="leg-mid">${code(leg.from, t(leg.dep))}
      <div class="leg-line"><i class="plane-ico">${ICON.plane}</i><small>${duration(leg.arr - leg.dep)}</small></div>
      ${code(leg.to, t(leg.arr), true)}</div></a>`;
}

function dutyRow(d, link = true) {
  const k = KINDS[d.kind];
  const today = d.id === S.todayKey();
  const meta = k.working ? `<div class="meta">${d.end - d.start >= 23.9 * 3600000 ? 'All day' : `${t(d.start)} – ${t(d.end)}`}${d.pairing ? ` · ${d.pairing} ${d.pairingDay}/${d.pairingLength}` : ''}${d.layover ? ` · 🛏 ${iata(d.layover)}` : ''}</div>` : '';
  return `<${link ? `a href="#/duty/${d.id}"` : 'div'} class="duty ${k.working ? '' : 'rest'} ${today ? 'today' : ''}" id="d-${d.id}">
    <div class="date"><small>${weekday(d.day)}</small><b>${new Date(d.day).getUTCDate()}</b></div>
    <div class="bar" style="background:${k.color}"></div>
    <div class="info"><div class="title"><span style="color:${k.color}">${k.icon}</span> ${esc(d.kind === 'flight' ? dutyRoute(d) : (d.label || k.title))}</div>${meta}</div>
    <div class="right">${d.kind === 'flight' ? `<small class="muted">${duration(blockTime(d))}</small>` : ''}${S.isChecked(d.id) ? '<span class="ok">✔︎</span>' : ''}</div>
  </${link ? 'a' : 'div'}>`;
}

function stationCard(st) {
  const m = st.metar, d = m?.decoded, cat = d?.category ?? '—';
  return `<a class="card station" href="#/station/${st.icao}">
    <div class="st-top"><b>${esc(st.icao)}</b><span class="muted">${esc(airport(st.icao)?.city ?? m?.name ?? '')}</span>${pill(cat, CATEGORY_COLORS[cat])}</div>
    ${m ? `<div class="wx"><span>💨 ${esc(d.windText)}</span><span>👁 ${esc(d.visText)}</span><span>☁︎ ${esc(d.ceilText)}</span>${d.tempC != null ? `<span>🌡 ${d.tempC}°</span>` : ''}</div>
      <code class="raw clamp">${esc(m.raw)}</code>
      ${st.stale ? `<small class="saved">💾 Saved ${relative(st.savedAt)}</small>` : ''}` : '<span class="muted small">No METAR available</span>'}
  </a>`;
}

const hero = inner => `<div class="hero">${inner}</div>`;
const sectionTitle = s => `<h3 class="sec">${esc(s)}</h3>`;
const empty = (icon, title, text) => `<div class="empty"><div>${icon}</div><b>${esc(title)}</b><p>${esc(text)}</p></div>`;
const toggle = (act, on, label) => `<label class="row toggle"><span>${esc(label)}</span><input type="checkbox" data-change="${act}" ${on ? 'checked' : ''}><i></i></label>`;

// ---------- Sheet (action sheet / confirm) & toast ----------
function sheet({ title, message, buttons }) {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'sheet-wrap';
    el.innerHTML = `<div class="sheet">
      ${title || message ? `<div class="sheet-head">${title ? `<b>${esc(title)}</b>` : ''}${message ? `<p>${esc(message)}</p>` : ''}</div>` : ''}
      ${buttons.map((b, i) => `<button data-i="${i}" class="${b.destructive ? 'danger' : ''}">${esc(b.label)}</button>`).join('')}
      <button data-i="-1" class="cancel">Cancel</button></div>`;
    const close = v => { el.classList.remove('open'); setTimeout(() => el.remove(), 250); resolve(v); };
    el.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b) close(Number(b.dataset.i)); else if (e.target === el) close(-1);
    });
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('open'));
  });
}

function toast(text) {
  const el = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 2600);
}
window.addEventListener('toast', e => toast(e.detail));

// ---------- Views ----------
let month = startOfMonthUTC(Date.now());

function viewRoster() {
  const list = S.dutiesInMonth(month);
  const isCurrent = month === startOfMonthUTC(Date.now());
  const next = isCurrent ? S.nextDuty() : null;
  const block = list.reduce((s, d) => s + blockTime(d), 0);
  const sectors = list.reduce((s, d) => s + d.legs.length, 0);
  const working = list.filter(d => KINDS[d.kind].working).length;

  let nextHtml = '';
  if (next) {
    const f = next.legs[0], l = next.legs[next.legs.length - 1];
    nextHtml = `<a href="#/duty/${next.id}">${hero(`
      <div class="hero-top"><span>${KINDS[next.kind].icon} NEXT DUTY</span><span>Report ${relative(next.start)}</span></div>
      ${f ? `<div class="leg-mid">${code(f.from, t(f.dep))}<div class="leg-line"><i class="plane-ico">${ICON.plane}</i><small>${next.legs.length === 1 ? f.flightNumber : next.legs.length + ' sectors'}</small></div>${code(l.to, t(l.arr), true)}</div>`
        : `<h2>${esc(next.label || KINDS[next.kind].title)}</h2>`}
      <div class="hero-bot"><span>${longDay(next.day)}</span><span>Report ${t(next.start)}</span></div>`)}</a>`;
  }

  const status = ui.loading ? '<span class="spinner"></span> Updating…'
    : !ui.online && state.snapshot ? `✈︎ Offline · saved ${relative(state.snapshot.fetchedAt)}${state.queue.length ? ` · ${state.queue.length} queued` : ''}`
    : ui.error ? `⚠︎ ${esc(ui.error)}`
    : state.snapshot ? `✓ Updated ${relative(state.snapshot.fetchedAt)} · available offline` : '';

  return {
    tab: 'roster', title: monthTitle(month), large: true, live: true,
    actions: `<button class="icon" data-act="month" data-arg="-1" aria-label="Previous month">${ICON.back}</button>
              <button class="icon" data-act="month" data-arg="1" aria-label="Next month">${ICON.chevron}</button>
              <button class="icon" data-act="roster-menu" aria-label="More">${ICON.more}</button>`,
    html: `${state.source !== 'ecrew' ? `<a class="card import-cta" href="#/import"><span>📥</span><span class="grow"><b>This is a demo roster</b><small>Import your real roster from eCrew</small></span><i class="chev">${ICON.chevron}</i></a>` : ''}
      ${nextHtml}
      <div class="card stats">${stat(duration(block), 'Block hrs')}${stat(sectors, 'Sectors')}${stat(working, 'Duty days')}${stat(list.length - working, 'Days off')}</div>
      <button class="status" data-act="refresh">${status}</button>
      ${!list.length && !ui.loading ? empty('📅', 'No roster yet', 'Published months appear here.') : ''}
      <div class="list">${list.map(d => dutyRow(d)).join('')}</div>`,
    mount: (root, first) => {
      if (first && isCurrent) $(`#d-${S.todayKey()}`, root)?.scrollIntoView({ block: 'center' });
    },
  };
}

function viewDuty(id) {
  const d = S.duties().find(x => x.id === id);
  if (!d) return { title: 'Duty', back: '#/roster', html: empty('🔎', 'Not found', 'This duty is no longer on your roster.') };
  if (!d.pairing) {
    const k = KINDS[d.kind];
    return {
      tab: 'roster', title: k.title, back: '#/roster',
      html: `<div class="group">
        <div class="row"><span style="color:${k.color}">${k.icon} ${esc(d.label || k.title)}</span></div>
        ${row('Date', longDay(d.day))}
        ${k.working ? row('Start', t(d.start)) + row('End', t(d.end)) + row('Duration', duration(d.end - d.start)) : ''}
      </div>
      ${d.kind === 'standby' || d.kind === 'reserve' ? `<p class="foot">Be ready to report within 90 minutes of a call from Crew Control.</p>` : ''}`,
    };
  }

  const days = S.pairing(d.pairing);
  const legs = days.flatMap(x => x.legs);
  const route = [legs[0].from, ...legs.map(l => l.to)].map(iata).join(' · ');
  const checked = S.isChecked(d.id);
  const upcoming = d.end > Date.now();

  return {
    tab: 'roster', title: d.pairing, back: '#/roster', live: true,
    html: `${hero(`<h2 class="route">${esc(route)}</h2>
        <div class="stats on-hero">${stat(days.length, days.length === 1 ? 'Day' : 'Days')}${stat(legs.length, 'Sectors')}
        ${stat(duration(days.reduce((s, x) => s + blockTime(x), 0)), 'Block')}${stat(duration(days[days.length - 1].end - days[0].start), 'Away')}</div>`)}
      ${upcoming ? `<div class="card checkin">
        <div><b>${checked ? (S.isQueued(d.id) ? 'Check-in queued' : 'Checked in') : `Report ${t(d.start)}`}</b><p class="muted small">${checked ? (S.isQueued(d.id) ? 'Will be sent automatically when you’re back online.' : 'Have a great flight.') : 'Confirm you are fit for duty and reporting as rostered.'}</p></div>
        ${checked ? `<span class="big-ok">${S.isQueued(d.id) ? '⏳' : '✔︎'}</span>` : `<button class="btn" data-act="checkin" data-arg="${d.id}">Check in</button>`}
      </div>` : ''}
      ${days.map(day => `
        <h3 class="sec ${day.id === d.id ? 'accent' : ''}">Day ${day.pairingDay} · ${longDay(day.day)}<span>Report ${t(day.start)}</span></h3>
        ${day.legs.map((l, i) => legCard(l, `#/leg/${day.id}/${i}`)).join('')}
        ${day.hotel ? `<p class="hotel">🛏 ${esc(day.hotel)}</p>` : ''}`).join('')}
      ${d.crew.length ? sectionTitle('Crew') : ''}
      ${d.crew.length ? '' : `<p class="foot">Imported from eCrew${d.estimatedTimes ? ' · report/debrief exact, sector times estimated (see Duty details in eCrew)' : ''} · crew list not included.</p>`}
      <div class="group">${d.crew.map(c => `
        <a class="row crew" href="#/crew/${c.id}/${c.role}/${encodeURIComponent(c.name)}">
          <span class="avatar ${c.role === 'CPT' || c.role === 'FO' ? '' : 'cabin'}">${esc(c.name.split(' ').map(w => w[0]).join(''))}</span>
          <span class="grow"><b>${esc(c.name)}</b><small class="muted">${ROLES[c.role]} · #${c.id}</small></span>
          <i class="chev">${ICON.chevron}</i></a>`).join('')}</div>`,
  };
}

function findLeg(dutyId, i) {
  const d = S.duties().find(x => x.id === dutyId);
  return d ? { duty: d, leg: d.legs[Number(i)] } : {};
}

function viewLeg(dutyId, i) {
  const { duty, leg } = findLeg(dutyId, i);
  if (!leg) return { title: 'Flight', back: '#/roster', html: empty('🔎', 'Not found', 'Flight not on roster.') };
  return {
    tab: 'roster', title: leg.flightNumber, back: `#/duty/${duty.id}`,
    html: `${legCard(leg)}
      <div class="tiles">
        <a class="tile" href="#/track/${dutyId}/${i}"><span>📡</span>Live track</a>
        <a class="tile" href="#/brief/${dutyId}/${i}"><span>✨</span>AI briefing</a>
      </div>
      <div class="group">${row('Off-blocks', t(leg.dep))}${row('On-blocks', t(leg.arr))}${row('Block time', duration(leg.arr - leg.dep))}
        ${row('Distance', `${Math.round(distanceKm(leg.from, leg.to) / 1.852)} nm`)}${row('Aircraft', `${leg.aircraft} · ${leg.reg}`)}</div>
      ${sectionTitle('Weather')}<div id="async"><div class="loading"><span class="spinner"></span></div></div>`,
    mount: async root => {
      const wx = await getWeather([leg.from, leg.to]);
      const box = $('#async', root); if (box) box.innerHTML = wx.map(stationCard).join('');
    },
  };
}

// ----- Live tracking (simulated ADS-B, Leaflet map) -----
let leafletPromise;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  leafletPromise ??= new Promise((res, rej) => {
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/leaflet/leaflet.css' });
    const js = Object.assign(document.createElement('script'), { src: 'vendor/leaflet/leaflet.js' });
    js.onload = () => res(window.L); js.onerror = rej;
    document.head.append(css, js);
  });
  return leafletPromise;
}

const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
function gcInterp(a, b, f) {
  const [p1, l1, p2, l2] = [rad(a.lat), rad(a.lon), rad(b.lat), rad(b.lon)];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
  if (!d) return [a.lat, a.lon];
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
  const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
  const z = A * Math.sin(p1) + B * Math.sin(p2);
  return [deg(Math.atan2(z, Math.sqrt(x * x + y * y))), deg(Math.atan2(y, x))];
}
function bearing([la1, lo1], [la2, lo2]) {
  const y = Math.sin(rad(lo2 - lo1)) * Math.cos(rad(la2));
  const x = Math.cos(rad(la1)) * Math.sin(rad(la2)) - Math.sin(rad(la1)) * Math.cos(rad(la2)) * Math.cos(rad(lo2 - lo1));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

function viewTrack(dutyId, i) {
  const { leg } = findLeg(dutyId, i);
  if (!leg) return { title: 'Track', back: '#/roster', html: '' };
  const a = airport(leg.from), b = airport(leg.to);
  const km = distanceKm(leg.from, leg.to);
  return {
    tab: 'roster', title: `${leg.flightNumber} · ${leg.reg}`, back: `#/leg/${dutyId}/${i}`, full: true,
    html: `<div id="map"></div>
      <div class="track-panel">
        <div class="stats" id="tstats"></div>
        <div class="progress"><i id="tbar"></i></div>
        <div class="track-ctl"><button class="chip on" id="tlive">Live</button><input type="range" id="tslider" min="0" max="1000" value="0"></div>
        <small class="muted" id="tnote">Simulated position from schedule</small>
      </div>`,
    mount: root => {
      let live = true, progress = 0, map, plane, timer;
      const phase = p => p <= 0 ? 'Scheduled' : p < 0.1 ? 'Climb' : p < 0.88 ? 'Cruise' : p < 1 ? 'Descent' : 'Landed';
      const draw = () => {
        const alt = progress < 0.1 ? progress / 0.1 * 36000 : progress > 0.88 ? (1 - progress) / 0.12 * 36000 : 36000;
        $('#tstats', root).innerHTML = stat(phase(progress), 'Phase') +
          stat(progress > 0 && progress < 1 ? `FL${Math.round(alt / 100)}` : '—', 'Altitude') +
          stat(`${Math.round(km * (1 - progress) / 1.852)} nm`, 'To go');
        $('#tbar', root).style.width = `${progress * 100}%`;
        $('#tslider', root).value = Math.round(progress * 1000);
        if (plane && a && b) {
          const pos = gcInterp(a, b, progress);
          plane.setLatLng(pos);
          const brg = bearing(pos, gcInterp(a, b, Math.min(progress + 0.01, 1)));
          const el = plane.getElement()?.querySelector('.plane-marker');
          if (el) el.style.transform = `rotate(${brg - 45}deg)`;
        }
      };
      const fromClock = () => { progress = Math.min(Math.max((Date.now() - leg.dep) / (leg.arr - leg.dep), 0), 1); draw(); };
      $('#tlive', root).onclick = e => { live = !live; e.target.classList.toggle('on', live); $('#tnote', root).textContent = live ? 'Simulated position from schedule' : 'Scrubbing — drag to preview route'; if (live) fromClock(); };
      $('#tslider', root).oninput = e => { live = false; $('#tlive', root).classList.remove('on'); progress = e.target.value / 1000; draw(); };
      fromClock();
      timer = setInterval(() => live && fromClock(), 5000);

      loadLeaflet().then(L => {
        if (!a || !b || !document.body.contains(root.querySelector('#map'))) return;
        map = L.map($('#map', root), { zoomControl: false, attributionControl: true });
        L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
          attribution: '© OpenStreetMap, © CARTO', maxZoom: 12,
        }).addTo(map);
        const pts = Array.from({ length: 65 }, (_, k) => gcInterp(a, b, k / 64));
        L.polyline(pts, { color: '#e5262e', weight: 3, dashArray: '6 8' }).addTo(map);
        for (const [ap, lbl] of [[a, 'dep'], [b, 'arr']]) {
          L.marker([ap.lat, ap.lon], { icon: L.divIcon({ className: '', html: `<div class="ap-marker ${lbl}">${ap.iata}</div>`, iconSize: [44, 22], iconAnchor: [22, 11] }) }).addTo(map);
        }
        plane = L.marker(gcInterp(a, b, progress), {
          icon: L.divIcon({ className: '', html: `<div class="plane-marker">✈</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 1000,
        }).addTo(map);
        map.fitBounds(pts, { paddingTopLeft: [40, 40], paddingBottomRight: [40, 230] });
        draw();
      }).catch(() => { const m = $('#map', root); if (m) m.innerHTML = empty('🗺', 'Map unavailable', 'Position still updates below.'); });

      return () => { clearInterval(timer); map?.remove(); };
    },
  };
}

// ----- Briefings -----
let speaking = false;
function speak(text, btn) {
  if (!('speechSynthesis' in window)) return toast('Speech not supported on this device');
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB'; u.rate = 1.02;
  u.onstart = () => { speaking = true; if (btn) btn.innerHTML = ICON.stop; };
  u.onend = u.onerror = () => { speaking = false; if (btn) btn.innerHTML = ICON.speaker; };
  speechSynthesis.speak(u);
}

function briefingDoc(b) {
  return `${hero(`<div class="hero-top"><span>✨ AI SUMMARY</span></div><h2 class="summary">${esc(b.summary)}</h2>
      <div class="hero-bot"><span>${esc(b.flightNumber)} · ${esc(b.route)}</span><span>${longDay(b.departure)}</span></div>`)}
    ${b.sections.map(s => `<div class="card"><h4>${s.icon} ${esc(s.title)}</h4><p>${esc(s.body)}</p></div>`).join('')}
    <h3 class="sec">NOTAMs<button class="link" data-act="notam-filter">${ICON.filter} Filter</button></h3>
    ${b.notams.map(n => `<div class="card notam">
      <div class="notam-top"><span>${NOTAM_CATEGORIES[n.category]} ${esc(n.category)}</span>${n.critical ? pill('CRITICAL', '#ef4444') : ''}<small class="muted">${iata(n.icao)} · ${esc(n.id)}</small></div>
      <code>${esc(n.text)}</code></div>`).join('') || '<p class="foot">All NOTAM categories are hidden.</p>'}`;
}

let currentBriefing = null;
const briefActions = `<button class="icon" data-act="speak" aria-label="Read aloud">${ICON.speaker}</button>
                      <button class="icon" data-act="share-brief" aria-label="Share">${ICON.share}</button>`;

function viewBriefing(dutyId, i) {
  const { leg } = findLeg(dutyId, i);
  if (!leg) return { title: 'Briefing', back: '#/briefings', html: '' };
  return {
    tab: 'briefings', title: 'Briefing', back: `#/leg/${dutyId}/${i}`, actions: briefActions,
    html: `<div id="async"><div class="loading"><span class="spinner"></span><p class="muted">Reading METAR, TAF and NOTAMs…</p></div></div>`,
    mount: async root => {
      const b = await makeBriefing(leg, state.settings.hiddenNotams);
      currentBriefing = b;
      state.archive = [b, ...state.archive.filter(x => !(x.flightNumber === b.flightNumber && x.departure === b.departure))].slice(0, 30);
      S.save();
      const box = $('#async', root); if (box) box.innerHTML = briefingDoc(b);
    },
  };
}

function viewArchived(id) {
  const b = state.archive.find(x => x.id === id);
  currentBriefing = b;
  return { tab: 'briefings', title: 'Briefing', back: '#/briefings', actions: b ? briefActions : '',
    html: b ? briefingDoc(b) : empty('🗂', 'Not found', 'This briefing was deleted.') };
}

function viewBriefings() {
  const legs = S.upcomingLegs();
  return {
    tab: 'briefings', title: 'Briefings', large: true, live: true,
    html: `${sectionTitle('Upcoming flights')}
      <div class="group">${legs.length ? legs.map(x => `
        <a class="row" href="#/brief/${x.duty.id}/${x.index}"><span class="grow"><b>${esc(x.leg.flightNumber)}  ${esc(legRoute(x.leg))}</b>
        <small class="muted">${longDay(x.duty.day)} · ${t(x.leg.dep)}${state.archive.some(b => b.flightNumber === x.leg.flightNumber && b.departure === x.leg.dep) ? ' · 💾 saved offline' : ''}</small></span><i class="chev">${ICON.chevron}</i></a>`).join('')
        : '<div class="row muted">No flights in the next 7 days</div>'}</div>
      ${state.archive.length ? `${sectionTitle('Archive')}<div class="group">${state.archive.map(b => `
        <div class="row"><a class="grow" href="#/archive/${b.id}"><b>${esc(b.flightNumber)}  ${esc(b.route)}</b>
        <small class="muted">Generated ${relative(b.createdAt)}</small></a>
        <button class="icon danger" data-act="del-brief" data-arg="${b.id}" aria-label="Delete">✕</button></div>`).join('')}</div>` : ''}`,
  };
}

function viewNotams() {
  return {
    tab: 'settings', title: 'NOTAM filters', back: '#/settings', live: true,
    html: `<div class="group">${Object.entries(NOTAM_CATEGORIES).map(([c, icon]) =>
      toggle(`notam:${c}`, !state.settings.hiddenNotams.includes(c), `${icon}  ${c}`)).join('')}</div>
      <p class="foot">Hidden categories are left out of new briefings.</p>`,
  };
}

// ----- Weather -----
function viewWeather() {
  return {
    tab: 'weather', title: 'Weather', large: true,
    html: `<form class="search" data-submit="add-station"><input name="q" placeholder="Add airport (ICAO, e.g. LFPG)" autocapitalize="characters" autocomplete="off" maxlength="4"><button class="btn small">Add</button></form>
      <div id="async"><div class="loading"><span class="spinner"></span></div></div>`,
    mount: async (root, _first, force = false) => {
      const interest = S.airportsOfInterest();
      const favs = state.favorites.filter(f => !interest.includes(f));
      const wx = await getWeather([...interest, ...favs], force);
      const box = $('#async', root); if (!box) return;
      const by = id => wx.find(s => s.icao === id);
      const oldest = Math.min(...wx.filter(s => s.stale).map(s => s.savedAt));
      box.innerHTML = `${wx.some(s => s.stale) ? `<p class="warn">💾 ${ui.online ? 'Couldn’t refresh' : 'Offline'} – showing reports saved ${relative(oldest)}</p>` : ''}
        ${wx.some(s => s.sample) ? '<p class="warn">⚠︎ Live weather unreachable – showing sample data</p>' : ''}
        ${sectionTitle('Your next 7 days')}${interest.map(by).filter(Boolean).map(stationCard).join('')}
        ${favs.length ? sectionTitle('Favourites') + favs.map(by).filter(Boolean).map(s =>
          `<div class="fav">${stationCard(s)}<button class="fav-del" data-act="del-fav" data-arg="${s.icao}" aria-label="Remove">✕</button></div>`).join('') : ''}
        <button class="status" data-act="refresh-wx">↻ Refresh weather</button>`;
    },
  };
}

function viewStation(icao) {
  const ap = airport(icao);
  return {
    tab: 'weather', title: ap ? `${ap.iata} · ${ap.city}` : icao, back: '#/weather',
    html: `<div id="async"><div class="loading"><span class="spinner"></span></div></div>`,
    mount: async root => {
      const [st] = await getWeather([icao]);
      const box = $('#async', root); if (!box || !st) return;
      const m = st.metar, d = m?.decoded;
      box.innerHTML = `${st.sample ? '<p class="warn">⚠︎ Sample data (offline)</p>' : ''}
        ${m ? `${sectionTitle('Decoded')}<div class="group">
          <div class="row"><span>Flight category</span>${pill(d.category, CATEGORY_COLORS[d.category])}</div>
          ${row('Wind', d.windText)}${row('Visibility', d.visText)}${row('Ceiling', d.ceilText)}
          ${d.clouds.length ? row('Clouds', d.clouds.join(', ')) : ''}
          ${d.tempC != null ? row('Temp / Dewpoint', `${d.tempC}° / ${d.dewC ?? '—'}°`) : ''}
          ${d.qnh ? row('QNH', d.qnh) : ''}${m.observed ? row('Observed', relative(m.observed)) : ''}</div>
          ${sectionTitle('METAR')}<div class="card"><code class="raw">${esc(m.raw)}</code></div>` : empty('☁︎', 'No METAR', 'This station has no recent report.')}
        ${st.taf ? `${sectionTitle('TAF')}<div class="card">${tafLines(st.taf.raw).map(l => `<code class="raw line">${esc(l)}</code>`).join('')}</div>` : ''}
        <p class="foot">VFR > 3000 ft & > 5 SM · MVFR 1000–3000 ft or 3–5 SM · IFR 500–999 ft or 1–3 SM · LIFR < 500 ft or < 1 SM</p>`;
    },
  };
}

// ----- Crew -----
function viewCrew(id, role, name) {
  const today = startOfDayUTC(Date.now());
  const list = generate(id, startOfMonthUTC(today), addMonthsUTC(startOfMonthUTC(today), 2))
    .filter(d => d.day >= today).slice(0, 14);
  return {
    tab: 'roster', title: decodeURIComponent(name), back: 'history',
    html: `<div class="group">${row('Role', ROLES[role] ?? role)}${row('Staff no.', id)}</div>
      ${sectionTitle('Next 14 days')}<div class="list">${list.map(d => dutyRow(d, false)).join('')}</div>`,
  };
}

// ----- Changes -----
function viewChanges() {
  const groups = {};
  for (const c of state.changes) (groups[c.detectedAt] ??= []).push(c);
  const color = { added: '#22c55e', removed: '#ef4444', modified: '#f59e0b' };
  return {
    tab: 'changes', title: 'Changes', large: true, live: true,
    actions: state.changes.length ? `<button class="icon" data-act="changes-menu" aria-label="More">${ICON.more}</button>` : '',
    html: `${state.source === 'ecrew' ? `<a class="card action" href="#/import"><span>📥 Re-import from eCrew</span><i class="chev">${ICON.chevron}</i></a>
      <p class="foot">Import your schedule again after Crew Control updates it — RedCrew compares it with the saved one and lists every change.</p>`
      : `<button class="card action" data-act="simulate" ${ui.loading ? 'disabled' : ''}>
        <span>🪄 Simulate crew control change</span>${ui.loading ? '<span class="spinner"></span>' : ''}</button>
      <p class="foot">Training helper: alters a future duty, re-fetches the roster and runs change detection + notification.</p>`}
      ${!state.changes.length ? empty('✅', 'No changes', 'You’ll be notified when your roster changes.') : ''}
      ${Object.entries(groups).sort((a, b) => b[0] - a[0]).map(([at, items]) => `
        ${sectionTitle(`Detected ${relative(Number(at))}`)}
        <div class="group">${items.sort((a, b) => a.day - b.day).map(c => `
          <a class="row change" href="#/duty/${c.dutyId}">
            <div class="change-top">${c.seen ? '' : '<i class="dot"></i>'}<b>${longDay(c.day)}</b>${pill(c.kind.toUpperCase(), color[c.kind])}</div>
            ${c.before ? `<code class="before">${esc(c.before)}</code>` : ''}${c.after ? `<code class="after">${esc(c.after)}</code>` : ''}
          </a>`).join('')}</div>`).join('')}
      ${state.history.length ? sectionTitle('Previous versions') + `<div class="group">${state.history.map(h =>
        row(new Date(h.fetchedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }), `${h.duties.length} days`)).join('')}</div>` : ''}`,
  };
}

// ----- Settings & paywall -----
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

function viewSettings() {
  const s = state.settings;
  const bytes = new Blob([localStorage.getItem('redcrew.v1') ?? '']).size;
  return {
    tab: 'settings', title: 'Settings', large: true, live: true,
    html: `<div class="group"><div class="row profile"><span class="avatar big">${esc((s.crewName || 'C')[0])}</span>
        <span class="grow"><b>${esc(s.crewName || 'Crew member')}</b><small class="muted">${esc(s.airline)} · #${esc(s.staffID)}</small></span></div></div>
      <div class="group"><a class="row" href="${S.ECREW_URL}" target="_blank" rel="noopener">
        <span class="grow"><b>Open eCrew portal</b><small class="muted">${esc(s.airline)} crew schedule (official)</small></span><i class="chev">${ICON.external}</i></a></div>
      ${sectionTitle('Roster source')}<div class="group">
        ${row('Source', state.source === 'ecrew' ? `eCrew import · ${relative(state.imported.at)}` : 'Demo data')}
        <a class="row" href="#/import"><span>📥 ${state.source === 'ecrew' ? 'Re-import from eCrew' : 'Import from eCrew'}</span><i class="chev">${ICON.chevron}</i></a>
        ${state.source === 'ecrew' ? '<button class="row danger" data-act="use-demo">Switch back to demo roster</button>' : ''}</div>
      ${!isStandalone() ? `<div class="card install"><b>📲 Install RedCrew</b><p class="small">On iPhone: tap <b>Share</b> → <b>Add to Home Screen</b>. On Android: browser menu → <b>Install app</b>.</p></div>` : ''}
      <div class="group"><a class="row" href="#/paywall"><span>⭐️ ${s.pro ? 'RedCrew Pro – active' : 'Upgrade to Pro'}</span><i class="chev">${ICON.chevron}</i></a></div>
      ${sectionTitle('Display')}<div class="group">${toggle('utc', s.utc, 'Show times in UTC')}</div>
      ${sectionTitle('Notifications & briefings')}<div class="group">${toggle('notifications', s.notifications, 'Roster change alerts')}
        <a class="row" href="#/notams"><span>NOTAM filters</span><i class="chev">${ICON.chevron}</i></a></div>
      ${sectionTitle('Offline & sync')}<div class="group">
        <div class="row"><span>Connection</span>${pill(ui.online ? 'ONLINE' : 'OFFLINE', ui.online ? '#22c55e' : '#f59e0b')}</div>
        ${row('Last full download', state.lastSync ? relative(state.lastSync) : 'Never')}
        ${row('Saved roster', `${S.duties().length} days`)}
        ${row('Saved weather', `${savedStations()} airports`)}
        ${row('Saved briefings', state.archive.length)}
        ${row('Waiting to send', state.queue.length ? `${state.queue.length} action${state.queue.length > 1 ? 's' : ''}` : 'Nothing')}
        ${toggle('autoSync', s.autoSync, 'Download updates automatically')}
        <button class="row accent-btn" data-act="sync" ${!ui.online || ui.syncing ? 'disabled' : ''}>${ui.syncing ? `<span class="spinner"></span> ${esc(ui.syncing)}` : ui.online ? '⬇︎ Download all updates now' : 'Connect to download updates'}</button></div>
      <p class="foot">When the connection comes back, RedCrew sends queued actions, then downloads your roster, weather, briefings for the next 3 days and app updates.</p>
      ${sectionTitle('Diagnostics')}<div class="group">
        ${row('Last sync', state.snapshot ? relative(state.snapshot.fetchedAt) : 'Never')}
        ${row('Cached days', S.duties().length)}${row('Saved versions', state.history.length)}
        ${row('Offline storage', `${(bytes / 1024).toFixed(0)} KB`)}
        ${row('Mode', isStandalone() ? 'Installed app' : 'Browser')}
        <button class="row danger" data-act="reset">Reset local data</button></div>
      <div class="group"><button class="row danger" data-act="signout">Sign out</button></div>
      <p class="foot">RedCrew is a training project. Demo data only — not for operational use.</p>`,
  };
}

let selectedPlan = 'yearly';
function viewPaywall() {
  const plans = { monthly: ['$4.99', 'per month'], quarterly: ['$12.99', 'every 3 months'], yearly: ['$44.99', 'per year · save 25%'] };
  const feats = [['🔔', 'Instant roster change alerts'], ['✨', 'AI briefings with text-to-speech'], ['⛅️', 'Live METAR & TAF with flight category'],
    ['📡', 'Live flight tracking'], ['📅', 'Calendar export'], ['👥', 'See your crew’s schedules']];
  return {
    tab: 'settings', title: 'RedCrew Pro', back: '#/settings',
    html: `${hero(`<div class="pay-head"><div class="logo">${ICON.plane}</div><h2>RedCrew Pro</h2><p>Everything you need between report and release.</p></div>`)}
      <div class="card feats">${feats.map(([i, f]) => `<div>${i} ${f}</div>`).join('')}</div>
      ${Object.entries(plans).map(([k, [p, d]]) => `
        <button class="card plan ${selectedPlan === k ? 'sel' : ''}" data-act="plan" data-arg="${k}">
          <i class="radio"></i><span class="grow"><b>${k[0].toUpperCase() + k.slice(1)}</b><small class="muted">${d}</small></span><b>${p}</b></button>`).join('')}
      <button class="btn block" data-act="buy">Start 14-day free trial</button>
      <p class="foot center">Demo only — no purchase is made.</p>`,
  };
}

// ----- Import from eCrew -----
let pendingImport = null; // { result, label }
let importTz = 1;         // hours ahead of UTC used by the eCrew page (Algeria = +1)

function viewImport() {
  const r = pendingImport?.result;
  return {
    tab: 'settings', title: 'Import from eCrew', back: 'history',
    html: `${hero(`<div class="hero-top"><span>📥 YOUR REAL ROSTER</span></div>
        <h2 class="summary">Bring your eCrew schedule into RedCrew</h2>
        <p class="hero-p">Your roster is read on this phone only. RedCrew never sees your eCrew password and nothing is uploaded.</p>`)}
      <div class="card best">
        <b>⚡️ Fastest: the RedCrew button</b>
        <p class="small">Add it once, then each time: open <b>eCrew → Crew Schedule → My Schedule</b>, tap the <b>RedCrew</b> bookmark, come back here and tap <b>Paste</b>. You get exact UTC report/debrief times, routes, layover hotels and duty codes (RLH, SBY, EOS, AVLB…).</p>
        <button class="btn small" data-act="copy-bm">1 · Copy button code</button>
        <details><summary class="small">2 · How to add it as a bookmark</summary>
          <p class="small"><b>Computer (Chrome):</b> press Ctrl+Shift+B to show bookmarks → right-click the bar → <b>Add page…</b> → name <b>RedCrew</b>, paste the code as URL.</p>
          <p class="small"><b>iPhone (Safari):</b> bookmark any page → open Bookmarks → <b>Edit</b> → tap it → name <b>RedCrew</b>, replace the address with the code. On the eCrew page: tap the address bar, type <b>RedCrew</b>, tap the bookmark.</p>
          <code class="raw bm">${esc(BOOKMARKLET)}</code>
        </details>
      </div>
      <h3 class="sec">Or copy the page by hand</h3>
      <div class="steps">
        <div class="card step"><i>1</i><div class="grow"><b>Log in to eCrew</b><small class="muted">Use your own staff number and password on the official site.</small>
          <a class="btn small" href="${S.ECREW_URL}" target="_blank" rel="noopener">Open eCrew ↗</a></div></div>
        <div class="card step"><i>2</i><div class="grow"><b>Open your Crew Schedule</b><small class="muted">Then either:<br>• tap and hold the page → <b>Select All</b> → <b>Copy</b>, or<br>• <b>Share → Print → Save to Files</b> (PDF).</small></div></div>
        <div class="card step"><i>3</i><div class="grow"><b>Bring it here</b>
          <div class="imp-actions">
            <button class="btn small" data-act="paste">📋 Paste</button>
            <label class="btn small ghost">📄 Choose file<input type="file" id="impfile" accept=".pdf,.ics,.html,.htm,.txt,application/pdf,text/calendar,text/plain,text/html" hidden data-change-file="1"></label>
          </div>
          <textarea id="imptext" placeholder="…or paste the schedule text here" rows="5"></textarea>
          <label class="row tz"><span>Times shown in eCrew are</span>
            <select id="imptz"><option value="1" ${importTz === 1 ? 'selected' : ''}>Algeria (UTC+1)</option><option value="0" ${importTz === 0 ? 'selected' : ''}>UTC</option></select></label>
          <button class="btn block" data-act="read-import">Read roster</button>
        </div></div>
      </div>
      <div id="imp-result">${r ? importPreview() : ''}</div>`,
  };
}

function importPreview() {
  const { result: r, label } = pendingImport;
  if (!r.duties.length) {
    return `<div class="card warn-card"><b>⚠︎ No duties recognised</b>
      <p class="small">RedCrew couldn't find dates and flights in ${esc(label)}. Make sure you copied the <b>Crew Schedule</b> page (not the dashboard) and that the dates are visible.</p>
      ${r.unknownLines.length ? `<details><summary class="small">Lines it couldn't read</summary><code class="raw">${r.unknownLines.map(esc).join('<br>')}</code></details>` : ''}</div>`;
  }
  const flights = r.duties.filter(d => d.kind === 'flight').length;
  const first = r.duties[0].day, last = r.duties[r.duties.length - 1].day;
  return `${sectionTitle('Preview')}
    <div class="card stats">${stat(r.duties.length, 'Days')}${stat(flights, 'Flight days')}${stat(r.legs, 'Sectors')}${stat(iata(r.base), 'Base')}</div>
    <p class="foot">${fmt(first, { day: 'numeric', month: 'short' })} – ${fmt(last, { day: 'numeric', month: 'short', year: 'numeric' })} · from ${esc(label)}${r.exact ? ' · ✓ exact eCrew data' : ''}</p>
    <div class="list">${r.duties.slice(0, 8).map(d => dutyRow(d, false)).join('')}</div>
    ${r.duties.length > 8 ? `<p class="foot center">+ ${r.duties.length - 8} more days</p>` : ''}
    ${r.unknownLines.length ? `<details class="card"><summary class="small">${r.unknownLines.length} line(s) skipped</summary><code class="raw">${r.unknownLines.map(esc).join('<br>')}</code></details>` : ''}
    <button class="btn block" data-act="use-import">✓ Use this roster</button>
    <p class="foot center">Check a few days against eCrew before relying on it.</p>`;
}

async function runImport(getResult, label) {
  const box = $('#imp-result');
  if (box) box.innerHTML = '<div class="loading"><span class="spinner"></span><p class="muted">Reading roster…</p></div>';
  try {
    pendingImport = { result: await getResult(), label };
  } catch (e) {
    pendingImport = { result: { duties: [], legs: 0, unknownLines: [String(e.message || e)] }, label };
  }
  if ($('#imp-result')) { $('#imp-result').innerHTML = importPreview(); $('#imp-result').scrollIntoView({ behavior: 'smooth' }); }
}

// ---------- Onboarding ----------
function renderOnboarding() {
  document.body.classList.add('onboarding');
  $('#app').innerHTML = `<div class="onb">
    <div class="onb-logo">${ICON.plane}</div>
    <h1>RedCrew</h1><p>Your roster, weather and briefings — in your pocket.</p>
    <form data-submit="signin" class="onb-form">
      <select name="airline">${S.AIRLINES.map(a => `<option>${a}</option>`).join('')}</select>
      <input name="staff" inputmode="numeric" placeholder="Staff number" autocomplete="username" required minlength="4">
      <input name="password" type="password" placeholder="Demo password (not eCrew)" autocomplete="current-password" required minlength="4">
      <button class="btn white block">Sign in</button>
    </form>
    <a class="onb-link" href="${S.ECREW_URL}" target="_blank" rel="noopener">Open the official eCrew portal ↗</a>
    <small>Training project · demo data, any 4+ characters work</small></div>`;
}

// ---------- Router ----------
const ROUTES = [
  [/^#\/roster$/, viewRoster], [/^#\/duty\/([\w-]+)$/, viewDuty], [/^#\/leg\/([\w-]+)\/(\d+)$/, viewLeg],
  [/^#\/track\/([\w-]+)\/(\d+)$/, viewTrack], [/^#\/brief\/([\w-]+)\/(\d+)$/, viewBriefing], [/^#\/archive\/(.+)$/, viewArchived],
  [/^#\/crew\/(\d+)\/(\w+)\/(.+)$/, viewCrew], [/^#\/weather$/, viewWeather], [/^#\/station\/(\w{4})$/, viewStation],
  [/^#\/briefings$/, viewBriefings], [/^#\/notams$/, viewNotams], [/^#\/changes$/, viewChanges],
  [/^#\/settings$/, viewSettings], [/^#\/paywall$/, viewPaywall], [/^#\/import$/, viewImport],
];
const TABS = [['roster', 'Roster'], ['weather', 'Weather'], ['briefings', 'Briefings'], ['changes', 'Changes'], ['settings', 'Settings']];

let cleanup = null, current = null, lastHash = null, depth = 0;

function shell() {
  document.body.classList.remove('onboarding');
  $('#app').innerHTML = `
    <header id="nav"><div class="nav-bar"><div class="nav-left"></div><div class="nav-title"></div><div class="nav-actions"></div></div><h1 class="large-title"></h1><div id="netbar"></div></header>
    <main id="view"></main>
    <nav id="tabs">${TABS.map(([k, l]) => `<a href="#/${k}" data-tab="${k}">${ICON[k === 'briefings' ? 'brief' : k]}<span>${l}</span><em class="badge"></em></a>`).join('')}</nav>`;
}

function render(fromStore = false) {
  if (!state.settings.onboarded) { cleanup?.(); cleanup = null; current = null; return renderOnboarding(); }
  if (!$('#view')) shell();
  const hash = location.hash || '#/roster';
  if (fromStore && !current?.live) return updateTabs();

  let view = null;
  for (const [re, fn] of ROUTES) { const m = hash.match(re); if (m) { view = fn(...m.slice(1)); break; } }
  if (!view) { location.replace('#/roster'); return; }

  const main = $('#view');
  const sameRoute = hash === lastHash;
  const keep = sameRoute ? main.scrollTop : 0;
  if (!sameRoute && lastHash === '#/changes') { state.changes.forEach(c => { c.seen = true; }); S.saveQuiet(); }

  cleanup?.(); cleanup = null;
  current = view; lastHash = hash;

  $('.nav-left').innerHTML = view.back ? `<button class="back" data-act="back">${ICON.back}<span>Back</span></button>` : '';
  $('.nav-title').textContent = view.large ? '' : view.title;
  $('.nav-actions').innerHTML = view.actions ?? '';
  $('.large-title').textContent = view.large ? view.title : '';
  $('#nav').classList.toggle('has-large', !!view.large);
  main.className = view.full ? 'full' : '';
  main.innerHTML = view.html;
  main.scrollTop = keep;
  updateTabs(view.tab);
  const c = view.mount?.(main, !sameRoute);
  if (typeof c === 'function') cleanup = c;
}

function updateNet() {
  const bar = $('#netbar'); if (!bar) return;
  let html = '';
  if (ui.syncing) html = `<span class="spinner"></span> ${esc(ui.syncing)}`;
  else if (!ui.online) html = `✈︎ Offline mode · saved data${state.snapshot ? ` from ${relative(state.snapshot.fetchedAt)}` : ''}${state.queue.length ? ` · ${state.queue.length} waiting to send` : ''}`;
  bar.innerHTML = html;
  bar.className = html ? (ui.syncing ? 'show syncing' : 'show') : '';
}

function updateTabs(tab = current?.tab) {
  updateNet();
  document.querySelectorAll('#tabs a').forEach(a => {
    a.classList.toggle('active', a.dataset.tab === tab);
    if (a.dataset.tab === 'changes') { const n = S.unseen(); a.querySelector('.badge').textContent = n ? n : ''; }
  });
}

window.addEventListener('hashchange', () => {
  depth++;
  document.querySelectorAll('.sheet-wrap').forEach(el => el.remove());
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  render();
});
S.subscribe(() => render(true));

// ---------- Actions ----------
const ACTIONS = {
  back: () => {
    if (depth > 0) { depth -= 2; history.back(); } // the resulting hashchange adds 1 back
    else location.hash = !current?.back || current.back === 'history' ? '#/roster' : current.back;
  },
  month: d => { month = addMonthsUTC(month, Number(d)); render(); },
  refresh: () => (ui.online ? S.syncAll() : toast('✈︎ Offline – will update when connected')),
  sync: () => S.syncAll(),
  'roster-menu': async () => {
    const i = await sheet({ buttons: [{ label: 'Refresh' }, { label: 'Export month to Calendar (.ics)' }, { label: state.settings.utc ? 'Show local times' : 'Show times in UTC' }, { label: 'Open eCrew portal ↗' }, { label: '📥 Import from eCrew' }] });
    if (i === 0) ACTIONS.refresh();
    if (i === 1) { const n = await S.exportICS(S.dutiesInMonth(month)); toast(`📅 ${n} events exported`); }
    if (i === 2) { state.settings.utc = !state.settings.utc; S.save(); }
    if (i === 3) window.open(S.ECREW_URL, '_blank', 'noopener');
    if (i === 4) location.hash = '#/import';
  },
  checkin: async id => {
    const i = await sheet({ title: 'Check in?', message: 'This confirms to Crew Control that you are fit for duty and reporting as rostered.', buttons: [{ label: 'Check in' }] });
    if (i === 0) { const r = S.checkIn(id); navigator.vibrate?.(30); toast(r === 'queued' ? '⏳ Check-in queued – sends when online' : '✔︎ Checked in'); }
  },
  simulate: async () => {
    const found = await S.simulateChange();
    if (!found.length) toast('No visible change this time – try again');
  },
  'changes-menu': async () => {
    const i = await sheet({ buttons: [{ label: 'Mark all as read' }, { label: 'Clear history', destructive: true }] });
    if (i === 0) { state.changes.forEach(c => { c.seen = true; }); S.save(); }
    if (i === 1) { state.changes = []; S.save(); }
  },
  speak: (_, btn) => currentBriefing && speak(spokenText(currentBriefing), btn),
  'share-brief': async () => {
    if (!currentBriefing) return;
    const text = spokenText(currentBriefing);
    if (navigator.share) { try { await navigator.share({ title: `Briefing ${currentBriefing.flightNumber}`, text }); } catch { /* cancelled */ } }
    else { await navigator.clipboard?.writeText(text); toast('Copied to clipboard'); }
  },
  'notam-filter': () => { location.hash = '#/notams'; },
  'del-brief': id => { state.archive = state.archive.filter(b => b.id !== id); S.save(); },
  'del-fav': icao => { state.favorites = state.favorites.filter(f => f !== icao); S.save(); render(); },
  'refresh-wx': () => current?.mount?.($('#view'), false, true),
  reset: async () => {
    const i = await sheet({ title: 'Delete cached roster and history?', buttons: [{ label: 'Reset', destructive: true }] });
    if (i === 0) { S.resetData(); S.refresh({ notifyUser: false }); }
  },
  signout: async () => {
    const i = await sheet({ title: 'Sign out of RedCrew?', buttons: [{ label: 'Sign out', destructive: true }] });
    if (i === 0) { S.signOut(); location.hash = '#/roster'; render(); }
  },
  plan: k => { selectedPlan = k; render(); },
  paste: async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return toast('Clipboard is empty – copy the eCrew schedule first');
      $('#imptext').value = text;
      runImport(() => parseAny(text, { utcOffset: importTz }), text.includes('RCECREW1:') ? 'eCrew (RedCrew button)' : 'pasted text');
    } catch { toast('Tap and hold the box below → Paste'); $('#imptext')?.focus(); }
  },
  'read-import': () => {
    const text = $('#imptext')?.value || '';
    if (!text.trim()) return toast('Paste your eCrew schedule first');
    runImport(() => parseAny(text, { utcOffset: importTz }), text.includes('RCECREW1:') ? 'eCrew (RedCrew button)' : 'pasted text');
  },
  'use-import': () => {
    if (!pendingImport?.result.duties.length) return;
    const found = S.importRoster(pendingImport.result.duties, pendingImport.label);
    pendingImport = null;
    const d = new Date(state.imported.duties[0].day);
    month = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    toast(found.length ? `✓ Roster updated · ${found.length} change(s)` : '✓ Your eCrew roster is now in RedCrew');
    location.hash = '#/roster';
  },
  'use-demo': async () => {
    const i = await sheet({ title: 'Switch back to the demo roster?', message: 'Your imported roster will be removed from this phone.', buttons: [{ label: 'Use demo roster', destructive: true }] });
    if (i === 0) { await S.useDemoRoster(); month = startOfMonthUTC(Date.now()); toast('Demo roster restored'); }
  },
  'copy-bm': async () => {
    try { await navigator.clipboard.writeText(BOOKMARKLET); toast('Bookmark code copied'); } catch { toast('Select the code and copy it'); }
  },
  buy: () => { state.settings.pro = true; S.save(); toast('⭐️ Pro trial started (demo)'); location.hash = '#/settings'; },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  e.preventDefault();
  ACTIONS[el.dataset.act]?.(el.dataset.arg, el);
});

document.addEventListener('change', async e => {
  if (e.target.id === 'imptz') { importTz = Number(e.target.value); return; }
  if (e.target.id === 'impfile' && e.target.files?.[0]) {
    const file = e.target.files[0];
    runImport(() => parseFile(file, { utcOffset: importTz }), file.name);
    e.target.value = '';
    return;
  }
  const key = e.target.dataset.change;
  if (!key) return;
  const on = e.target.checked;
  if (key.startsWith('notam:')) {
    const c = key.slice(6), h = new Set(state.settings.hiddenNotams);
    on ? h.delete(c) : h.add(c);
    state.settings.hiddenNotams = [...h];
  } else {
    state.settings[key] = on;
    if (key === 'notifications' && on) await S.requestNotifications();
  }
  S.save();
});

document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-submit]');
  if (!form) return;
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (form.dataset.submit === 'add-station') {
    const icao = String(data.q || '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(icao)) return toast('Enter a 4-letter ICAO code');
    if (!state.favorites.includes(icao)) state.favorites.push(icao);
    S.save(); render();
  }
  if (form.dataset.submit === 'signin') {
    form.querySelector('button').textContent = 'Signing in…';
    await S.requestNotifications();
    S.resetData();
    Object.assign(state.settings, { onboarded: true, airline: data.airline, staffID: data.staff, crewName: `Crew ${data.staff}` });
    S.save();
    location.hash = '#/roster';
    render();
    S.syncAll({ quiet: true }).then(r => r ?? S.bootstrap());
  }
});

// ---------- Boot ----------
/** On launch / return to app: full download if online and due, otherwise just the roster check. */
function startupSync() {
  if (!state.settings.onboarded) return;
  const due = !state.lastSync || Date.now() - state.lastSync > 30 * 60 * 1000;
  if (navigator.onLine && state.settings.autoSync && due) S.syncAll({ quiet: true });
  else S.bootstrap();
}

render();
startupSync();
document.addEventListener('visibilitychange', () => { if (!document.hidden) startupSync(); });
setInterval(() => { if (state.settings.onboarded && current?.tab === 'roster') render(true); }, 60_000);

// App updates: a new service worker takes over → reload once so the new version is used.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    toast('✨ RedCrew updated');
    setTimeout(() => location.reload(), 900);
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
export { dayKey, DAY };
