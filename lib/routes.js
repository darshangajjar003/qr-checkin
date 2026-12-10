// All API routes. Served by a single Vercel function (api/index.js) to keep within Hobby-plan limits.
import crypto from 'node:crypto';
import { q, one } from './db.js';
import { ensureSchema, adminUsername, adminPasswordFromEnv, DEFAULT_SITE } from './schema.js';
import { hashPassword, verifyPassword, signToken, verifyToken } from './auth.js';

export const AREAS = ['Isanpur', 'Maninagar', 'Vatva', 'Vastral', 'Other'];
export const GENDERS = ['Yuvak', 'Yuvati'];
const TZ = process.env.APP_TZ || 'Asia/Kolkata';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => { throw new HttpError(400, m); };
const str = (x, max = 200) => String(x ?? '').trim().slice(0, max);
const intOrNull = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const MOBILE = /^[6-9]\d{9}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

// Pass codes: 9 chars from a 32-char alphabet without look-alikes (≈45 bits, not guessable).
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newId = () => [...crypto.randomBytes(9)].map((b) => ALPHABET[b % 32]).join('');

const SESS = `s.id, s.title, s.kind, s.date, s.start_time AS "start", s.end_time AS "end", s.venue, s.description, s.notes,
  s.reg_open AS "open", s.show_on_home AS "showOnHome", (s.banner IS NOT NULL) AS "hasBanner", s.banner_v AS "bannerV"`;
const RAW = Symbol('raw response');

// Cache at Vercel's edge only (absorbs bursts of visitors); browsers always revalidate so edits show up quickly.
function edgeCache(res, seconds) {
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('CDN-Cache-Control', `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 2}`);
}

async function getSite() {
  const r = await one(`SELECT value FROM settings WHERE key = 'site'`);
  return { ...DEFAULT_SITE, ...(r?.value || {}) };
}
const SESS_JSON = `json_build_object('id', s.id, 'title', s.title, 'date', s.date, 'start', s.start_time,
  'end', s.end_time, 'venue', s.venue, 'notes', s.notes, 'open', s.reg_open)`;
// Public responses never include DOB or email.
const PUB = `r.id, r.session_id AS "sessionId", r.name, r.mobile, r.gender, r.area, r.area_other AS "areaOther", r.created_at AS "createdAt"`;
const FULL = `${PUB}, r.dob, r.email`;

const audit = (type, detail, username) =>
  q('INSERT INTO audit_log (type, detail, username) VALUES ($1, $2, $3)', [type, detail, username || 'public']);

const routes = {};
// role: null = public, 'any' = any logged-in staff, 'scanner' = scanner or admin, 'admin' = admin only
const route = (method, path, role, fn) => { routes[`${method} ${path}`] = { role, fn }; };

/* ---------------- Public ---------------- */

route('GET', 'public/sessions', null, async ({ res }) => {
  // Cached briefly at Vercel's edge so a burst of visitors hits the DB only a few times.
  edgeCache(res, 15);
  return { sessions: await q(`SELECT ${SESS} FROM sessions s WHERE s.reg_open AND s.kind = 'registration' ORDER BY s.date, s.start_time`) };
});

// Home page: venue details + upcoming events (banners are served separately so this stays small).
route('GET', 'public/home', null, async ({ res }) => {
  edgeCache(res, 30);
  const [site, events] = await Promise.all([
    getSite(),
    q(`SELECT ${SESS} FROM sessions s WHERE s.show_on_home AND s.date >= $1 ORDER BY s.date, s.start_time`, [today()]),
  ]);
  return { site, events };
});

route('GET', 'public/banner', null, async ({ query, res }) => {
  const r = await one('SELECT banner FROM sessions WHERE id = $1', [intOrNull(query.id)]);
  const m = r?.banner && /^data:(image\/[a-z]+);base64,(.*)$/.exec(r.banner);
  if (!m) throw new HttpError(404, 'No banner');
  res.statusCode = 200;
  res.setHeader('Content-Type', m[1]);
  // The URL carries the banner version, so it can be cached for a year at the edge and in browsers.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.end(Buffer.from(m[2], 'base64'));
  return RAW;
});

function validRegistration(b) {
  const v = {
    sessionId: intOrNull(b.sessionId),
    name: str(b.name, 100),
    dob: str(b.dob, 10),
    mobile: str(b.mobile, 10),
    email: str(b.email, 120).toLowerCase(),
    gender: str(b.gender, 10),
    area: str(b.area, 40),
    areaOther: str(b.areaOther, 60),
  };
  if (!v.sessionId) bad('Select a session');
  if (!MOBILE.test(v.mobile)) bad('Enter a valid 10-digit mobile number');
  if (v.name.length < 2) bad('Enter your name');
  if (!DATE.test(v.dob) || Number.isNaN(Date.parse(v.dob)) || v.dob > today() || v.dob < '1900-01-01') bad('Enter a valid date of birth');
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) bad('Enter a valid email address');
  if (!GENDERS.includes(v.gender)) bad('Select Yuvak or Yuvati');
  if (!AREAS.includes(v.area)) bad('Select your area');
  if (v.area === 'Other' && !v.areaOther) bad('Enter your area');
  if (v.area !== 'Other') v.areaOther = '';
  return v;
}

route('POST', 'public/register', null, async ({ body }) => {
  const v = validRegistration(body || {});
  const s = await one(
    `SELECT s.title, s.reg_open, s.kind,
            (SELECT id FROM registrations WHERE session_id = s.id AND mobile = $2) AS existing
       FROM sessions s WHERE s.id = $1`, [v.sessionId, v.mobile]);
  if (!s) bad('Selected session was not found');
  if (s.existing) return { id: s.existing, existing: true };
  if (s.kind !== 'registration') bad('This event is open for all — no registration needed');
  if (!s.reg_open) bad('Registration is closed for this event');

  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await one(
      `WITH ins AS (
         INSERT INTO registrations (id, session_id, name, dob, mobile, email, area, area_other, gender)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $10) ON CONFLICT DO NOTHING RETURNING id),
       lg AS (INSERT INTO audit_log (type, detail, username) SELECT 'registration', $9, 'public' FROM ins)
       SELECT id FROM ins`,
      [newId(), v.sessionId, v.name, v.dob, v.mobile, v.email || null, v.area, v.areaOther || null,
        `${v.name} (${v.mobile}) registered for ${s.title}`, v.gender]);
    if (row) return { id: row.id, existing: false };
    // Either the same mobile registered a moment ago (double tap) or a pass-code collision: check, then retry.
    const ex = await one('SELECT id FROM registrations WHERE session_id = $1 AND mobile = $2', [v.sessionId, v.mobile]);
    if (ex) return { id: ex.id, existing: true };
  }
  throw new HttpError(500, 'Could not complete registration, please try again');
});

const PASS_SQL = `SELECT ${PUB}, c.checked_in_at AS "checkedInAt", ${SESS_JSON} AS session
  FROM registrations r JOIN sessions s ON s.id = r.session_id
  LEFT JOIN checkins c ON c.registration_id = r.id`;

route('GET', 'public/lookup', null, async ({ query }) => {
  const m = str(query.mobile, 10);
  if (!MOBILE.test(m)) bad('Enter a valid 10-digit mobile number');
  return { registrations: await q(`${PASS_SQL} WHERE r.mobile = $1 ORDER BY s.date DESC, r.created_at DESC`, [m]) };
});

route('GET', 'public/pass', null, async ({ query }) => {
  const r = await one(`${PASS_SQL} WHERE r.id = $1`, [str(query.id, 20).toUpperCase()]);
  if (!r) throw new HttpError(404, 'Pass not found');
  return { registration: r };
});

/* ---------------- Auth ---------------- */

route('POST', 'auth/login', null, async ({ body }) => {
  const u = await one('SELECT id, name, username, role, active, password_hash FROM users WHERE username = $1',
    [str(body?.username, 40).toLowerCase()]);
  if (!u || !verifyPassword(str(body?.password, 200), u.password_hash)) throw new HttpError(401, 'Invalid username or password');
  if (!u.active) throw new HttpError(403, 'This account is disabled');
  await audit('login', `${u.username} logged in`, u.username);
  return { token: signToken({ uid: u.id }), user: { id: u.id, name: u.name, username: u.username, role: u.role } };
});

route('GET', 'auth/me', 'any', async ({ user }) => ({ user }));

route('POST', 'auth/logout', 'any', async ({ user }) => {
  await audit('logout', `${user.username} logged out`, user.username);
  return { ok: true };
});

async function authUser(req) {
  const h = req.headers.authorization || req.headers.Authorization || '';
  const p = verifyToken(h.startsWith('Bearer ') ? h.slice(7) : '');
  if (!p) return null;
  return one('SELECT id, name, username, role FROM users WHERE id = $1 AND active', [p.uid]);
}

/* ---------------- Scanner ---------------- */

route('GET', 'scan/sessions', 'scanner', async () => ({
  sessions: await q(`SELECT ${SESS} FROM sessions s WHERE s.kind = 'registration' ORDER BY s.date DESC, s.start_time`),
}));

route('GET', 'scan/stats', 'scanner', async ({ query, user }) => one(
  `SELECT (SELECT count(*) FROM registrations WHERE session_id = $1)::int AS registered,
          (SELECT count(*) FROM checkins WHERE session_id = $1)::int AS "checkedIn",
          (SELECT count(*) FROM scans WHERE scanner_id = $2)::int AS "myScans",
          (SELECT coalesce(json_agg(t), '[]'::json) FROM (
             SELECT sc.scanned_at AS at, sc.result, coalesce(r.name, sc.raw) AS name
               FROM scans sc LEFT JOIN registrations r ON r.id = sc.registration_id
              WHERE sc.scanner_id = $2 ORDER BY sc.id DESC LIMIT 8) t) AS recent`,
  [intOrNull(query.sessionId), user.id]));

route('POST', 'scan/checkin', 'scanner', async ({ body, user }) => {
  const sid = intOrNull(body?.sessionId);
  if (!sid) bad('Select a session');
  const method = body?.method === 'manual' ? 'manual' : 'qr';
  const raw = str(body?.code, 200);
  const id = raw.replace(/^QRC:/i, '').trim().toUpperCase();

  const r = /^[A-Z0-9-]{4,20}$/.test(id) ? await one(
    `SELECT ${FULL}, c.checked_in_at AS "checkedInAt", u.username AS "checkedBy",
            s.title AS "sessionTitle", s.date AS "sessionDate"
       FROM registrations r JOIN sessions s ON s.id = r.session_id
       LEFT JOIN checkins c ON c.registration_id = r.id
       LEFT JOIN users u ON u.id = c.scanner_id
      WHERE r.id = $1`, [id]) : null;

  const logScan = (result) => q(
    'INSERT INTO scans (scanner_id, session_id, registration_id, raw, result, method) VALUES ($1, $2, $3, $4, $5, $6)',
    [user.id, sid, r?.id || null, raw, result, method]);

  if (!r) { await logScan('invalid'); return { result: 'invalid' }; }
  if (r.sessionId !== sid) { await logScan('wrong_session'); return { result: 'wrong_session', registration: r }; }
  if (r.checkedInAt) { await logScan('duplicate'); return { result: 'duplicate', registration: r }; }

  // Check-in and scan log in one round trip; the primary key makes simultaneous scans safe.
  const x = await one(
    `WITH ins AS (
       INSERT INTO checkins (registration_id, session_id, scanner_id, method) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING RETURNING checked_in_at),
     lg AS (
       INSERT INTO scans (scanner_id, session_id, registration_id, raw, result, method)
       SELECT $3, $2, $1, $5, CASE WHEN EXISTS (SELECT 1 FROM ins) THEN 'success' ELSE 'duplicate' END, $4
       RETURNING result)
     SELECT (SELECT checked_in_at FROM ins) AS at, (SELECT result FROM lg) AS result`,
    [r.id, sid, user.id, method, raw]);
  if (x.result === 'success') {
    return { result: 'success', registration: { ...r, checkedInAt: x.at, checkedBy: user.username } };
  }
  const c = await one(`SELECT c.checked_in_at AS at, u.username FROM checkins c LEFT JOIN users u ON u.id = c.scanner_id
                        WHERE c.registration_id = $1`, [r.id]);
  return { result: 'duplicate', registration: { ...r, checkedInAt: c?.at, checkedBy: c?.username } };
});

route('GET', 'scan/search', 'scanner', async ({ query }) => {
  const sid = intOrNull(query.sessionId);
  const t = str(query.q, 60);
  if (!sid || t.length < 2) return { results: [] };
  return {
    results: await q(
      `SELECT ${FULL}, c.checked_in_at AS "checkedInAt"
         FROM registrations r LEFT JOIN checkins c ON c.registration_id = r.id
        WHERE r.session_id = $1 AND (r.mobile = $2 OR r.id = upper($2) OR r.name ILIKE '%' || $2 || '%')
        ORDER BY r.name LIMIT 20`, [sid, t]),
  };
});

/* ---------------- Admin ---------------- */

const BY_SESSION = (col) => `($1::int IS NULL OR ${col} = $1)`;

function scannerStats(sid) {
  return q(
    `SELECT u.id, u.name, u.username, u.role, u.active,
            count(sc.id)::int AS scans,
            (count(*) FILTER (WHERE sc.result = 'success'))::int AS ok,
            (count(*) FILTER (WHERE sc.result = 'duplicate'))::int AS dup,
            (count(*) FILTER (WHERE sc.result IN ('invalid', 'wrong_session')))::int AS rejected,
            (count(*) FILTER (WHERE sc.method = 'manual'))::int AS manual,
            min(sc.scanned_at) AS first, max(sc.scanned_at) AS last
       FROM users u LEFT JOIN scans sc ON sc.scanner_id = u.id AND ${BY_SESSION('sc.session_id')}
      GROUP BY u.id HAVING u.role = 'scanner' OR count(sc.id) > 0
      ORDER BY scans DESC, u.name`, [sid]);
}

route('GET', 'admin/dashboard', 'admin', async ({ query }) => {
  const sid = intOrNull(query.sessionId);
  const [kpis, areas, ages, hours, days, scanners, latest, genders] = await Promise.all([
    one(`SELECT (SELECT count(*) FROM registrations WHERE ${BY_SESSION('session_id')})::int AS registered,
                (SELECT count(*) FROM checkins WHERE ${BY_SESSION('session_id')})::int AS "checkedIn",
                (SELECT count(*) FROM users WHERE role = 'scanner')::int AS scanners,
                (SELECT count(*) FROM users WHERE role = 'scanner' AND active)::int AS "activeScanners",
                (SELECT count(*) FROM scans WHERE ${BY_SESSION('session_id')})::int AS scans,
                (SELECT count(*) FROM scans WHERE result = 'duplicate' AND ${BY_SESSION('session_id')})::int AS duplicates,
                (SELECT count(*) FROM scans WHERE result IN ('invalid', 'wrong_session') AND ${BY_SESSION('session_id')})::int AS rejected`, [sid]),
    q(`SELECT area AS k, count(*)::int AS n FROM registrations WHERE ${BY_SESSION('session_id')} GROUP BY area`, [sid]),
    q(`SELECT CASE WHEN a < 13 THEN 'Under 13' WHEN a < 18 THEN '13–17' WHEN a < 26 THEN '18–25'
                   WHEN a < 41 THEN '26–40' WHEN a < 61 THEN '41–60' ELSE '60+' END AS k, count(*)::int AS n
         FROM (SELECT date_part('year', age(dob::date))::int AS a FROM registrations WHERE ${BY_SESSION('session_id')}) t
        GROUP BY 1`, [sid]),
    q(`SELECT extract(hour FROM checked_in_at AT TIME ZONE $2)::int AS h, count(*)::int AS n
         FROM checkins WHERE ${BY_SESSION('session_id')} GROUP BY 1`, [sid, TZ]),
    q(`SELECT to_char(created_at AT TIME ZONE $2, 'YYYY-MM-DD') AS d, count(*)::int AS n
         FROM registrations WHERE ${BY_SESSION('session_id')} AND created_at > now() - interval '15 days' GROUP BY 1`, [sid, TZ]),
    scannerStats(sid),
    q(`SELECT c.checked_in_at AS at, r.name, r.mobile, u.username AS "by"
         FROM checkins c JOIN registrations r ON r.id = c.registration_id LEFT JOIN users u ON u.id = c.scanner_id
        WHERE ${BY_SESSION('c.session_id')} ORDER BY c.checked_in_at DESC LIMIT 8`, [sid]),
    q(`SELECT coalesce(r.gender, 'Not given') AS k, count(*)::int AS n, count(c.registration_id)::int AS "in"
         FROM registrations r LEFT JOIN checkins c ON c.registration_id = r.id
        WHERE ${BY_SESSION('r.session_id')} GROUP BY 1`, [sid]),
  ]);
  return { kpis, areas, ages, hours, days, scanners, latest, genders, generatedAt: new Date().toISOString() };
});

route('GET', 'admin/registrations', 'admin', async ({ query }) => ({
  registrations: await q(
    `SELECT ${FULL}, s.title AS "sessionTitle", s.date AS "sessionDate",
            c.checked_in_at AS "checkedInAt", u.username AS "checkedBy"
       FROM registrations r JOIN sessions s ON s.id = r.session_id
       LEFT JOIN checkins c ON c.registration_id = r.id LEFT JOIN users u ON u.id = c.scanner_id
      WHERE ${BY_SESSION('r.session_id')} ORDER BY r.created_at DESC LIMIT 20000`, [intOrNull(query.sessionId)]),
}));

route('DELETE', 'admin/registrations', 'admin', async ({ query, user }) => {
  const r = await one('DELETE FROM registrations WHERE id = $1 RETURNING name, mobile', [str(query.id, 20)]);
  if (!r) throw new HttpError(404, 'Registration not found');
  await audit('admin', `Deleted registration ${r.name} (${r.mobile})`, user.username);
  return { ok: true };
});

route('POST', 'admin/undo-checkin', 'admin', async ({ body, user }) => {
  const r = await one(
    `WITH d AS (DELETE FROM checkins WHERE registration_id = $1 RETURNING registration_id)
     SELECT r.name, r.mobile FROM registrations r JOIN d ON d.registration_id = r.id`, [str(body?.id, 20)]);
  if (!r) throw new HttpError(404, 'Check-in not found');
  await audit('admin', `Check-in undone for ${r.name} (${r.mobile})`, user.username);
  return { ok: true };
});

const KINDS = ['registration', 'open'];
const BANNER = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const MAX_BANNER = 900_000; // ~650 KB image; the admin page shrinks posters to ~150 KB before upload

function validEvent(b) {
  const v = {
    title: str(b.title, 120), kind: str(b.kind, 20) || 'registration', date: str(b.date, 10), start: str(b.start, 5), end: str(b.end, 5),
    venue: str(b.venue, 200), description: str(b.description, 2000), notes: str(b.notes, 500),
    open: !!b.open, showOnHome: b.showOnHome !== false,
  };
  if (v.title.length < 2) bad('Enter an event title');
  if (!KINDS.includes(v.kind)) bad('Select the event type');
  if (!DATE.test(v.date)) bad('Enter a valid date');
  if (!TIME.test(v.start)) bad('Enter a start time');
  if (v.end && !TIME.test(v.end)) bad('Enter a valid end time');
  if (v.venue.length < 2) bad('Enter the venue');
  if (v.kind === 'open') v.open = false; // open-for-all events never take registrations
  // banner: undefined = keep, null = remove, string = replace
  v.banner = undefined;
  if (b.removeBanner) v.banner = null;
  if (typeof b.banner === 'string' && b.banner) {
    if (b.banner.length > MAX_BANNER) bad('Banner image is too large — please use a smaller image');
    if (!BANNER.test(b.banner)) bad('Banner must be a JPG, PNG or WebP image');
    v.banner = b.banner;
  }
  return v;
}

route('GET', 'admin/sessions', 'admin', async () => ({
  sessions: await q(
    `SELECT ${SESS}, (SELECT count(*) FROM registrations WHERE session_id = s.id)::int AS registered,
            (SELECT count(*) FROM checkins WHERE session_id = s.id)::int AS "checkedIn"
       FROM sessions s ORDER BY s.date DESC, s.start_time DESC`),
}));

route('POST', 'admin/sessions', 'admin', async ({ body, user }) => {
  const v = validEvent(body || {});
  const s = await one(`INSERT INTO sessions (title, kind, date, start_time, end_time, venue, description, notes, reg_open, show_on_home, banner, banner_v)
                       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [v.title, v.kind, v.date, v.start, v.end || null, v.venue, v.description || null, v.notes || null, v.open, v.showOnHome, v.banner || null, v.banner ? 1 : 0]);
  await audit('session', `Created event ${v.title} (${v.date})`, user.username);
  return { id: s.id };
});

route('PUT', 'admin/sessions', 'admin', async ({ body, user }) => {
  const id = intOrNull(body?.id);
  const v = validEvent(body || {});
  if (v.kind === 'open') {
    const { n } = await one('SELECT count(*)::int AS n FROM registrations WHERE session_id = $1', [id]);
    if (n) bad(`This event already has ${n} registrations, so it cannot become "Open for all". Close registration instead.`);
  }
  const changeBanner = v.banner !== undefined;
  const s = await one(
    `UPDATE sessions SET title = $2, kind = $3, date = $4, start_time = $5, end_time = $6, venue = $7, description = $8,
            notes = $9, reg_open = $10, show_on_home = $11,
            banner = CASE WHEN $12 THEN $13 ELSE banner END,
            banner_v = banner_v + CASE WHEN $12 THEN 1 ELSE 0 END
      WHERE id = $1 RETURNING id`,
    [id, v.title, v.kind, v.date, v.start, v.end || null, v.venue, v.description || null, v.notes || null, v.open, v.showOnHome,
      changeBanner, v.banner || null]);
  if (!s) throw new HttpError(404, 'Event not found');
  await audit('session', `Updated event ${v.title} (${v.date})${changeBanner ? (v.banner ? ', new banner' : ', banner removed') : ''}`, user.username);
  return { ok: true };
});

route('POST', 'admin/sessions/toggle', 'admin', async ({ body, user }) => {
  const s = await one(`UPDATE sessions SET reg_open = NOT reg_open WHERE id = $1 AND kind = 'registration' RETURNING title, reg_open`, [intOrNull(body?.id)]);
  if (!s) throw new HttpError(404, 'Event not found');
  await audit('session', `Registration ${s.reg_open ? 'opened' : 'closed'} for ${s.title}`, user.username);
  return { open: s.reg_open };
});

route('POST', 'admin/sessions/home', 'admin', async ({ body, user }) => {
  const s = await one('UPDATE sessions SET show_on_home = NOT show_on_home WHERE id = $1 RETURNING title, show_on_home', [intOrNull(body?.id)]);
  if (!s) throw new HttpError(404, 'Event not found');
  await audit('session', `${s.title} ${s.show_on_home ? 'shown on' : 'hidden from'} home page`, user.username);
  return { showOnHome: s.show_on_home };
});

route('DELETE', 'admin/sessions', 'admin', async ({ query, user }) => {
  const id = intOrNull(query.id);
  const { n } = await one('SELECT count(*)::int AS n FROM registrations WHERE session_id = $1', [id]);
  if (n) bad(`Cannot delete: ${n} registrations exist for this event. Close registration or hide it from the home page instead.`);
  const s = await one('DELETE FROM sessions WHERE id = $1 RETURNING title', [id]);
  if (!s) throw new HttpError(404, 'Event not found');
  await audit('session', `Deleted event ${s.title}`, user.username);
  return { ok: true };
});

function validSite(b) {
  const v = { venueName: str(b.venueName, 150), address: str(b.address, 300), mapUrl: str(b.mapUrl, 500), mapPin: str(b.mapPin, 60) };
  if (v.venueName.length < 2) bad('Enter the venue name');
  if (v.address.length < 5) bad('Enter the address');
  if (v.mapUrl && !/^https:\/\/\S+$/.test(v.mapUrl)) bad('Map link must start with https://');
  if (v.mapPin) {
    const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(v.mapPin);
    if (!m || Math.abs(+m[1]) > 90 || Math.abs(+m[2]) > 180) bad('Map pin must be coordinates like 22.9712, 72.6043');
    v.mapPin = `${+m[1]}, ${+m[2]}`;
  }
  return v;
}

route('GET', 'admin/settings', 'admin', async () => ({ site: await getSite() }));

route('PUT', 'admin/settings', 'admin', async ({ body, user }) => {
  const v = validSite(body || {});
  await q(`INSERT INTO settings (key, value) VALUES ('site', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(v)]);
  await audit('settings', 'Updated venue details', user.username);
  return { ok: true };
});

route('GET', 'admin/users', 'admin', async () => ({
  users: await q(`SELECT u.id, u.name, u.username, u.role, u.active, u.created_at AS "createdAt",
                         (SELECT count(*) FROM scans WHERE scanner_id = u.id)::int AS scans
                    FROM users u ORDER BY u.role, u.name`),
}));

route('POST', 'admin/users', 'admin', async ({ body, user }) => {
  const v = { name: str(body?.name, 80), username: str(body?.username, 30).toLowerCase(), password: String(body?.password || '').trim(), role: body?.role };
  if (v.name.length < 2) bad('Enter a name');
  if (!/^[a-z0-9._]{3,30}$/.test(v.username)) bad('Username: at least 3 characters, lowercase letters, numbers, . or _');
  if (v.password.length < 6) bad('Password must be at least 6 characters');
  if (!['admin', 'scanner'].includes(v.role)) bad('Select a role');
  const u = await one(`INSERT INTO users (name, username, password_hash, role) VALUES ($1, $2, $3, $4)
                       ON CONFLICT (username) DO NOTHING RETURNING id`, [v.name, v.username, hashPassword(v.password), v.role]);
  if (!u) bad('Username already exists');
  await audit('user', `Created ${v.role} user ${v.username}`, user.username);
  return { id: u.id };
});

route('PUT', 'admin/users', 'admin', async ({ body, user }) => {
  const id = intOrNull(body?.id);
  const target = await one('SELECT username FROM users WHERE id = $1', [id]);
  if (!target) throw new HttpError(404, 'User not found');
  if (typeof body.active === 'boolean') {
    if (id === user.id && !body.active) bad('You cannot disable your own account');
    await q('UPDATE users SET active = $2 WHERE id = $1', [id, body.active]);
    await audit('user', `${body.active ? 'Enabled' : 'Disabled'} user ${target.username}`, user.username);
  }
  if (body.password != null) {
    const pw = String(body.password).trim();
    if (pw.length < 6) bad('Password must be at least 6 characters');
    await q('UPDATE users SET password_hash = $2 WHERE id = $1', [id, hashPassword(pw)]);
    await audit('user', `Password reset for ${target.username}`, user.username);
  }
  return { ok: true };
});

route('GET', 'admin/scanners', 'admin', async ({ query }) => {
  const sid = intOrNull(query.sessionId);
  const [scanners, log] = await Promise.all([
    scannerStats(sid),
    q(`SELECT sc.scanned_at AS at, u.username, coalesce(r.name, sc.raw) AS name, sc.method, sc.result
         FROM scans sc LEFT JOIN users u ON u.id = sc.scanner_id LEFT JOIN registrations r ON r.id = sc.registration_id
        WHERE ${BY_SESSION('sc.session_id')} ORDER BY sc.id DESC LIMIT 200`, [sid]),
  ]);
  return { scanners, log };
});

route('GET', 'admin/logs', 'admin', async ({ query }) => {
  const type = str(query.type, 30);
  const [logs, types] = await Promise.all([
    q(`SELECT * FROM (
         SELECT type, detail, username, at FROM audit_log
         UNION ALL
         SELECT 'scan', sc.result || coalesce(' — ' || r.name || ' (' || r.mobile || ')', ' — ' || left(sc.raw, 60))
                || CASE WHEN sc.method = 'manual' THEN ' [manual]' ELSE '' END,
                u.username, sc.scanned_at
           FROM scans sc LEFT JOIN users u ON u.id = sc.scanner_id LEFT JOIN registrations r ON r.id = sc.registration_id
       ) x WHERE ($1 = '' OR type = $1) ORDER BY at DESC LIMIT 3000`, [type]),
    q(`SELECT DISTINCT type FROM audit_log UNION SELECT 'scan' ORDER BY 1`),
  ]);
  return { logs, types: types.map((t) => t.type) };
});

/* ---------------- Setup check (no secrets exposed) ---------------- */

async function health() {
  const checks = {
    runningOn: process.env.VERCEL ? 'vercel' : 'local',
    DATABASE_URL: !!(process.env.DATABASE_URL || process.env.POSTGRES_URL || globalThis.__DEV_SQL),
    AUTH_SECRET: !!process.env.AUTH_SECRET || !process.env.VERCEL,
    ADMIN_PASSWORD: !!adminPasswordFromEnv() || !process.env.VERCEL,
    adminUsername: adminUsername(),
  };
  try {
    await ensureSchema();
    const a = await one('SELECT active FROM users WHERE username = $1 AND role = $2', [checks.adminUsername, 'admin']);
    checks.database = 'connected';
    checks.adminAccount = a ? (a.active ? 'ready' : 'disabled') : 'missing';
  } catch (e) {
    checks.database = 'error';
    checks.problem = /ADMIN_PASSWORD|AUTH_SECRET|DATABASE_URL/.test(e.message) ? e.message : 'Cannot reach the database';
  }
  checks.ok = checks.DATABASE_URL && checks.AUTH_SECRET && checks.database === 'connected' && checks.adminAccount === 'ready';
  return checks;
}

/* ---------------- Dispatcher ---------------- */

export default async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = (url.searchParams.get('__p') ?? url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '');
  url.searchParams.delete('__p');
  const query = Object.fromEntries(url.searchParams);
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (path === 'health') { res.statusCode = 200; return res.end(JSON.stringify(await health())); }
    const r = routes[`${req.method} ${path}`];
    if (!r) throw new HttpError(404, 'Not found');
    await ensureSchema();
    let user = null;
    if (r.role) {
      user = await authUser(req);
      if (!user) throw new HttpError(401, 'Please log in again');
      if (r.role === 'admin' && user.role !== 'admin') throw new HttpError(403, 'Admins only');
    }
    const data = await r.fn({ req, res, query, body, user });
    if (data === RAW) return;
    res.statusCode = 200;
    res.end(JSON.stringify(data));
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    // Missing configuration is safe to name (it reveals no values) and tells the admin exactly what to fix.
    const setup = /environment variable/.test(e.message || '');
    res.statusCode = status;
    res.end(JSON.stringify({ error: status !== 500 ? e.message : setup ? `Server setup incomplete: ${e.message}` : 'Server error, please try again' }));
  }
}
