// RedCrew – UI: hash router + views. No framework, no build step.
import {
  KINDS, iata, airport, hhmm, duration, dayKey, blockTime, dutyRoute, legRoute,
  startOfMonthUTC, addMonthsUTC, distanceKm, DAY,
} from './data.js';
import { getWeather, tafLines, CATEGORY_COLORS, makeBriefing, spokenText, savedStations } from './weather.js';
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
    <div class="leg-top"><b>${esc(leg.flightNumber)}</b><span class="muted small">${leg.estimated ? 'times estimated' : `${esc(leg.aircraft)} · ${esc(leg.reg)}`}</span>${href ? `<i class="chev">${ICON.chevron}</i>` : ''}</div>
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
    <div class="right">${d.kind === 'flight' ? `<small class="muted">${duration(blockTime(d))}</small>` : ''}</div>
  </${link ? 'a' : 'div'}>`;
}

function stationCard(st) {
  const m = st.metar, d = m?.decoded, cat = d?.category ?? '—';
  return `<a class="card station" href="#/station/${st.icao}">
    <div class="st-top"><b>${esc(st.icao)}</b><span class="muted">${esc(airport(st.icao)?.city ?? m?.name ?? '')}</span>${pill(cat, CATEGORY_COLORS[cat])}</div>
    ${m ? `<div class="wx"><span>💨 ${esc(d.windText)}</span><span>👁 ${esc(d.visText)}</span><span>☁︎ ${esc(d.ceilText)}</span>${d.tempC != null ? `<span>🌡 ${d.tempC}°</span>` : ''}</div>
      <code class="raw clamp">${esc(m.raw)}</code>
      ${st.stale ? `<small class="saved">💾 Saved ${relative(st.savedAt)}</small>` : ''}` : '<span class="muted small">Weather not available right now</span>'}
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

function connectCard() {
  return `${hero(`<div class="hero-top"><span>✈︎ ${esc(S.AIRLINE.toUpperCase())}</span></div>
      <h2 class="summary">Connect your eCrew roster</h2>
      <p class="hero-p">RedCrew shows your real schedule from eCrew — duties, report times, layovers and changes — and keeps it available offline.</p>`)}
    <a class="btn block" href="#/autosync">⚡️ Set up automatic sync</a>
    <a class="btn block ghost" href="#/import">Connect manually (button + paste)</a>
    <p class="foot center">Automatic sync updates your roster every 3 hours.</p>`;
}

function viewRoster() {
  if (!S.hasRoster()) {
    return { tab: 'roster', title: 'Roster', large: true, live: true, html: connectCard() };
  }
  const list = S.dutiesInMonth(month);
  const isCurrent = month === startOfMonthUTC(Date.now());
  const next = isCurrent ? S.nextDuty() : null;
  const block = list.reduce((s, d) => s + blockTime(d), 0);
  const sectors = list.reduce((s, d) => s + d.legs.length, 0);
  const working = list.filter(d => KINDS[d.kind].working).length;
  const cov = S.coverage();

  let nextHtml = '';
  if (next) {
    const f = next.legs[0], l = next.legs[next.legs.length - 1];
    nextHtml = `<a href="#/duty/${next.id}">${hero(`
      <div class="hero-top"><span>${KINDS[next.kind].icon} NEXT DUTY</span><span>${next.start > Date.now() ? `Starts ${relative(next.start)}` : 'In progress'}</span></div>
      ${f ? `<div class="leg-mid">${code(f.from, t(f.dep))}<div class="leg-line"><i class="plane-ico">${ICON.plane}</i><small>${esc(next.label || f.flightNumber)}</small></div>${code(l.to, t(l.arr), true)}</div>`
        : `<h2>${esc(next.label || KINDS[next.kind].title)}</h2>`}
      <div class="hero-bot"><span>${longDay(next.day)}</span><span>${f ? 'Report' : 'From'} ${t(next.start)}</span></div>`)}</a>`;
  }

  const status = !ui.online ? `✈︎ Offline · roster saved on this phone`
    : `✓ ${state.cloud.passphrase ? 'Auto-sync' : 'From eCrew'} · updated ${relative(state.imported.at)}${cov ? ` · until ${fmt(cov.to, { day: 'numeric', month: 'short' })}` : ''}`;

  return {
    tab: 'roster', title: monthTitle(month), large: true, live: true,
    actions: `<button class="icon" data-act="month" data-arg="-1" aria-label="Previous month">${ICON.back}</button>
              <button class="icon" data-act="month" data-arg="1" aria-label="Next month">${ICON.chevron}</button>
              <button class="icon" data-act="roster-menu" aria-label="More">${ICON.more}</button>`,
    html: `${nextHtml}
      <div class="card stats">${stat(duration(block), 'Block hrs*')}${stat(sectors, 'Sectors')}${stat(working, 'Duty days')}${stat(list.length - working, 'Days off')}</div>
      <a class="status" href="${state.cloud.passphrase ? '#/autosync' : '#/import'}">${status}${state.cloud.passphrase && state.cloud.error ? ` · ⚠︎ ${esc(state.cloud.error)}` : ' · ↻'}</a>
      ${!list.length ? empty('📅', 'Nothing for this month', 'Import this period from eCrew to see it here.') : ''}
      <div class="list">${list.map(d => dutyRow(d)).join('')}</div>
      ${list.some(d => d.estimatedTimes) ? '<p class="foot">* Block hours and sector times are estimated; report and debrief times are exact from eCrew.</p>' : ''}`,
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
      tab: 'roster', title: d.label ? d.label.split(' · ')[0] : k.title, back: '#/roster',
      html: `<div class="group">
        <div class="row"><span style="color:${k.color}">${k.icon} ${esc(d.label || k.title)}</span></div>
        ${row('Date', longDay(d.day))}
        ${k.working ? row('Start', t(d.start)) + row('End', t(d.end)) + row('Duration', duration(d.end - d.start)) : ''}
      </div>
      <p class="foot">From eCrew · times shown ${state.settings.utc ? 'in UTC' : 'in your phone’s time zone'}.</p>`,
    };
  }

  const days = S.pairing(d.pairing);
  const legs = days.flatMap(x => x.legs);
  const route = [legs[0].from, ...legs.map(l => l.to)].map(iata).join(' · ');
  const upcoming = d.end > Date.now();

  return {
    tab: 'roster', title: d.pairing, back: '#/roster', live: true,
    html: `${hero(`<h2 class="route">${esc(route)}</h2>
        <div class="stats on-hero">${stat(days.length, days.length === 1 ? 'Day' : 'Days')}${stat(legs.length, 'Sectors')}
        ${stat(duration(days.reduce((s, x) => s + blockTime(x), 0)), 'Block')}${stat(duration(days[days.length - 1].end - days[0].start), 'Away')}</div>`)}
      ${upcoming ? `<div class="card checkin">
        <div><b>Report ${t(d.start)}</b><p class="muted small">${esc(d.label ? `Flight ${d.label}` : '')} · check in through eCrew</p></div>
        <a class="btn" href="${S.ECREW_URL}" target="_blank" rel="noopener">eCrew ↗</a>
      </div>` : ''}
      ${days.map(day => `
        <h3 class="sec ${day.id === d.id ? 'accent' : ''}">Day ${day.pairingDay} · ${longDay(day.day)}<span>Report ${t(day.start)}</span></h3>
        ${day.legs.map((l, i) => legCard(l, `#/leg/${day.id}/${i}`)).join('')}
        ${day.hotel ? `<p class="hotel">🛏 ${esc(day.hotel)}</p>` : ''}`).join('')}
      <p class="foot">From eCrew · report and debrief times are exact${d.estimatedTimes ? '; sector times are estimated (exact times in eCrew → Duty details)' : ''}.</p>`,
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
        <a class="tile" href="#/track/${dutyId}/${i}"><span>🗺</span>Route map</a>
        <a class="tile" href="#/brief/${dutyId}/${i}"><span>⛅️</span>Weather briefing</a>
      </div>
      <div class="group">${row(leg.estimated ? 'Off-blocks (est.)' : 'Off-blocks', t(leg.dep))}${row(leg.estimated ? 'On-blocks (est.)' : 'On-blocks', t(leg.arr))}${row('Block time' + (leg.estimated ? ' (est.)' : ''), duration(leg.arr - leg.dep))}
        ${airport(leg.from) && airport(leg.to) ? row('Distance', `${Math.round(distanceKm(leg.from, leg.to) / 1.852)} nm`) : ''}${leg.aircraft !== '—' ? row('Aircraft', `${leg.aircraft} · ${leg.reg}`) : ''}</div>
      ${sectionTitle('Weather')}<div id="async"><div class="loading"><span class="spinner"></span></div></div>`,
    mount: async root => {
      const wx = await getWeather([leg.from, leg.to]);
      const box = $('#async', root); if (box) box.innerHTML = wx.map(stationCard).join('');
    },
  };
}

// ----- Route map (position estimated from schedule, Leaflet map) -----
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
        <small class="muted" id="tnote">Estimated position from schedule – not live tracking</small>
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
      $('#tlive', root).onclick = e => { live = !live; e.target.classList.toggle('on', live); $('#tnote', root).textContent = live ? 'Estimated position from schedule – not live tracking' : 'Drag to preview the route'; if (live) fromClock(); };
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
  return `${hero(`<div class="hero-top"><span>⛅️ WEATHER SUMMARY</span></div><h2 class="summary">${esc(b.summary)}</h2>
      <div class="hero-bot"><span>${esc(b.flightNumber)} · ${esc(b.route)}</span><span>${longDay(b.departure)}</span></div>`)}
    ${b.sections.map(s => `<div class="card"><h4>${s.icon} ${esc(s.title)}</h4><p>${esc(s.body)}</p></div>`).join('')}
    <p class="foot">Weather from NOAA Aviation Weather Center. NOTAMs are not included — use the official briefing package.</p>`;
}

let currentBriefing = null;
const briefActions = `<button class="icon" data-act="speak" aria-label="Read aloud">${ICON.speaker}</button>
                      <button class="icon" data-act="share-brief" aria-label="Share">${ICON.share}</button>`;

function viewBriefing(dutyId, i) {
  const { leg } = findLeg(dutyId, i);
  if (!leg) return { title: 'Briefing', back: '#/briefings', html: '' };
  return {
    tab: 'briefings', title: 'Briefing', back: `#/leg/${dutyId}/${i}`, actions: briefActions,
    html: `<div id="async"><div class="loading"><span class="spinner"></span><p class="muted">Reading METAR and TAF…</p></div></div>`,
    mount: async root => {
      const b = await makeBriefing(leg);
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
        ${wx.every(s => s.unavailable) ? '<p class="warn">⚠︎ Weather service not reachable right now.</p>' : ''}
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
      box.innerHTML = `${st.stale ? `<p class="warn">💾 Saved ${relative(st.savedAt)}</p>` : ''}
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

// ----- Changes -----
function viewChanges() {
  const groups = {};
  for (const c of state.changes) (groups[c.detectedAt] ??= []).push(c);
  const color = { added: '#22c55e', removed: '#ef4444', modified: '#f59e0b' };
  return {
    tab: 'changes', title: 'Changes', large: true, live: true,
    actions: state.changes.length ? `<button class="icon" data-act="changes-menu" aria-label="More">${ICON.more}</button>` : '',
    html: `<a class="card action" href="#/import"><span>↻ Update from eCrew</span><i class="chev">${ICON.chevron}</i></a>
      <p class="foot">Each time you update, RedCrew compares eCrew with your saved roster and lists every change here.</p>
      ${!state.changes.length ? empty('✅', 'No changes yet', 'Changes appear here after you update from eCrew.') : ''}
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
  const s = state.settings, p = state.profile;
  const bytes = new Blob([localStorage.getItem('redcrew.v1') ?? '']).size;
  const cov = S.coverage();
  return {
    tab: 'settings', title: 'Settings', large: true, live: true,
    html: `<div class="group"><div class="row profile"><span class="avatar big">${esc((p?.name || 'C')[0])}</span>
        <span class="grow"><b>${esc(p?.name || 'Crew member')}</b><small class="muted">${esc([p?.rank, p?.fleet, p?.base].filter(Boolean).join(' · ') || S.AIRLINE)}</small>
        ${p?.staff ? `<small class="muted">${esc(S.AIRLINE)} · #${esc(p.staff)}</small>` : ''}</span></div></div>
      ${sectionTitle('eCrew')}<div class="group">
        ${row('Roster', S.hasRoster() ? `${S.duties().length} days${cov ? ` · until ${fmt(cov.to, { day: 'numeric', month: 'short' })}` : ''}` : 'Not connected')}
        ${S.hasRoster() ? row('Last update', relative(state.imported.at)) : ''}
        <a class="row" href="#/autosync"><span>⚡️ Automatic sync</span><span class="muted">${state.cloud.passphrase ? (state.cloud.error ? 'Check' : 'On') : 'Off'} <i class="chev">${ICON.chevron}</i></span></a>
        <a class="row" href="#/import"><span>↻ ${S.hasRoster() ? 'Update manually' : 'Connect manually'}</span><i class="chev">${ICON.chevron}</i></a>
        <a class="row" href="${S.ECREW_URL}" target="_blank" rel="noopener"><span>Open eCrew</span><i class="chev">${ICON.external}</i></a></div>
      ${!isStandalone() ? `<div class="card install"><b>📲 Install RedCrew</b><p class="small">iPhone: <b>Share</b> → <b>Add to Home Screen</b>. Android: browser menu → <b>Install app</b>.</p></div>` : ''}
      ${sectionTitle('Display & alerts')}<div class="group">${toggle('utc', s.utc, 'Show times in UTC')}${toggle('notifications', s.notifications, 'Roster change alerts')}</div>
      ${sectionTitle('Offline')}<div class="group">
        <div class="row"><span>Connection</span>${pill(ui.online ? 'ONLINE' : 'OFFLINE', ui.online ? '#22c55e' : '#f59e0b')}</div>
        ${row('Saved weather', `${savedStations()} airports`)}${row('Saved briefings', state.archive.length)}
        ${toggle('autoSync', s.autoSync, 'Refresh weather automatically')}
        <button class="row accent-btn" data-act="sync" ${!ui.online || ui.syncing || !S.hasRoster() ? 'disabled' : ''}>${ui.syncing ? `<span class="spinner"></span> ${esc(ui.syncing)}` : '⬇︎ Refresh weather & briefings'}</button>
        ${row('Storage used', `${(bytes / 1024).toFixed(0)} KB`)}</div>
      <div class="group"><button class="row danger" data-act="disconnect">Disconnect eCrew & delete data</button></div>
      <p class="foot">RedCrew is an independent app for ${esc(S.AIRLINE)} crew. Always confirm duties in eCrew.</p>`,
  };
}

// ----- Automatic sync (GitHub Actions) -----
function viewAutoSync() {
  const c = state.cloud, on = !!c.passphrase;
  const repo = 'https://github.com/chinouneredouane/redcrew';
  return {
    tab: 'settings', title: 'Automatic sync', back: 'history', live: true,
    html: `${hero(`<div class="hero-top"><span>⚡️ AUTOMATIC</span></div>
        <h2 class="summary">Your roster updates by itself</h2>
        <p class="hero-p">Every 3 hours a GitHub Action logs in to eCrew for you, reads your schedule and publishes it <b>encrypted</b>. Only this phone, with your passphrase, can read it.</p>`)}
      ${on ? `<div class="group">
          <div class="row"><span>Status</span>${pill(c.error ? 'CHECK' : 'ON', c.error ? '#f59e0b' : '#22c55e')}</div>
          ${c.error ? `<div class="row"><span class="muted small">${esc(c.error)}</span></div>` : ''}
          ${row('Last roster change', c.updated ? relative(c.updated) : '—')}
          ${row('Last check', c.checkedAt ? relative(c.checkedAt) : '—')}
          <button class="row accent-btn" data-act="cloud-sync">↻ Check now</button>
          <button class="row danger" data-act="cloud-off">Turn off on this phone</button></div>` : ''}
      <div class="card best">
        <b>1 · Add 3 secrets in GitHub (once)</b>
        <p class="small">Open <a class="link" href="${repo}/settings/secrets/actions/new" target="_blank" rel="noopener">GitHub → Secrets → New secret ↗</a> and add each one (Name → Secret → Add secret):</p>
        <ol class="small steps-ol">
          <li><code>ECREW_USER</code> — your staff number</li>
          <li><code>ECREW_PASS</code> — your eCrew password (change it first, since it was shared in a chat)</li>
          <li><code>RC_PASSPHRASE</code> — a long phrase you invent, e.g. 4 random words</li>
        </ol>
        <p class="small muted">GitHub stores secrets encrypted; nobody can read them back — not even you or the repo’s visitors.</p>
      </div>
      <div class="card best">
        <b>2 · Run the first sync</b>
        <p class="small">Open <a class="link" href="${repo}/actions/workflows/ecrew-sync.yml" target="_blank" rel="noopener">Actions → eCrew sync ↗</a> → <b>Run workflow</b>. It takes about 2 minutes, then repeats every 3 hours.</p>
      </div>
      <form class="card best" data-submit="cloud-pass">
        <b>3 · Enter the same passphrase here</b>
        <input name="pass" type="password" autocomplete="off" placeholder="RC_PASSPHRASE" class="pass-input" required>
        <button class="btn block">${on ? 'Update passphrase' : 'Turn on automatic sync'}</button>
        <p class="small muted">Saved only on this phone. It unlocks the encrypted roster.</p>
      </form>`,
  };
}

// ----- Import from eCrew -----
let pendingImport = null; // { result, label }
let importTz = 0;         // eCrew shows UTC by default ("Times in UTC")

function viewImport() {
  const r = pendingImport?.result;
  const has = S.hasRoster();
  return {
    tab: 'settings', title: has ? 'Update from eCrew' : 'Connect eCrew', back: 'history',
    html: `<div id="imp-result">${r ? importPreview() : ''}</div>
      ${state.cloud.passphrase ? '' : `<a class="card import-cta" href="#/autosync"><span>⚡️</span><span class="grow"><b>Prefer automatic?</b><small>Set up automatic sync – no button, no paste</small></span><i class="chev">${ICON.chevron}</i></a>`}
      ${has ? '' : hero(`<div class="hero-top"><span>✈︎ ${esc(S.AIRLINE.toUpperCase())}</span></div>
        <h2 class="summary">Connect your eCrew roster</h2>
        <p class="hero-p">RedCrew reads your schedule straight from eCrew's own data. It never asks for your eCrew password and nothing is uploaded.</p>`)}

      <div class="card best">
        <b>1 · Add the RedCrew button (once)</b>
        <p class="small"><b>On a computer (Chrome / Edge):</b> show the bookmarks bar (Ctrl+Shift+B), then <b>drag this button onto it</b>:</p>
        <p class="center"><a class="bm-link" href="${esc(BOOKMARKLET)}" data-act="bm-info">⬇︎ RedCrew</a></p>
        <details><summary class="small">On iPhone / iPad (Safari)</summary>
          <ol class="small steps-ol">
            <li><button class="link" data-act="copy-bm">Tap here to copy the button code</button></li>
            <li>In Safari, tap <b>Share → Add Bookmark</b> on any page, name it <b>RedCrew</b>, Save.</li>
            <li>Open <b>Bookmarks → Edit</b>, tap <b>RedCrew</b>, delete the address and <b>paste</b> the code. Done.</li>
          </ol></details>
      </div>

      <div class="card best">
        <b>2 · Get your roster</b>
        <ol class="small steps-ol">
          <li><a class="link" href="${S.ECREW_URL}" target="_blank" rel="noopener">Open eCrew ↗</a> and log in as usual.</li>
          <li>Tap the <b>RedCrew</b> bookmark. (On iPhone: tap the address bar, type <b>RedCrew</b>, choose the bookmark.) It opens My Schedule if needed — tap it again there.</li>
          <li>When it says “duties copied”, come back here:</li>
        </ol>
        <button class="btn block" data-act="paste">📋 Paste from eCrew</button>
        <p class="small muted center">Next month: press <b>Next Period</b> in eCrew and repeat — RedCrew keeps both.</p>
      </div>

      <details class="card"><summary class="small">Other ways (file, manual paste)</summary>
        <div class="imp-actions">
          <label class="btn small ghost">📄 Choose file<input type="file" id="impfile" accept=".txt,.pdf,.ics,.html,.htm,application/pdf,text/calendar,text/plain,text/html" hidden></label>
        </div>
        <textarea id="imptext" placeholder="…or paste here" rows="4"></textarea>
        <label class="row tz"><span>Times in the pasted text are</span>
          <select id="imptz"><option value="0" ${importTz === 0 ? 'selected' : ''}>UTC</option><option value="1" ${importTz === 1 ? 'selected' : ''}>Algeria (UTC+1)</option></select></label>
        <button class="btn small" data-act="read-import">Read</button>
      </details>`,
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
    ${r.profile ? `<p class="foot">👤 ${esc(r.profile.name)} · ${esc(r.profile.rank)} · ${esc(r.profile.fleet)} · ${esc(r.profile.base)}</p>` : ''}
    <p class="foot">${fmt(first, { day: 'numeric', month: 'short' })} – ${fmt(last, { day: 'numeric', month: 'short', year: 'numeric' })} · from ${esc(label)}${r.exact ? ' · ✓ eCrew data' : ''}</p>
    <div class="list">${r.duties.slice(0, 8).map(d => dutyRow(d, false)).join('')}</div>
    ${r.duties.length > 8 ? `<p class="foot center">+ ${r.duties.length - 8} more days</p>` : ''}
    ${r.unknownLines.length ? `<details class="card"><summary class="small">${r.unknownLines.length} line(s) skipped</summary><code class="raw">${r.unknownLines.map(esc).join('<br>')}</code></details>` : ''}
    <button class="btn block" data-act="use-import">✓ Save roster</button>`;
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
    <h1>RedCrew</h1><p>Your ${esc(S.AIRLINE)} roster from eCrew —<br>offline, with change alerts and airport weather.</p>
    <button class="btn white block onb-go" data-act="start">Get started</button>
    <small>Independent crew app · works with AIMS eCrew</small></div>`;
}

// ---------- Router ----------
const ROUTES = [
  [/^#\/roster$/, viewRoster], [/^#\/duty\/([\w-]+)$/, viewDuty], [/^#\/leg\/([\w-]+)\/(\d+)$/, viewLeg],
  [/^#\/track\/([\w-]+)\/(\d+)$/, viewTrack], [/^#\/brief\/([\w-]+)\/(\d+)$/, viewBriefing], [/^#\/archive\/(.+)$/, viewArchived],
  [/^#\/weather$/, viewWeather], [/^#\/station\/(\w{4})$/, viewStation],
  [/^#\/briefings$/, viewBriefings], [/^#\/changes$/, viewChanges],
  [/^#\/settings$/, viewSettings], [/^#\/import$/, viewImport], [/^#\/autosync$/, viewAutoSync],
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
  else if (!ui.online) html = `✈︎ Offline · ${S.hasRoster() ? 'roster saved on this phone' : 'connect to the internet to set up'}`;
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
  refresh: () => { location.hash = '#/import'; },
  start: async () => { await S.requestNotifications(); state.settings.onboarded = true; S.save(); location.hash = '#/import'; render(); },
  'bm-info': () => toast('Drag this button to your bookmarks bar'),
  'cloud-sync': async () => {
    toast('Checking eCrew sync…');
    const r = await S.cloudSync({ force: true });
    if (r) toast(r.length ? `✓ ${r.length} roster change(s)` : '✓ Roster up to date');
    else if (state.cloud.error) toast(`⚠︎ ${state.cloud.error}`);
    render();
  },
  'cloud-off': () => { state.cloud = { passphrase: '', updated: 0, checkedAt: 0, error: null }; S.save(); toast('Automatic sync off on this phone'); },
  disconnect: async () => {
    const i = await sheet({ title: 'Disconnect eCrew?', message: 'Your roster, history and briefings will be deleted from this phone.', buttons: [{ label: 'Disconnect & delete', destructive: true }] });
    if (i === 0) { S.disconnect(); location.hash = '#/roster'; render(); }
  },
  sync: () => S.syncAll(),
  'roster-menu': async () => {
    const i = await sheet({ buttons: [{ label: '↻ Update from eCrew' }, { label: 'Export month to Calendar (.ics)' }, { label: state.settings.utc ? 'Show local times' : 'Show times in UTC' }, { label: 'Open eCrew ↗' }] });
    if (i === 0) location.hash = '#/import';
    if (i === 1) { const n = await S.exportICS(S.dutiesInMonth(month)); toast(`📅 ${n} events exported`); }
    if (i === 2) { state.settings.utc = !state.settings.utc; S.save(); }
    if (i === 3) window.open(S.ECREW_URL, '_blank', 'noopener');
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
  'del-brief': id => { state.archive = state.archive.filter(b => b.id !== id); S.save(); },
  'del-fav': icao => { state.favorites = state.favorites.filter(f => f !== icao); S.save(); render(); },
  'refresh-wx': () => current?.mount?.($('#view'), false, true),
  paste: async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return toast('Clipboard is empty – copy the eCrew schedule first');
      $('#imptext').value = text;
      runImport(() => parseAny(text, { utcOffset: importTz }), text.includes('RCECREW1:') ? 'eCrew' : 'pasted text');
    } catch { toast('Open “Other ways” below and paste into the box'); }
  },
  'read-import': () => {
    const text = $('#imptext')?.value || '';
    if (!text.trim()) return toast('Paste your eCrew schedule first');
    runImport(() => parseAny(text, { utcOffset: importTz }), text.includes('RCECREW1:') ? 'eCrew (RedCrew button)' : 'pasted text');
  },
  'use-import': () => {
    if (!pendingImport?.result.duties.length) return;
    const found = S.importRoster(pendingImport.result.duties, pendingImport.label, pendingImport.result.profile);
    pendingImport = null;
    const d = new Date(state.imported.duties[0].day);
    month = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    toast(found.length ? `✓ Roster updated · ${found.length} change(s)` : '✓ Roster saved from eCrew');
    location.hash = found.length ? '#/changes' : '#/roster';
    S.syncAll({ quiet: true });
  },
  'copy-bm': async () => {
    try { await navigator.clipboard.writeText(BOOKMARKLET); toast('✓ Button code copied'); } catch { toast('Copy failed – use a computer to drag the button'); }
  },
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
  state.settings[key] = on;
  if (key === 'notifications' && on) await S.requestNotifications();
  S.save();
});

document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-submit]');
  if (!form) return;
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (form.dataset.submit === 'cloud-pass') {
    const pass = String(data.pass || '');
    if (pass.length < 8) return toast('Use at least 8 characters');
    state.cloud = { passphrase: pass, updated: 0, checkedAt: 0, error: null };
    state.settings.onboarded = true;
    S.save();
    toast('Checking eCrew sync…');
    const r = await S.cloudSync({ force: true });
    if (r) { toast('✓ Roster synced from eCrew'); location.hash = '#/roster'; }
    else toast(state.cloud.error ? `⚠︎ ${state.cloud.error}` : 'Saved');
    render();
    return;
  }
  if (form.dataset.submit === 'add-station') {
    const icao = String(data.q || '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(icao)) return toast('Enter a 4-letter ICAO code');
    if (!state.favorites.includes(icao)) state.favorites.push(icao);
    S.save(); render();
  }
});

// ---------- Boot ----------
/** On launch / return to app: full download if online and due, otherwise just the roster check. */
function startupSync() {
  if (!state.settings.onboarded) return;
  if (state.cloud.passphrase && Date.now() - state.cloud.checkedAt > 10 * 60 * 1000) S.cloudSync();
  const due = !state.lastSync || Date.now() - state.lastSync > 30 * 60 * 1000;
  if (navigator.onLine && state.settings.autoSync && due) S.syncAll({ quiet: true });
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
