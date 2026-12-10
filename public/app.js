/* Isanpur Mandir Tri-Dashabdi Mahotsav — Study Circle registration & QR check-in (client) */
'use strict';
const APP_NAME = 'Isanpur Mandir Tri-Dashabdi Mahotsav';
const LOGO = '/logo.webp';
const AREAS = ['Isanpur', 'Maninagar', 'Vatva', 'Vastral', 'Other'];
const GENDERS = ['Yuvak', 'Yuvati'];
const SCANNER_LIB = 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js';
const LOGO_IMG = new Image(); LOGO_IMG.src = LOGO;

/* Temple silhouette (line-art) */
const TEMPLE_D = 'M6 132H194V124H6Z M16 124H184V116H16Z M58 116V84H142V116Z M92 116V100Q100 88 108 100V116Z M66 108V96Q71 90 76 96V108Z M124 108V96Q129 90 134 96V108Z M62 84V80H138V84Z M72 80Q76 52 100 22Q124 52 128 80Z M96 22H104V16H96Z M99 16V2H101V16Z M101 2L118 7L101 12Z M24 116V92H58V116Z M34 116V104Q41 96 48 104V116Z M22 92Q40 60 58 92Z M40 76V68H42V76Z M42 68L50 71L42 74Z M142 116V92H176V116Z M152 116V104Q159 96 166 104V116Z M142 92Q160 60 178 92Z M158 76V68H160V76Z M160 68L168 71L160 74Z';
const TEMPLE = (cls = '') => `<svg class="${cls}" viewBox="0 0 200 134" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${TEMPLE_D}"/></svg>`;
const banner = (t, sub, kick = 'Tri-Dashabdi Mahotsav') => `<div class="bn">${TEMPLE()}<div class="k">${esc(kick)}</div><h2>${esc(t)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;

/* ============ API & AUTH ============ */
const auth = { token: localStorage.getItem('sc_token'), user: JSON.parse(localStorage.getItem('sc_user') || 'null') };
function setAuth(token, user) {
  auth.token = token; auth.user = user;
  if (token) { localStorage.setItem('sc_token', token); localStorage.setItem('sc_user', JSON.stringify(user)); }
  else { localStorage.removeItem('sc_token'); localStorage.removeItem('sc_user'); }
}
const me = () => auth.user;

async function api(path, { method = 'GET', body, query } = {}) {
  let url = '/api/' + path;
  if (query) {
    const p = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null));
    if ([...p].length) url += '?' + p;
  }
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(auth.token ? { Authorization: 'Bearer ' + auth.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error('Network error — check your internet connection and try again'); }
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (res.status === 401 && auth.token) {
    setAuth(null, null); nav();
    location.hash = '#/login?next=' + encodeURIComponent(location.hash);
    throw new Error('Your login expired, please log in again');
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/* ============ HELPERS ============ */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtD = (d) => d ? new Date(d + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtT = (t) => { if (!t) return ''; const [h, m] = t.split(':'); const d = new Date(); d.setHours(h, m); return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); };
const fmtDT = (v) => v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '—';
const age = (dob) => { if (!dob) return ''; const d = new Date(dob), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a; };
const areaOf = (r) => r.area === 'Other' ? (r.areaOther ? 'Other: ' + r.areaOther : 'Other') : r.area;
const sessLine = (s) => `${fmtD(s.date)} · ${fmtT(s.start)}${s.end ? ' – ' + fmtT(s.end) : ''}`;
const MOBILE = /^[6-9]\d{9}$/;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('s'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('s'), 2800); }
function loading() { $('#app').innerHTML = '<div class="loading"><i></i><div>Loading…</div></div>'; }
function csv(name, rows) {
  const t = rows.map((r) => r.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + t], { type: 'text/csv' })); a.download = name; a.click();
}
const toMap = (rows) => Object.fromEntries(rows.map((r) => [r.k, r.n]));
function bars(map, order) {
  const keys = order || Object.keys(map).sort((a, b) => map[b] - map[a]);
  const mx = Math.max(1, ...keys.map((k) => map[k] || 0));
  if (!keys.length) return '<p class="mu sm">No data yet</p>';
  return '<div class="bars">' + keys.map((k) => `<div class="b"><span>${esc(k)}</span><div class="t"><div class="f" style="width:${(map[k] || 0) / mx * 100}%"></div></div><b>${map[k] || 0}</b></div>`).join('') + '</div>';
}
function cols(labels, vals) {
  const mx = Math.max(1, ...vals);
  return `<div class="cols">${vals.map((v) => `<div class="c"><em>${v || ''}</em><i style="height:${v / mx * 100}%"></i></div>`).join('')}</div><div class="xl">${labels.map((l) => `<span>${esc(l)}</span>`).join('')}</div>`;
}
function busy(btn, on, text) { if (!btn) return; if (on) { btn._t = btn.textContent; btn.disabled = true; btn.textContent = text || 'Please wait…'; } else { btn.disabled = false; btn.textContent = btn._t; } }
function loadScript(src) {
  return new Promise((ok, fail) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Could not load scanner library')); document.head.appendChild(s); });
}

/* ============ QR & PASS IMAGE ============ */
const qrText = (r) => 'QRC:' + r.id;
function drawQR(canvas, text, size) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), m = 4, cell = Math.floor(size / (n + m * 2)), s = cell * (n + m * 2);
  canvas.width = canvas.height = s; const c = canvas.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, s, s); c.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect((k + m) * cell, (r + m) * cell, cell, cell);
  return canvas;
}
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function trim(c, t, w) { t = String(t); if (c.measureText(t).width <= w) return t; while (t.length && c.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }
function passImage(r) {
  const s = r.session || {}, W = 720, H = 1170, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const SERIF = '"Cormorant Garamond",Georgia,serif', SANS = 'Mukta,system-ui,sans-serif';
  c.fillStyle = '#fbf5e9'; c.fillRect(0, 0, W, H);
  c.save(); rr(c, 14, 14, W - 28, H - 28, 28); c.clip(); c.fillStyle = '#fffdf7'; c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(W * .9, 250, 20, W * .7, 120, 620); g.addColorStop(0, '#a33545'); g.addColorStop(.5, '#7a1f2b'); g.addColorStop(1, '#4a0f18');
  c.fillStyle = g; c.fillRect(0, 0, W, 250);
  c.save(); c.globalAlpha = .16; c.fillStyle = '#c79a3e'; c.translate(W - 520, 250 - 130 * 1.5); c.scale(1.5, 1.5); c.fill(new Path2D(TEMPLE_D), 'evenodd'); c.restore();
  const lw = 168, lh = Math.round(lw * LOGO_IMG.naturalHeight / (LOGO_IMG.naturalWidth || 1)) || 175, lx = W - 56 - lw, ly = (250 - lh) / 2;
  if (LOGO_IMG.complete && LOGO_IMG.naturalWidth) { c.save(); rr(c, lx, ly, lw, lh, 20); c.clip(); c.drawImage(LOGO_IMG, lx, ly, lw, lh); c.restore(); c.strokeStyle = '#c79a3e'; c.lineWidth = 4; rr(c, lx, ly, lw, lh, 20); c.stroke(); }
  const TW = lx - 56 - 24;
  c.fillStyle = '#c79a3e'; c.fillRect(0, 250, W, 6);
  c.fillStyle = '#f4e4bc'; c.font = `600 18px ${SANS}`; c.letterSpacing = '4px'; c.fillText('ISANPUR MANDIR', 56, 64); c.fillText('TRI-DASHABDI MAHOTSAV', 56, 90); c.letterSpacing = '0px';
  c.fillStyle = '#fff'; c.font = `700 60px ${SERIF}`; c.fillText(trim(c, s.title || '', TW), 56, 160);
  c.fillStyle = '#f0d9b8'; c.font = `500 22px ${SANS}`; c.fillText(trim(c, sessLine(s), TW), 56, 206);
  const qs = 420, qx = (W - qs) / 2, qy = 296; c.fillStyle = '#fff'; rr(c, qx - 16, qy - 16, qs + 32, qs + 32, 22); c.fill(); c.strokeStyle = '#ecdfc6'; c.lineWidth = 2; c.stroke();
  c.strokeStyle = '#c79a3e'; c.lineWidth = 5; c.beginPath(); c.moveTo(qx - 22, qy + 24); c.lineTo(qx - 22, qy - 22); c.lineTo(qx + 24, qy - 22); c.moveTo(qx + qs + 22, qy + qs - 24); c.lineTo(qx + qs + 22, qy + qs + 22); c.lineTo(qx + qs - 24, qy + qs + 22); c.stroke();
  c.drawImage(drawQR(document.createElement('canvas'), qrText(r), qs), qx, qy, qs, qs);
  c.textAlign = 'center'; c.fillStyle = '#7a1f2b'; c.font = `700 50px ${SERIF}`; c.fillText(trim(c, r.name, W - 112), W / 2, 808);
  c.fillStyle = '#806b5c'; c.font = '22px ui-monospace,Consolas,monospace'; c.fillText(r.id, W / 2, 846); c.textAlign = 'left';
  c.fillStyle = '#f7ebe0'; rr(c, 48, 878, W - 96, 214, 18); c.fill();
  let y = 924;
  [['Venue', s.venue], ['Mobile', r.mobile], ['Gender', r.gender || '—'], ['Area', areaOf(r)]].forEach(([k, v]) => { c.fillStyle = '#806b5c'; c.font = `500 24px ${SANS}`; c.fillText(k, 80, y); c.fillStyle = '#2e1a14'; c.font = `600 25px ${SANS}`; c.fillText(trim(c, v || '', W - 300), 210, y); y += 44; });
  c.fillStyle = '#806b5c'; c.font = `22px ${SANS}`; c.textAlign = 'center'; c.fillText(trim(c, s.notes || 'Show this QR at the entry gate.', W - 112), W / 2, H - 42);
  c.restore(); c.strokeStyle = '#c79a3e'; c.lineWidth = 3; rr(c, 14, 14, W - 28, H - 28, 28); c.stroke();
  return cv;
}

/* ============ ROUTER ============ */
const routes = [
  ['#/', home], ['#/register', register], ['#/register/:id', register], ['#/find', find], ['#/pass/:id', pass], ['#/login', login], ['#/logout', logout],
  ['#/scan', scan, 'scanner'],
  ['#/admin', adminDash, 'admin'], ['#/admin/registrations', adminRegs, 'admin'], ['#/admin/sessions', adminSessions, 'admin'],
  ['#/admin/users', adminUsers, 'admin'], ['#/admin/settings', adminSettings, 'admin'], ['#/admin/scanners', adminScanners, 'admin'], ['#/admin/logs', adminLogs, 'admin'],
];
let scanner = null, timers = [], renderId = 0;
const guard = () => { const t = renderId; return () => t === renderId; };
async function stopCam() { if (scanner) { const s = scanner; scanner = null; try { await s.stop(); } catch { } try { s.clear(); } catch { } } }
async function route() {
  renderId++; timers.forEach(clearInterval); timers = []; window._popCleanup?.(); await stopCam();
  const h = (location.hash || '#/').split('?')[0];
  for (const [pat, fn, role] of routes) {
    const m = h.match(new RegExp('^' + pat.replace(/:\w+/g, '([^/]+)') + '$'));
    if (!m) continue;
    const u = me();
    if (role && !u) { location.hash = '#/login?next=' + encodeURIComponent(location.hash); return; }
    if (role === 'admin' && u.role !== 'admin') { location.hash = '#/scan'; return; }
    nav(); window.scrollTo(0, 0);
    try { await fn(...m.slice(1).map(decodeURIComponent)); }
    catch (e) { $('#app').innerHTML = `<div class="card narrow">${banner('Something went wrong', '')}<p>${esc(e.message)}</p><button class="btn" onclick="route()">Try again</button></div>`; }
    return;
  }
  nav(); $('#app').innerHTML = `<div class="card narrow">${banner('Page not found', '')}<a class="btn" href="#/">Go home</a></div>`;
}
function brand() { $('#brand').innerHTML = `<img src="${LOGO}" alt="${APP_NAME} logo"><span><b>${APP_NAME}</b><small>BAPS Swaminarayan Sanskardham, Isanpur</small></span>`; }
function nav() {
  const u = me(), h = (location.hash || '#/').split('?')[0];
  const L = (href, t) => `<a href="${href}" class="${(h === href || (href !== '#/' && h.startsWith(href + '/'))) ? 'on' : ''}">${t}</a>`;
  let s = L('#/', 'Home') + L('#/register', 'Register') + L('#/find', 'My QR');
  if (u) { s += L('#/scan', 'Scanner'); if (u.role === 'admin') s += L('#/admin', 'Admin'); s += `<span class="pill n">${esc(u.username)} · ${u.role}</span><a href="#/logout">Logout</a>`; }
  else s += L('#/login', 'Staff login');
  $('#nav').innerHTML = s;
}
window.addEventListener('hashchange', route);

/* ============ PUBLIC: HOME ============ */
const PIN = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>';
const bannerUrl = (e) => `/api/public/banner?id=${e.id}&v=${e.bannerV}`;
const multiline = (t) => esc(t).replace(/\n/g, '<br>');
const mapEmbed = (site) => `https://maps.google.com/maps?q=${encodeURIComponent(site.mapPin || site.address)}&z=16&output=embed`;

function eventCard(e) {
  const d = new Date(e.date + 'T00:00');
  const isToday = e.date === todayStr();
  const media = e.hasBanner
    ? `<img class="evimg" src="${bannerUrl(e)}" alt="${esc(e.title)}" loading="lazy">`
    : `<div class="evph">${TEMPLE()}<span>${esc(e.title)}</span></div>`;
  let badge, action = '';
  if (e.kind === 'open') badge = '<span class="pill n">Open for all · No registration needed</span>';
  else if (e.open) {
    badge = '<span class="pill ok">Registration open</span>';
    action = `<a class="btn" href="#/register/${e.id}">Register now</a><a class="btn o" href="#/find">Get my QR</a>`;
  } else {
    badge = '<span class="pill er">Registration closed</span>';
    action = `<a class="btn o" href="#/find">Already registered? Get my QR</a>`;
  }
  return `<article class="ev">${media}<div class="evb">
    <div class="evh"><div class="evd"><span>${d.toLocaleDateString('en-IN', { month: 'short' })}</span><b>${d.getDate()}</b></div>
      <div><h3>${esc(e.title)}</h3><div class="mu sm">${d.toLocaleDateString('en-IN', { weekday: 'long' })} · ${fmtT(e.start)}${e.end ? ' – ' + fmtT(e.end) : ''}</div>
      <div class="mu sm">${esc(e.venue)}</div></div></div>
    <div class="row" style="gap:6px">${isToday ? '<span class="pill today">Today</span>' : ''}${badge}</div>
    ${e.description ? `<p class="desc">${multiline(e.description)}</p>` : ''}
    ${action ? `<div class="act">${action}</div>` : ''}</div></article>`;
}

async function home() {
  const ok = guard(); loading();
  const { site, events } = await api('public/home'); if (!ok()) return;
  const hasReg = events.some((e) => e.kind === 'registration');
  $('#app').innerHTML = `
  <div class="hero">${TEMPLE('temple')}<img class="logo" src="${LOGO}" alt=""><div class="in">
   <div class="kick">${esc(site.venueName)}</div><h1>Tri-Dashabdi Mahotsav</h1>
   <p class="mu">Celebrating 30 years of Isanpur Mandir · 1997 – 2027</p>
   <p class="addr">${PIN}<span>${esc(site.address)}</span></p>
   <div class="row" style="margin-top:18px"><button class="btn gold" id="toEvents">View events</button>${site.mapUrl ? `<a class="btn o" href="${esc(site.mapUrl)}" target="_blank" rel="noopener">Get directions</a>` : ''}</div></div></div>
  <div class="sec-h" id="events"><div class="orn"><span>✦ ✦ ✦</span></div><h2>Mahotsav Events</h2><p class="mu">Some events need registration and a QR entry pass; others are open for all.</p></div>
  ${events.length ? `<div class="evgrid">${events.map(eventCard).join('')}</div>` : '<div class="card" style="text-align:center"><p class="mu">Event details will be announced soon.</p></div>'}
  ${hasReg ? `<div class="sec-h"><h2>How registration works</h2></div><div class="grid3">
   <div class="card step"><div class="n">1</div><h3>Register</h3><p class="mu sm">Choose the event and fill in your name, gender, date of birth, mobile and area.</p></div>
   <div class="card step"><div class="n">2</div><h3>Save your QR pass</h3><p class="mu sm">Download or share the pass. Lost it? Fetch it again anytime with your mobile number.</p></div>
   <div class="card step"><div class="n">3</div><h3>Check in at the gate</h3><p class="mu sm">Volunteers scan your QR and your arrival is recorded with the time.</p></div></div>` : ''}
  <div class="sec-h"><h2>Venue</h2></div>
  <div class="card venue"><div class="vgrid"><div class="vtx">
    <div class="vk">${PIN} Mahotsav venue</div><h2>${esc(site.venueName)}</h2><p>${esc(site.address)}</p>
    <div class="row">${site.mapUrl ? `<a class="btn" href="${esc(site.mapUrl)}" target="_blank" rel="noopener">Open in Google Maps</a>` : ''}<button class="btn o" id="copyAddr">Copy address</button></div></div>
    <div class="mapw"><iframe src="${mapEmbed(site)}" title="Map of ${esc(site.venueName)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>${site.mapPin ? `<span class="mpin">${PIN}</span>` : ''}</div></div></div>`;
  $('#toEvents').onclick = () => $('#events').scrollIntoView({ behavior: 'smooth' });
  $('#copyAddr').onclick = async () => { try { await navigator.clipboard.writeText(`${site.venueName}, ${site.address}`); toast('Address copied'); } catch { toast(site.address); } };
}

/* ============ PUBLIC: REGISTER ============ */
async function register(preId) {
  const ok = guard(); loading();
  const { sessions: os } = await api('public/sessions'); if (!ok()) return;
  if (!os.length) { $('#app').innerHTML = `<div class="narrow"><div class="card">${banner('Registration closed', 'No event is accepting registrations right now.')}<a class="btn o" href="#/find">Fetch my existing QR</a></div></div>`; return; }
  $('#app').innerHTML = `<div class="narrow"><div class="card">${banner('Registration', 'Fill in your details to receive your QR entry pass')}
  <form id="f" novalidate>
   <div class="${os.length === 1 ? 'hide' : ''}"><label>Event</label><select name="sessionId">${os.map((s) => `<option value="${s.id}" ${String(s.id) === String(preId) ? 'selected' : ''}>${esc(s.title)} — ${fmtD(s.date)}</option>`).join('')}</select></div>
   ${os.length === 1 ? `<div class="sess" style="margin-top:0"><b>${esc(os[0].title)}</b><div class="mu sm">${sessLine(os[0])} · ${esc(os[0].venue)}</div></div>` : ''}
   <label>Mobile number *</label><input name="mobile" type="tel" inputmode="numeric" maxlength="10" placeholder="10-digit mobile" autocomplete="tel-national">
   <div class="err" id="e-mobile"></div><div id="dupe"></div>
   <label>Full name *</label><input name="name" autocomplete="name" maxlength="100"><div class="err" id="e-name"></div>
   <label>Gender *</label><div class="seg">${GENDERS.map((g) => `<label><input type="radio" name="gender" value="${g}"><span>${g}</span></label>`).join('')}</div><div class="err" id="e-gender"></div>
   <div class="grid2"><div><label>Date of birth *</label><input type="date" name="dob" min="1900-01-01" max="${todayStr()}"><div class="err" id="e-dob"></div></div>
   <div><label>Email</label><input type="email" name="email" autocomplete="email" maxlength="120"><div class="err" id="e-email"></div></div></div>
   <label>Area *</label><select name="area"><option value="">Select area</option>${AREAS.map((a) => `<option>${a}</option>`).join('')}</select><div class="err" id="e-area"></div>
   <div id="otherW" class="hide"><label>Enter your area *</label><input name="areaOther" maxlength="60"><div class="err" id="e-areaOther"></div></div>
   <div class="err" id="e-form"></div>
   <button class="btn w" style="margin-top:18px" id="sb">Register & get QR</button>
  </form></div></div>`;
  const f = $('#f');
  f.area.onchange = () => $('#otherW').classList.toggle('hide', f.area.value !== 'Other');
  let lastChecked = '';
  const chk = async () => {
    const key = f.mobile.value + '|' + f.sessionId.value;
    if (!MOBILE.test(f.mobile.value) || key === lastChecked) return; lastChecked = key;
    try {
      const { registrations } = await api('public/lookup', { query: { mobile: f.mobile.value } });
      const r = registrations.find((x) => String(x.sessionId) === f.sessionId.value);
      if (lastChecked !== key) return;
      $('#dupe').innerHTML = r ? `<div class="res wa" style="text-align:left;padding:12px"><b style="font-size:17px">Already registered for this event</b><span class="sm">This mobile is registered as ${esc(r.name)}. <a href="#/pass/${r.id}">View QR pass →</a></span></div>` : '';
    } catch { /* non-blocking */ }
  };
  f.mobile.oninput = () => { f.mobile.value = f.mobile.value.replace(/\D/g, '').slice(0, 10); if (f.mobile.value.length === 10) chk(); else { $('#dupe').innerHTML = ''; lastChecked = ''; } };
  f.sessionId.onchange = () => { lastChecked = ''; chk(); };
  f.onsubmit = async (e) => {
    e.preventDefault(); document.querySelectorAll('.err').forEach((x) => (x.textContent = ''));
    const v = Object.fromEntries(new FormData(f)); Object.keys(v).forEach((k) => (v[k] = v[k].trim()));
    let valid = true; const E = (k, m) => { $('#e-' + k).textContent = m; valid = false; };
    if (!MOBILE.test(v.mobile)) E('mobile', 'Enter a valid 10-digit mobile number');
    if (v.name.length < 2) E('name', 'Enter your name');
    if (!v.dob) E('dob', 'Select date of birth'); else if (v.dob > todayStr()) E('dob', 'Date of birth cannot be in the future');
    if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) E('email', 'Enter a valid email');
    if (!GENDERS.includes(v.gender)) E('gender', 'Select Yuvak or Yuvati');
    if (!v.area) E('area', 'Select your area'); if (v.area === 'Other' && !v.areaOther) E('areaOther', 'Enter your area');
    if (!valid) return;
    busy($('#sb'), true, 'Registering…');
    try {
      const r = await api('public/register', { method: 'POST', body: v });
      toast(r.existing ? 'Already registered — showing your QR pass' : 'Registration successful');
      location.hash = '#/pass/' + r.id;
    } catch (err) { $('#e-form').textContent = err.message; busy($('#sb'), false); }
  };
}

/* ============ PUBLIC: FIND BY MOBILE ============ */
function find() {
  $('#app').innerHTML = `<div class="narrow"><div class="card">${banner('Get my QR pass', 'Enter the mobile number you registered with')}
  <form id="f"><label>Mobile number</label><input name="m" type="tel" inputmode="numeric" maxlength="10" placeholder="10-digit mobile"><button class="btn w" style="margin-top:14px" id="sb">Find my registration</button></form><div id="out"></div></div></div>`;
  const f = $('#f'); f.m.oninput = () => (f.m.value = f.m.value.replace(/\D/g, '').slice(0, 10));
  f.onsubmit = async (e) => {
    e.preventDefault(); const m = f.m.value;
    if (!MOBILE.test(m)) { $('#out').innerHTML = '<p class="err">Enter a valid 10-digit mobile number</p>'; return; }
    busy($('#sb'), true, 'Searching…');
    try {
      const { registrations: rs } = await api('public/lookup', { query: { mobile: m } });
      if (!rs.length) { $('#out').innerHTML = `<div class="res er"><b>Not found</b>No registration for this mobile. <a href="#/register">Register now</a></div>`; return; }
      if (rs.length === 1) { location.hash = '#/pass/' + rs[0].id; return; }
      $('#out').innerHTML = '<h3 style="margin-top:18px">Your registrations</h3>' + rs.map((r) => `<a class="sess" style="display:block;text-decoration:none" href="#/pass/${r.id}"><b>${esc(r.session.title)}</b> ${r.checkedInAt ? '<span class="pill ok">Checked in</span>' : ''}<div class="mu sm">${esc(r.name)} · ${sessLine(r.session)}</div></a>`).join('');
    } catch (err) { $('#out').innerHTML = `<p class="err">${esc(err.message)}</p>`; }
    finally { busy($('#sb'), false); }
  };
}

/* ============ PUBLIC: QR PASS ============ */
async function pass(id) {
  const ok = guard(); loading();
  let r;
  try { r = (await api('public/pass', { query: { id } })).registration; }
  catch (e) { if (!ok()) return; $('#app').innerHTML = `<div class="narrow"><div class="card">${banner('Pass not found', esc(e.message))}<a class="btn" href="#/find">Search by mobile</a></div></div>`; return; }
  if (!ok()) return;
  const s = r.session;
  $('#app').innerHTML = `<div class="pass"><div class="ph">${TEMPLE()}<div class="tx"><div class="k">TRI-DASHABDI MAHOTSAV</div><div class="t">${esc(s.title)}</div></div><img src="${LOGO}" alt=""></div>
   <div class="pb"><div class="qrw"><canvas id="qr"></canvas></div><div class="nm">${esc(r.name)}</div><span class="tag">${r.id}</span>
   <div style="margin-top:8px">${r.checkedInAt ? `<span class="pill ok">Checked in · ${fmtDT(r.checkedInAt)}</span>` : '<span class="pill wa">Not checked in yet</span>'}</div>
   <dl><dt>Date</dt><dd>${fmtD(s.date)}</dd><dt>Time</dt><dd>${fmtT(s.start)}${s.end ? ' – ' + fmtT(s.end) : ''}</dd><dt>Venue</dt><dd>${esc(s.venue)}</dd><dt>Mobile</dt><dd>${r.mobile}</dd><dt>Gender</dt><dd>${esc(r.gender || '—')}</dd><dt>Area</dt><dd>${esc(areaOf(r))}</dd></dl>
   ${s.notes ? `<p class="mu sm" style="text-align:left">${esc(s.notes)}</p>` : ''}
   <div class="row" style="margin-top:16px;justify-content:center"><button class="btn" id="dl">Download</button><button class="btn o" id="sh">Share</button></div>
   <p class="mu sm" style="margin-top:14px">Lost this page? Fetch it anytime from <a href="#/find">My QR</a> with your mobile number.</p></div></div>`;
  drawQR($('#qr'), qrText(r), 480);
  const fname = `pass-${r.mobile}-${r.id}.png`;
  $('#dl').onclick = () => { const a = document.createElement('a'); a.href = passImage(r).toDataURL('image/png'); a.download = fname; a.click(); };
  $('#sh').onclick = () => {
    const link = location.origin + '/#/pass/' + r.id;
    const text = `My entry pass for ${s.title} — ${APP_NAME}\n${sessLine(s)}\n${s.venue}\nPass ID: ${r.id}`;
    passImage(r).toBlob(async (b) => {
      const file = new File([b], fname, { type: 'image/png' });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Entry pass', text }); return; }
        if (navigator.share) { await navigator.share({ title: 'Entry pass', text, url: link }); return; }
      } catch (e) { if (e.name === 'AbortError') return; }
      window.open('https://wa.me/?text=' + encodeURIComponent(text + '\n' + link), '_blank', 'noopener');
    });
  };
}

/* ============ STAFF: LOGIN ============ */
function login() {
  if (me()) { location.hash = me().role === 'admin' ? '#/admin' : '#/scan'; return; }
  $('#app').innerHTML = `<div class="narrow"><div class="card">${banner('Staff login', 'For gate scanners and administrators', 'Sevak Portal')}
   <form id="f"><label>Username</label><input name="u" autocomplete="username" autocapitalize="none"><label>Password</label><input name="p" type="password" autocomplete="current-password">
   <div class="err" id="e"></div><button class="btn w" style="margin-top:14px" id="sb">Login</button></form></div></div>`;
  $('#f').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#e').textContent = '';
    busy($('#sb'), true, 'Signing in…');
    try {
      const { token, user } = await api('auth/login', { method: 'POST', body: { username: f.u.value, password: f.p.value } });
      setAuth(token, user);
      const nx = new URLSearchParams(location.hash.split('?')[1] || '').get('next');
      location.hash = nx && !nx.startsWith('#/login') ? nx : (user.role === 'admin' ? '#/admin' : '#/scan');
    } catch (err) { $('#e').textContent = err.message; busy($('#sb'), false); }
  };
}
function logout() { if (auth.token) api('auth/logout', { method: 'POST' }).catch(() => { }); setAuth(null, null); location.hash = '#/login'; }

/* ============ STAFF: SCANNER ============ */
async function scan() {
  const ok = guard(); loading();
  const u = me();
  const { sessions: list } = await api('scan/sessions'); if (!ok()) return;
  if (!list.length) { $('#app').innerHTML = `<div class="narrow"><div class="card">${banner('Gate scanner', 'No events with registration yet')}<p>Ask an admin to create an event with registration.</p></div></div>`; return; }
  const today = todayStr();
  list.sort((a, b) => (a.date === today ? -1 : 0) - (b.date === today ? -1 : 0));
  const pref = localStorage.getItem('sc_scan_sess');
  const def = list.find((s) => String(s.id) === pref) ? pref : String(list[0].id);
  $('#app').innerHTML = `<div class="narrow">
   <div class="card">${banner('Gate scanner', 'Signed in as ' + u.name, 'Gate check-in')}
    <label>Checking in for event</label><select id="ss">${list.map((s) => `<option value="${s.id}" ${String(s.id) === def ? 'selected' : ''}>${esc(s.title)} — ${fmtD(s.date)}</option>`).join('')}</select>
    <div class="kpis" style="margin:14px 0 0;grid-template-columns:repeat(3,1fr)"><div class="kpi"><span>Checked in</span><b id="k1">–</b></div><div class="kpi"><span>Registered</span><b id="k2">–</b></div><div class="kpi"><span>My scans</span><b id="k3">–</b></div></div></div>
   <div class="card"><div id="reader"></div>
    <div class="row" style="margin-top:12px;justify-content:center"><button class="btn" id="cam">Start camera</button><label class="btn g" style="margin:0">Scan from image<input type="file" accept="image/*" id="img" hidden></label></div>
    <div id="res"></div></div>
   <div class="card"><h3>Manual check-in</h3><p class="mu sm">If the QR won't scan, search by mobile number, pass ID or name.</p>
    <form id="mf" class="row"><input name="q" placeholder="Mobile, pass ID or name" style="flex:1"><button class="btn o" id="msb">Search</button></form><div id="mres"></div></div>
   <div class="card"><h3>My recent scans</h3><div id="recent"><p class="mu sm">Loading…</p></div></div></div>`;
  const ss = $('#ss');
  ss.onchange = () => { localStorage.setItem('sc_scan_sess', ss.value); stats(); };
  async function stats() {
    try {
      const st = await api('scan/stats', { query: { sessionId: ss.value } }); if (!ok()) return;
      $('#k1').textContent = st.checkedIn; $('#k2').textContent = st.registered; $('#k3').textContent = st.myScans;
      $('#recent').innerHTML = st.recent.length ? '<div class="tw"><table><tr><th>Time</th><th>Name</th><th>Result</th></tr>' + st.recent.map((x) => `<tr><td class="sm">${fmtDT(x.at)}</td><td>${esc(x.name)}</td><td>${resPill(x.result)}</td></tr>`).join('') + '</table></div>' : '<p class="mu sm">No scans yet.</p>';
    } catch { /* keep last values */ }
  }
  stats(); timers.push(setInterval(stats, 20000));

  let lastCode = '', lastAt = 0, inFlight = false, popupOpen = false;
  async function submit(code, method) {
    if (inFlight || popupOpen) return; inFlight = true;
    pauseCam();
    $('#res').innerHTML = '<div class="res"><b>Checking…</b></div>';
    let out;
    try {
      out = await api('scan/checkin', { method: 'POST', body: { code, sessionId: Number(ss.value), method } });
      if (!ok()) return;
      $('#res').innerHTML = showRes(out);
      stats();
    } catch (e) {
      out = { result: 'error', message: e.message };
      $('#res').innerHTML = `<div class="res er"><b>Could not check in</b><span class="sm">${esc(e.message)}</span></div>`;
    } finally { inFlight = false; }
    const good = out.result === 'success';
    beep(good);
    if (navigator.vibrate) try { navigator.vibrate(good ? 150 : [90, 70, 90, 70, 90]); } catch { }
    showPopup(out);
  }
  const onCode = (code) => { if (popupOpen || (code === lastCode && Date.now() - lastAt < 4000)) return; lastCode = code; lastAt = Date.now(); submit(code, 'qr'); };

  function pauseCam() { if (scanner) try { scanner.pause(true); } catch { } }
  async function startCam() {
    unlockAudio();
    busy($('#cam'), true, 'Starting…');
    try {
      await loadScript(SCANNER_LIB);
      scanner = new Html5Qrcode('reader');
      await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 230, height: 230 } }, onCode);
      busy($('#cam'), false); $('#cam').textContent = 'Stop camera';
    } catch (e) {
      scanner = null; busy($('#cam'), false);
      $('#res').innerHTML = `<div class="res er"><b>Camera unavailable</b><span class="sm">${esc(e.message || e)}. Allow camera permission, or use “Scan from image” / manual check-in.</span></div>`;
    }
  }
  async function newScan() {
    closePopup(); lastCode = '';
    if (scanner) { try { scanner.resume(); } catch { await stopCam(); await startCam(); } }
    else await startCam();
    $('#reader').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  async function closeScan() { closePopup(); await stopCam(); $('#cam').textContent = 'Start camera'; }
  function closePopup() { popupOpen = false; $('#pop')?.remove(); document.removeEventListener('keydown', popKeys); }
  function popKeys(e) { if (e.key === 'Enter') { e.preventDefault(); newScan(); } else if (e.key === 'Escape') closeScan(); }
  function showPopup(out) {
    closePopup(); popupOpen = true; window._popCleanup = closePopup;
    const el = document.createElement('div'); el.id = 'pop'; el.className = 'modal'; el.innerHTML = popupHtml(out);
    document.body.appendChild(el);
    $('#pclose').onclick = closeScan; $('#pnew').onclick = newScan;
    document.addEventListener('keydown', popKeys);
    $('#pnew').focus();
  }

  $('#cam').onclick = async () => {
    if (scanner) { await stopCam(); $('#cam').textContent = 'Start camera'; return; }
    await startCam();
  };
  $('#img').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return; unlockAudio(); await stopCam(); $('#cam').textContent = 'Start camera';
    try { await loadScript(SCANNER_LIB); const h = new Html5Qrcode('reader'); const t = await h.scanFile(file, false); h.clear(); lastCode = ''; onCode(t); }
    catch { showPopup({ result: 'error', title: 'No QR found', message: 'Could not read a QR code from that image.' }); beep(false); }
    e.target.value = '';
  };
  $('#mf').onsubmit = async (e) => {
    e.preventDefault(); const qv = e.target.q.value.trim(); if (qv.length < 2) return;
    busy($('#msb'), true, '…');
    try {
      const { results: rs } = await api('scan/search', { query: { sessionId: ss.value, q: qv } });
      $('#mres').innerHTML = rs.length ? rs.map((r) => `<div class="sess row" style="justify-content:space-between"><div><b>${esc(r.name)}</b><div class="mu sm">${r.mobile} · ${esc(r.gender || '')} · ${esc(areaOf(r))} · Age ${age(r.dob)}</div></div>${r.checkedInAt ? `<span class="pill ok">In · ${fmtDT(r.checkedInAt)}</span>` : `<button class="btn sm" data-r="${r.id}">Check in</button>`}</div>`).join('') : '<p class="err">No registration found for this event.</p>';
      $('#mres').querySelectorAll('[data-r]').forEach((b) => (b.onclick = async () => { unlockAudio(); $('#mres').innerHTML = ''; e.target.reset(); await submit(b.dataset.r, 'manual'); }));
    } catch (err) { $('#mres').innerHTML = `<p class="err">${esc(err.message)}</p>`; }
    finally { busy($('#msb'), false); }
  };
}
/* Scan result popup + sound */
function popupHtml({ result, registration: r, title, message }) {
  const kind = { success: 'ok', duplicate: 'wa' }[result] || 'er';
  const icon = { ok: '✓', wa: '!', er: '✕' }[kind];
  const heading = title || { success: 'Checked in', duplicate: 'Already checked in', wrong_session: 'Different event', invalid: 'Invalid QR' }[result] || 'Could not check in';
  let body = '';
  if (r) {
    const rows = [['Mobile', r.mobile], ['Gender', r.gender || '—'], ['Area', areaOf(r)], ['Age', age(r.dob)]];
    if (result === 'success') rows.push(['Time', fmtDT(r.checkedInAt)]);
    if (result === 'duplicate') rows.push(['Checked in', fmtDT(r.checkedInAt)], ['By', r.checkedBy || '—']);
    if (result === 'wrong_session') rows.push(['Registered for', `${r.sessionTitle} (${fmtD(r.sessionDate)})`]);
    body = `<div class="pn">${esc(r.name)}</div><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  } else {
    body = `<p class="pm">${esc(message || (result === 'invalid' ? 'This code is not a registration pass for this event.' : 'Please try again.'))}</p>`;
  }
  const hint = { duplicate: 'Do not allow a second entry with this pass.', wrong_session: 'This pass is for another event.' }[result];
  return `<div class="card popc ${kind}" role="alertdialog" aria-live="assertive" aria-label="${esc(heading)}">
    <div class="ic">${icon}</div><h2>${esc(heading)}</h2>${body}${hint ? `<p class="ph2">${hint}</p>` : ''}
    <div class="pb2"><button class="btn g" id="pclose">Close</button><button class="btn" id="pnew">New scan</button></div></div>`;
}
let actx;
function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch { } }
function beep(good) {
  try {
    unlockAudio(); if (!actx) return;
    const tones = good ? [[660, 0, 0.12], [990, 0.13, 0.18]] : [[260, 0, 0.18], [260, 0.25, 0.18], [260, 0.5, 0.18]];
    tones.forEach(([f, t, d]) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = good ? 'sine' : 'square'; o.frequency.value = f; g.gain.value = good ? 0.25 : 0.12; o.connect(g); g.connect(actx.destination); const st = actx.currentTime + t; o.start(st); o.stop(st + d); });
  } catch { }
}
function resPill(r) { return { success: '<span class="pill ok">Checked in</span>', duplicate: '<span class="pill wa">Already in</span>', wrong_session: '<span class="pill er">Other event</span>', invalid: '<span class="pill er">Invalid</span>' }[r] || esc(r); }
function showRes({ result, registration: r }) {
  if (result === 'success') return `<div class="res ok"><b>✓ Checked in</b>${esc(r.name)} · ${r.mobile}<br><span class="sm">${esc(r.gender || '')} · ${esc(areaOf(r))} · Age ${age(r.dob)} · ${fmtDT(r.checkedInAt)}</span></div>`;
  if (result === 'duplicate') return `<div class="res wa"><b>Already checked in</b>${esc(r.name)} · ${r.mobile}<br><span class="sm">at ${fmtDT(r.checkedInAt)} by ${esc(r.checkedBy || '-')}</span></div>`;
  if (result === 'wrong_session') return `<div class="res er"><b>Different event</b>${esc(r.name)} is registered for “${esc(r.sessionTitle)}” (${fmtD(r.sessionDate)})</div>`;
  return '<div class="res er"><b>✕ Invalid QR</b><span class="sm">This code is not a registration pass.</span></div>';
}

/* ============ ADMIN SHELL ============ */
function shell(active, html) {
  const L = (h, t) => `<a href="${h}" class="${active === h ? 'on' : ''}">${t}</a>`;
  $('#app').innerHTML = `<div class="admin"><nav class="side">${L('#/admin', 'Dashboard')}${L('#/admin/registrations', 'Registrations')}${L('#/admin/sessions', 'Events')}${L('#/admin/scanners', 'Scanner activity')}${L('#/admin/users', 'Users')}${L('#/admin/logs', 'Time log')}${L('#/admin/settings', 'Settings')}</nav><div id="pane">${html}</div></div>`;
}
let sessionsCache = null;
async function sessionList(force) { if (!sessionsCache || force) sessionsCache = (await api('scan/sessions')).sessions; return sessionsCache; }
const sessFilter = (id, val, list) => `<select id="${id}" style="width:auto;min-width:220px"><option value="">All events</option>${list.map((s) => `<option value="${s.id}" ${String(s.id) === String(val) ? 'selected' : ''}>${esc(s.title)} — ${fmtD(s.date)}</option>`).join('')}</select>`;
const pref = (k, v) => v === undefined ? (localStorage.getItem('sc_' + k) || '') : localStorage.setItem('sc_' + k, v);

/* ============ ADMIN: DASHBOARD ============ */
async function adminDash() {
  const ok = guard();
  if (!$('#pane')) { shell('#/admin', ''); }
  if (!$('#dashBody')) $('#pane').innerHTML = '<div class="loading"><i></i><div>Loading dashboard…</div></div>';
  let sid = pref('dash_sess');
  const [list, d] = await Promise.all([sessionList(), api('admin/dashboard', { query: { sessionId: sid } })]);
  if (!ok()) return;
  if (sid && !list.some((s) => String(s.id) === sid)) { pref('dash_sess', ''); sid = ''; }
  const k = d.kpis, pct = k.registered ? Math.round(k.checkedIn / k.registered * 100) : 0;
  const areaMap = toMap(d.areas), ageMap = toMap(d.ages);
  const hc = Array(24).fill(0); d.hours.forEach((x) => (hc[x.h] = x.n));
  const first = hc.findIndex((v) => v), last = 23 - [...hc].reverse().findIndex((v) => v);
  const hr = first < 0 ? [] : [...Array(24).keys()].slice(Math.max(0, first - 1), Math.min(24, last + 2));
  const days = [...Array(14)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - 13 + i); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; });
  const dm = Object.fromEntries(d.days.map((x) => [x.d, x.n]));
  const y = window.scrollY;
  shell('#/admin', `
   <div class="row" style="justify-content:space-between;margin-bottom:14px"><div><h1 style="margin:0">Dashboard</h1><span class="mu sm">Updated ${new Date(d.generatedAt).toLocaleTimeString('en-IN')} · auto-refreshes every 30s</span></div><div class="row">${sessFilter('df', sid, list)}<button class="btn g" id="rf">Refresh</button></div></div>
   <div id="dashBody">
   <div class="kpis">
    <div class="kpi"><span>Registered</span><b>${k.registered}</b></div>
    <div class="kpi"><span>Checked in</span><b style="color:var(--ok)">${k.checkedIn}</b><span>${pct}% of registered</span></div>
    <div class="kpi"><span>Yet to arrive</span><b style="color:var(--wa)">${k.registered - k.checkedIn}</b></div>
    <div class="kpi"><span>Scanner users</span><b>${k.scanners}</b><span>${k.activeScanners} active</span></div>
    <div class="kpi"><span>Total scans</span><b>${k.scans}</b><span>${k.duplicates} duplicate · ${k.rejected} rejected</span></div>
   </div>
   <div class="grid2">
    <div class="card"><h3>Check-in progress</h3><div class="prog"><i style="width:${pct}%"></i></div><p class="mu sm">${k.checkedIn} of ${k.registered} arrived</p>
      <h3 style="margin-top:18px">Registrations by area</h3>${bars(areaMap, [...AREAS, ...Object.keys(areaMap).filter((a) => !AREAS.includes(a))].filter((a) => areaMap[a]))}</div>
    <div class="card"><h3>Check-ins by hour</h3>${hr.length ? cols(hr.map((h) => (h % 12 || 12) + (h < 12 ? 'a' : 'p')), hr.map((h) => hc[h])) : '<p class="mu sm">No check-ins yet</p>'}
      <h3 style="margin-top:18px">Age groups</h3>${bars(ageMap, ['Under 13', '13–17', '18–25', '26–40', '41–60', '60+'].filter((a) => ageMap[a]))}</div>
   </div>
   <div class="card"><h3>Yuvak / Yuvati</h3><div class="tw"><table><tr><th>Gender</th><th>Registered</th><th>Checked in</th><th>Yet to arrive</th><th style="width:40%">Arrived</th></tr>${d.genders.sort((a, b) => GENDERS.indexOf(a.k) - GENDERS.indexOf(b.k) || 0).map((g) => `<tr><td><b>${esc(g.k)}</b></td><td>${g.n}</td><td>${g.in}</td><td>${g.n - g.in}</td><td><div class="prog"><i style="width:${g.n ? Math.round(g.in / g.n * 100) : 0}%"></i></div></td></tr>`).join('') || '<tr><td colspan=5 class="mu">No registrations yet</td></tr>'}</table></div></div>
   <div class="card"><h3>Registrations — last 14 days</h3>${cols(days.map((x) => x.slice(8)), days.map((x) => dm[x] || 0))}</div>
   <div class="grid2">
    <div class="card"><h3>Scans per scanner</h3><div class="tw"><table><tr><th>User</th><th>Scans</th><th>Check-ins</th><th>Last scan</th></tr>${d.scanners.map((p) => `<tr><td>${esc(p.name)}<div class="mu sm">${esc(p.username)}</div></td><td>${p.scans}</td><td>${p.ok}</td><td class="sm">${fmtDT(p.last)}</td></tr>`).join('') || '<tr><td colspan=4 class="mu">No scanners</td></tr>'}</table></div></div>
    <div class="card"><h3>Latest check-ins</h3><div class="tw"><table><tr><th>Time</th><th>Name</th><th>By</th></tr>${d.latest.map((c) => `<tr><td class="sm">${fmtDT(c.at)}</td><td>${esc(c.name)}</td><td class="sm">${esc(c.by)}</td></tr>`).join('') || '<tr><td colspan=3 class="mu">None yet</td></tr>'}</table></div></div>
   </div></div>`);
  window.scrollTo(0, y);
  $('#df').onchange = (e) => { pref('dash_sess', e.target.value); adminDash(); };
  $('#rf').onclick = () => adminDash();
  if (!timers.length) timers.push(setInterval(() => { if (!document.hidden) adminDash().catch(() => { }); }, 30000));
}

/* ============ ADMIN: REGISTRATIONS ============ */
const regF = { st: '', g: '', q: '' };
async function adminRegs() {
  const ok = guard(); shell('#/admin/registrations', '<div class="loading"><i></i><div>Loading registrations…</div></div>');
  const sid = pref('regs_sess');
  const [list, { registrations: all }] = await Promise.all([sessionList(), api('admin/registrations', { query: { sessionId: sid } })]);
  if (!ok()) return;
  $('#pane').innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:14px"><h1 style="margin:0">Registrations</h1><button class="btn o" id="exp">Export CSV</button></div>
   <div class="card"><div class="row">${sessFilter('fs', sid, list)}<select id="fst" style="width:auto"><option value="">All status</option><option value="in" ${regF.st === 'in' ? 'selected' : ''}>Checked in</option><option value="out" ${regF.st === 'out' ? 'selected' : ''}>Not checked in</option></select><select id="fg" style="width:auto"><option value="">Yuvak & Yuvati</option>${GENDERS.map((g) => `<option ${regF.g === g ? 'selected' : ''}>${g}</option>`).join('')}</select><input id="fq" placeholder="Search name, mobile, email, pass ID, area" value="${esc(regF.q)}" style="flex:1;min-width:200px"></div>
   <div id="tb" style="margin-top:12px"></div></div>`;
  const rows = () => all.filter((r) => (!regF.st || (regF.st === 'in') === !!r.checkedInAt) && (!regF.g || r.gender === regF.g) && (!regF.q || [r.name, r.mobile, r.email, r.id, areaOf(r)].join(' ').toLowerCase().includes(regF.q.toLowerCase())));
  const draw = () => {
    const rs = rows();
    $('#tb').innerHTML = `<p class="mu sm">${rs.length} of ${all.length} records</p><div class="tw"><table><tr><th>Name</th><th>Mobile / Email</th><th>Gender</th><th>Age</th><th>Area</th><th>Event</th><th>Registered</th><th>Check-in</th><th></th></tr>${rs.slice(0, 300).map((r) => `<tr><td><b>${esc(r.name)}</b><div class="tag">${r.id}</div></td><td>${r.mobile}<div class="mu sm">${esc(r.email)}</div></td><td>${esc(r.gender || '—')}</td><td>${age(r.dob)}</td><td>${esc(areaOf(r))}</td><td class="sm">${esc(r.sessionTitle)}</td><td class="sm">${fmtDT(r.createdAt)}</td><td>${r.checkedInAt ? `<span class="pill ok">In</span><div class="mu sm">${fmtDT(r.checkedInAt)}<br>by ${esc(r.checkedBy || '-')}</div>` : '<span class="pill wa">Pending</span>'}</td><td><div class="row"><a class="btn g sm" href="#/pass/${r.id}">QR</a>${r.checkedInAt ? `<button class="btn g sm" data-u="${r.id}">Undo</button>` : ''}<button class="btn d sm" data-d="${r.id}">Delete</button></div></td></tr>`).join('')}</table></div>${rs.length > 300 ? '<p class="mu sm">Showing first 300 — refine the search or export CSV for all.</p>' : ''}`;
    $('#tb').querySelectorAll('[data-d]').forEach((b) => (b.onclick = async () => {
      const r = all.find((x) => x.id === b.dataset.d); if (!confirm(`Delete registration of ${r.name} (${r.mobile})? This cannot be undone.`)) return;
      try { await api('admin/registrations', { method: 'DELETE', query: { id: r.id } }); all.splice(all.indexOf(r), 1); toast('Registration deleted'); draw(); } catch (e) { alert(e.message); }
    }));
    $('#tb').querySelectorAll('[data-u]').forEach((b) => (b.onclick = async () => {
      const r = all.find((x) => x.id === b.dataset.u); if (!confirm(`Undo check-in of ${r.name}?`)) return;
      try { await api('admin/undo-checkin', { method: 'POST', body: { id: r.id } }); r.checkedInAt = null; r.checkedBy = null; toast('Check-in undone'); draw(); } catch (e) { alert(e.message); }
    }));
  };
  draw();
  $('#fs').onchange = (e) => { pref('regs_sess', e.target.value); adminRegs(); };
  $('#fst').onchange = (e) => { regF.st = e.target.value; draw(); };
  $('#fg').onchange = (e) => { regF.g = e.target.value; draw(); };
  $('#fq').oninput = (e) => { regF.q = e.target.value; draw(); };
  $('#exp').onclick = () => csv('registrations.csv', [['Pass ID', 'Name', 'Gender', 'DOB', 'Age', 'Mobile', 'Email', 'Area', 'Event', 'Event date', 'Registered at', 'Checked in', 'Check-in time', 'Scanned by'],
    ...rows().map((r) => [r.id, r.name, r.gender || '', r.dob, age(r.dob), r.mobile, r.email, areaOf(r), r.sessionTitle, r.sessionDate, new Date(r.createdAt).toLocaleString('en-IN'), r.checkedInAt ? 'Yes' : 'No', r.checkedInAt ? new Date(r.checkedInAt).toLocaleString('en-IN') : '', r.checkedBy || ''])]);
}

/* ============ ADMIN: EVENTS ============ */
const kindPill = (s) => s.kind === 'open' ? '<span class="pill n">Open for all</span>' : '<span class="pill wa">Registration & QR</span>';
async function adminSessions() {
  const ok = guard(); shell('#/admin/sessions', '<div class="loading"><i></i></div>');
  const [{ sessions: list }, { site }] = await Promise.all([api('admin/sessions'), api('admin/settings')]); if (!ok()) return;
  sessionsCache = null;
  $('#pane').innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:14px"><h1 style="margin:0">Events</h1><button class="btn" id="add">+ New event</button></div>
   <div class="card"><p class="mu sm"><b>Registration & QR</b> events have a registration form, QR pass and gate check-in. <b>Open for all</b> events are only shown on the home page. Past events are hidden from the home page automatically.</p><div class="tw"><table><tr><th>Event</th><th>Date & time</th><th>Venue</th><th>Registered</th><th>Checked in</th><th>Registration</th><th>Home page</th><th></th></tr>
   ${list.map((s) => `<tr><td>${s.hasBanner ? `<img class="thumb" src="${bannerUrl(s)}" alt="">` : ''}<b>${esc(s.title)}</b><div>${kindPill(s)}</div></td><td class="sm">${sessLine(s)}</td><td class="sm">${esc(s.venue)}</td>
     <td>${s.kind === 'open' ? '—' : s.registered}</td><td>${s.kind === 'open' ? '—' : s.checkedIn}</td>
     <td>${s.kind === 'open' ? '<span class="mu sm">Not needed</span>' : `<button class="btn sm ${s.open ? '' : 'g'}" data-t="${s.id}">${s.open ? 'Open' : 'Closed'}</button>`}</td>
     <td><button class="btn sm ${s.showOnHome ? 'o' : 'g'}" data-h="${s.id}">${s.showOnHome ? 'Shown' : 'Hidden'}</button></td>
     <td><div class="row"><button class="btn g sm" data-e="${s.id}">Edit</button><button class="btn d sm" data-d="${s.id}">Delete</button></div></td></tr>`).join('') || '<tr><td colspan=8 class="mu">No events yet</td></tr>'}</table></div></div><div id="mod"></div>`;
  const byId = (id) => list.find((s) => String(s.id) === id);
  $('#add').onclick = () => eventForm(null, site);
  document.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => eventForm(byId(b.dataset.e), site)));
  document.querySelectorAll('[data-t]').forEach((b) => (b.onclick = async () => { busy(b, true, '…'); try { const r = await api('admin/sessions/toggle', { method: 'POST', body: { id: Number(b.dataset.t) } }); toast(`Registration ${r.open ? 'opened' : 'closed'}`); adminSessions(); } catch (e) { alert(e.message); busy(b, false); } }));
  document.querySelectorAll('[data-h]').forEach((b) => (b.onclick = async () => { busy(b, true, '…'); try { const r = await api('admin/sessions/home', { method: 'POST', body: { id: Number(b.dataset.h) } }); toast(r.showOnHome ? 'Shown on home page' : 'Hidden from home page'); adminSessions(); } catch (e) { alert(e.message); busy(b, false); } }));
  document.querySelectorAll('[data-d]').forEach((b) => (b.onclick = async () => {
    const s = byId(b.dataset.d); if (!confirm(`Delete event "${s.title}"?`)) return;
    try { await api('admin/sessions', { method: 'DELETE', query: { id: s.id } }); toast('Event deleted'); adminSessions(); } catch (e) { alert(e.message); }
  }));
}

// Shrink a poster in the browser so it stays small in the database (~150 KB).
async function shrinkImage(file, maxW = 1200) {
  const url = URL.createObjectURL(file); const img = new Image();
  try { await new Promise((ok, fail) => { img.onload = ok; img.onerror = () => fail(new Error('Could not read that image')); img.src = url; }); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const sc = Math.min(1, maxW / img.naturalWidth), c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  let quality = 0.82, type = 'image/webp', out = c.toDataURL(type, quality);
  if (!out.startsWith('data:image/webp')) { type = 'image/jpeg'; out = c.toDataURL(type, quality); }
  while (out.length > 600000 && quality > 0.4) { quality -= 0.12; out = c.toDataURL(type, quality); }
  if (out.length > 850000) throw new Error('Image is still too large after shrinking — please use a smaller image');
  return out;
}

function eventForm(s, site) {
  const v = s || { title: '', kind: 'registration', date: todayStr(), start: '17:00', end: '20:00', venue: site.venueName, description: '', notes: 'Please carry this QR pass. Gates open 30 minutes early.', open: true, showOnHome: true };
  let newBanner = null, removeBanner = false;
  $('#mod').innerHTML = `<div class="modal"><div class="card"><h2>${s ? 'Edit' : 'New'} event</h2><form id="sf">
   <label>Title *</label><input name="title" value="${esc(v.title)}" required maxlength="120" placeholder="e.g. Study Circle, Mahapuja, Cultural Night">
   <label>Event type *</label><div class="seg">
     <label><input type="radio" name="kind" value="registration" ${v.kind !== 'open' ? 'checked' : ''}><span>Registration & QR check-in</span></label>
     <label><input type="radio" name="kind" value="open" ${v.kind === 'open' ? 'checked' : ''}><span>Open for all</span></label></div>
   <div class="grid3" style="gap:10px"><div><label>Date *</label><input type="date" name="date" value="${v.date}" required></div><div><label>Start *</label><input type="time" name="start" value="${v.start}" required></div><div><label>End</label><input type="time" name="end" value="${v.end || ''}"></div></div>
   <label>Venue / place *</label><input name="venue" value="${esc(v.venue)}" required maxlength="200">
   <label>Description (shown on home page)</label><textarea name="description" rows="3" maxlength="2000">${esc(v.description || '')}</textarea>
   <label>Banner / poster image</label><div id="bprev" class="bprev">${s?.hasBanner ? `<img src="${bannerUrl(s)}" alt="">` : '<span class="mu sm">No banner — a maroon card with the event name is shown instead.</span>'}</div>
   <div class="row" style="margin-top:8px"><label class="btn g sm" style="margin:0">Choose image<input type="file" accept="image/*" id="bfile" hidden></label><button type="button" class="btn d sm ${s?.hasBanner ? '' : 'hide'}" id="brm">Remove banner</button></div>
   <div id="regOnly">
     <label>Notes on QR pass</label><textarea name="notes" rows="2" maxlength="500">${esc(v.notes || '')}</textarea>
     <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="open" ${v.open ? 'checked' : ''} style="width:auto"> Registration open</label>
   </div>
   <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="showOnHome" ${v.showOnHome !== false ? 'checked' : ''} style="width:auto"> Show on home page</label>
   <div class="err" id="se"></div>
   <div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" class="btn g" id="cx">Cancel</button><button class="btn" id="ssb">Save</button></div></form></div></div>`;
  const f = $('#sf');
  const syncKind = () => $('#regOnly').classList.toggle('hide', f.kind.value === 'open');
  f.querySelectorAll('input[name="kind"]').forEach((r) => (r.onchange = syncKind)); syncKind();
  $('#cx').onclick = () => ($('#mod').innerHTML = '');
  $('#bfile').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return; $('#se').textContent = '';
    $('#bprev').innerHTML = '<span class="mu sm">Preparing image…</span>';
    try { newBanner = await shrinkImage(file); removeBanner = false; $('#bprev').innerHTML = `<img src="${newBanner}" alt=""><span class="mu sm">${Math.round(newBanner.length * 0.75 / 1024)} KB after resizing</span>`; $('#brm').classList.remove('hide'); }
    catch (err) { $('#bprev').innerHTML = ''; $('#se').textContent = err.message; }
    e.target.value = '';
  };
  $('#brm').onclick = () => { newBanner = null; removeBanner = true; $('#bprev').innerHTML = '<span class="mu sm">Banner will be removed when you save.</span>'; $('#brm').classList.add('hide'); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const d = { id: s?.id, title: f.title.value, kind: f.kind.value, date: f.date.value, start: f.start.value, end: f.end.value, venue: f.venue.value,
      description: f.description.value, notes: f.notes.value, open: f.open.checked, showOnHome: f.showOnHome.checked };
    if (newBanner) d.banner = newBanner; else if (removeBanner) d.removeBanner = true;
    busy($('#ssb'), true, 'Saving…');
    try { await api('admin/sessions', { method: s ? 'PUT' : 'POST', body: d }); toast('Event saved'); adminSessions(); }
    catch (err) { $('#se').textContent = err.message; busy($('#ssb'), false); }
  };
}

/* ============ ADMIN: SETTINGS ============ */
async function adminSettings() {
  const ok = guard(); shell('#/admin/settings', '<div class="loading"><i></i></div>');
  const { site } = await api('admin/settings'); if (!ok()) return;
  $('#pane').innerHTML = `<h1>Settings</h1><div class="card" style="max-width:640px"><h3>Mahotsav venue</h3><p class="mu sm">Shown on the home page with a map and a directions button.</p>
   <form id="stf"><label>Venue name *</label><input name="venueName" value="${esc(site.venueName)}" maxlength="150">
   <label>Address *</label><textarea name="address" rows="2" maxlength="300">${esc(site.address)}</textarea>
   <label>Google Maps link</label><input name="mapUrl" value="${esc(site.mapUrl)}" maxlength="500" placeholder="https://maps.app.goo.gl/…">
   <p class="mu sm">Used by the “Get directions” buttons. In Google Maps: open the place → Share → Copy link.</p>
   <label>Map pin (optional)</label><input name="mapPin" value="${esc(site.mapPin || '')}" maxlength="60" placeholder="e.g. 22.9712, 72.6043">
   <p class="mu sm">For an exact pin on the home-page map: in Google Maps on a computer, right-click the mandir, click the coordinates shown at the top (copies them) and paste here. Leave empty to locate by address.</p>
   <div class="err" id="ste"></div><div class="row" style="margin-top:14px">${site.mapUrl ? `<a class="btn g" href="${esc(site.mapUrl)}" target="_blank" rel="noopener">Test link</a>` : ''}<button class="btn" id="stb">Save</button></div></form></div>`;
  $('#stf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; $('#ste').textContent = ''; busy($('#stb'), true, 'Saving…');
    try { await api('admin/settings', { method: 'PUT', body: { venueName: f.venueName.value, address: f.address.value, mapUrl: f.mapUrl.value, mapPin: f.mapPin.value } }); toast('Settings saved — the home page updates within a minute'); adminSettings(); }
    catch (err) { $('#ste').textContent = err.message; busy($('#stb'), false); }
  };
}

/* ============ ADMIN: SCANNER ACTIVITY ============ */
async function adminScanners() {
  const ok = guard(); shell('#/admin/scanners', '<div class="loading"><i></i></div>');
  const sid = pref('sa_sess');
  const [list, { scanners, log }] = await Promise.all([sessionList(), api('admin/scanners', { query: { sessionId: sid } })]);
  if (!ok()) return;
  $('#pane').innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:14px"><h1 style="margin:0">Scanner activity</h1>${sessFilter('sf', sid, list)}</div>
   <div class="card"><div class="tw"><table><tr><th>Scanner</th><th>Status</th><th>Total scans</th><th>Checked in</th><th>Duplicate</th><th>Rejected</th><th>Manual</th><th>First scan</th><th>Last scan</th></tr>
   ${scanners.map((u) => `<tr><td><b>${esc(u.name)}</b><div class="mu sm">${esc(u.username)} · ${u.role}</div></td><td>${u.active ? '<span class="pill ok">Active</span>' : '<span class="pill er">Disabled</span>'}</td><td><b>${u.scans}</b></td><td>${u.ok}</td><td>${u.dup}</td><td>${u.rejected}</td><td>${u.manual}</td><td class="sm">${fmtDT(u.first)}</td><td class="sm">${fmtDT(u.last)}</td></tr>`).join('') || '<tr><td colspan=9 class="mu">No scanner users yet</td></tr>'}</table></div></div>
   <div class="card"><h3>Scans per scanner</h3>${bars(Object.fromEntries(scanners.map((u) => [u.username, u.scans])))}</div>
   <div class="card"><h3>Scan log (latest 200)</h3><div class="tw"><table><tr><th>Time</th><th>Scanner</th><th>Attendee</th><th>Method</th><th>Result</th></tr>${log.map((s) => `<tr><td class="sm">${fmtDT(s.at)}</td><td>${esc(s.username)}</td><td>${esc(s.name)}</td><td class="sm">${s.method}</td><td>${resPill(s.result)}</td></tr>`).join('') || '<tr><td colspan=5 class="mu">No scans</td></tr>'}</table></div></div>`;
  $('#sf').onchange = (e) => { pref('sa_sess', e.target.value); adminScanners(); };
}

/* ============ ADMIN: USERS ============ */
async function adminUsers() {
  const ok = guard(); shell('#/admin/users', '<div class="loading"><i></i></div>');
  const { users } = await api('admin/users'); if (!ok()) return;
  $('#pane').innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:14px"><h1 style="margin:0">Users</h1><button class="btn" id="add">+ New user</button></div>
   <div class="card"><div class="tw"><table><tr><th>Name</th><th>Username</th><th>Role</th><th>Scans</th><th>Status</th><th>Created</th><th></th></tr>
   ${users.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td><span class="tag">${esc(u.username)}</span></td><td><span class="pill ${u.role === 'admin' ? 'n' : 'wa'}">${u.role === 'admin' ? 'Admin' : 'QR Scanner'}</span></td><td>${u.scans}</td><td>${u.active ? '<span class="pill ok">Active</span>' : '<span class="pill er">Disabled</span>'}</td><td class="sm">${fmtDT(u.createdAt)}</td>
   <td><div class="row"><button class="btn g sm" data-p="${u.id}">Reset password</button>${u.id !== me().id ? `<button class="btn ${u.active ? 'd' : 'g'} sm" data-a="${u.id}" data-v="${u.active ? 0 : 1}">${u.active ? 'Disable' : 'Enable'}</button>` : ''}</div></td></tr>`).join('')}</table></div></div><div id="mod"></div>`;
  $('#add').onclick = () => {
    $('#mod').innerHTML = `<div class="modal"><div class="card"><h2>New user</h2><form id="uf"><label>Full name *</label><input name="name" required maxlength="80"><label>Username *</label><input name="username" required autocapitalize="none" placeholder="lowercase, e.g. gate2"><label>Password *</label><input name="password" required minlength="6"><label>Role</label><select name="role"><option value="scanner">QR Scanner — can log in and scan only</option><option value="admin">Admin — full visibility</option></select><div class="err" id="ue"></div>
     <div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" class="btn g" id="cx">Cancel</button><button class="btn" id="usb">Create</button></div></form></div></div>`;
    $('#cx').onclick = () => ($('#mod').innerHTML = '');
    $('#uf').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target; busy($('#usb'), true, 'Creating…');
      try { await api('admin/users', { method: 'POST', body: { name: f.name.value, username: f.username.value, password: f.password.value, role: f.role.value } }); toast('User created'); adminUsers(); }
      catch (err) { $('#ue').textContent = err.message; busy($('#usb'), false); }
    };
  };
  document.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => { try { await api('admin/users', { method: 'PUT', body: { id: Number(b.dataset.a), active: b.dataset.v === '1' } }); adminUsers(); } catch (e) { alert(e.message); } }));
  document.querySelectorAll('[data-p]').forEach((b) => (b.onclick = async () => {
    const u = users.find((x) => String(x.id) === b.dataset.p), p = prompt(`New password for ${u.username} (min 6 characters):`); if (!p) return;
    try { await api('admin/users', { method: 'PUT', body: { id: u.id, password: p } }); toast('Password updated'); } catch (e) { alert(e.message); }
  }));
}

/* ============ ADMIN: TIME LOG ============ */
async function adminLogs() {
  const ok = guard(); shell('#/admin/logs', '<div class="loading"><i></i></div>');
  const t = pref('log_t');
  const { logs, types } = await api('admin/logs', { query: { type: t } }); if (!ok()) return;
  $('#pane').innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:14px"><h1 style="margin:0">Time log</h1><div class="row"><select id="lt" style="width:auto"><option value="">All events</option>${types.map((x) => `<option ${x === t ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select><button class="btn o" id="exp">Export CSV</button></div></div>
   <div class="card"><p class="mu sm">Every registration, login/logout, scan and admin change is recorded with a timestamp (latest 3000 shown; CSV exports what is shown).</p><div class="tw"><table><tr><th>Time</th><th>Event</th><th>User</th><th>Detail</th></tr>${logs.slice(0, 500).map((l) => `<tr><td class="sm" style="white-space:nowrap">${fmtDT(l.at)}</td><td><span class="pill n">${esc(l.type)}</span></td><td class="sm">${esc(l.username)}</td><td class="sm">${esc(l.detail)}</td></tr>`).join('') || '<tr><td colspan=4 class="mu">No events</td></tr>'}</table></div></div>`;
  $('#lt').onchange = (e) => { pref('log_t', e.target.value); adminLogs(); };
  $('#exp').onclick = () => csv('time-log.csv', [['Time', 'Event', 'User', 'Detail'], ...logs.map((l) => [new Date(l.at).toLocaleString('en-IN'), l.type, l.username, l.detail])]);
}

brand(); route();
