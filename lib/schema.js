// Creates tables on first use and keeps the admin account in step with ADMIN_PASSWORD.
// Runs once per server instance (cold start).
import { q, one } from './db.js';
import { hashPassword, verifyPassword } from './auth.js';

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS sessions (
     id SERIAL PRIMARY KEY,
     title TEXT NOT NULL,
     date TEXT NOT NULL,              -- YYYY-MM-DD
     start_time TEXT NOT NULL,        -- HH:MM
     end_time TEXT,
     venue TEXT NOT NULL,
     notes TEXT,
     reg_open BOOLEAN NOT NULL DEFAULT TRUE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS users (
     id SERIAL PRIMARY KEY,
     name TEXT NOT NULL,
     username TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     role TEXT NOT NULL CHECK (role IN ('admin','scanner')),
     active BOOLEAN NOT NULL DEFAULT TRUE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS registrations (
     id TEXT PRIMARY KEY,             -- random pass code encoded in the QR
     session_id INT NOT NULL REFERENCES sessions(id),
     name TEXT NOT NULL,
     dob TEXT NOT NULL,               -- YYYY-MM-DD
     mobile TEXT NOT NULL,
     email TEXT,
     area TEXT NOT NULL,
     area_other TEXT,
     gender TEXT,                     -- Yuvak | Yuvati
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (session_id, mobile))`,
  `CREATE INDEX IF NOT EXISTS registrations_mobile_idx ON registrations (mobile)`,
  `CREATE TABLE IF NOT EXISTS checkins (
     registration_id TEXT PRIMARY KEY REFERENCES registrations(id) ON DELETE CASCADE,
     session_id INT NOT NULL,
     scanner_id INT REFERENCES users(id),
     method TEXT NOT NULL,
     checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS checkins_session_idx ON checkins (session_id)`,
  `CREATE TABLE IF NOT EXISTS scans (
     id BIGSERIAL PRIMARY KEY,
     scanner_id INT REFERENCES users(id),
     session_id INT,
     registration_id TEXT,
     raw TEXT,
     result TEXT NOT NULL,            -- success | duplicate | wrong_session | invalid
     method TEXT NOT NULL,            -- qr | manual
     scanned_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS scans_session_idx ON scans (session_id)`,
  `CREATE INDEX IF NOT EXISTS scans_scanner_idx ON scans (scanner_id)`,
  `CREATE TABLE IF NOT EXISTS audit_log (
     id BIGSERIAL PRIMARY KEY,
     type TEXT NOT NULL,
     detail TEXT NOT NULL,
     username TEXT,
     at TIMESTAMPTZ NOT NULL DEFAULT now())`,
];

export const adminUsername = () => (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
export const adminPasswordFromEnv = () => (process.env.ADMIN_PASSWORD || '').trim();

export const DEFAULT_SITE = {
  venueName: 'BAPS Swaminarayan Sanskardham, Isanpur',
  address: 'Samrat Nagar, Narol - Naroda Rd, Ghodasar, Ahmedabad, Gujarat 382443',
  mapUrl: 'https://maps.app.goo.gl/KHcDyyW5qJBy7sYc6',
  mapPin: '22.97671, 72.60511', // 'lat, lng' for an exact pin on the embedded map (plus code XJG4+M2Q); address is used when empty
};

// Upgrades for databases created by earlier versions (one check query per cold start).
async function upgrade() {
  const c = await one(`SELECT
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'registrations' AND column_name = 'gender') AS gender,
      EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sessions' AND column_name = 'kind') AS kind,
      to_regclass('public.settings') IS NOT NULL AS settings`);
  if (!c.gender) await q('ALTER TABLE registrations ADD COLUMN IF NOT EXISTS gender TEXT');
  if (!c.kind) {
    // Events: 'registration' = register + QR check-in, 'open' = open for all, shown on the home page only.
    await q(`ALTER TABLE sessions
               ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'registration',
               ADD COLUMN IF NOT EXISTS description TEXT,
               ADD COLUMN IF NOT EXISTS show_on_home BOOLEAN NOT NULL DEFAULT TRUE,
               ADD COLUMN IF NOT EXISTS banner TEXT,
               ADD COLUMN IF NOT EXISTS banner_v INT NOT NULL DEFAULT 0`);
  }
  if (!c.settings) {
    await q('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value JSONB NOT NULL)');
    await q(`INSERT INTO settings (key, value) VALUES ('site', $1::jsonb) ON CONFLICT DO NOTHING`, [JSON.stringify(DEFAULT_SITE)]);
  }
  // Venue saved with the first map link: switch to the corrected link and pin (leaves admin-edited values alone).
  await q(`UPDATE settings SET value = value || jsonb_build_object('mapUrl', $1::text, 'mapPin', $2::text)
            WHERE key = 'site' AND value->>'mapUrl' = 'https://share.google/9pyqHTrorbVLCasdv'`, [DEFAULT_SITE.mapUrl, DEFAULT_SITE.mapPin]);
}

let ready = null;

export function ensureSchema() {
  if (!ready) ready = init().catch((e) => { ready = null; throw e; });
  return ready;
}

async function init() {
  const t = await one(`SELECT to_regclass('public.audit_log') IS NOT NULL AS ok`);
  if (!t.ok) for (const s of STATEMENTS) await q(s);
  await upgrade();

  const username = adminUsername();
  let password = adminPasswordFromEnv();
  const isDev = !process.env.VERCEL;
  if (!password && isDev) password = 'admin123';

  if (password) {
    // ADMIN_PASSWORD is the source of truth for the main admin: create it, or reset it if it differs.
    const admin = await one('SELECT id, password_hash, active, role FROM users WHERE username = $1', [username]);
    if (!admin) {
      await q(`INSERT INTO users (name, username, password_hash, role) VALUES ('Administrator', $1, $2, 'admin')
               ON CONFLICT (username) DO NOTHING`, [username, hashPassword(password)]);
    } else if (!admin.active || admin.role !== 'admin' || !verifyPassword(password, admin.password_hash)) {
      await q(`UPDATE users SET password_hash = $2, active = TRUE, role = 'admin' WHERE id = $1`,
        [admin.id, hashPassword(password)]);
      await q(`INSERT INTO audit_log (type, detail, username) VALUES ('user', $1, 'system')`,
        [`Admin ${username} reset from ADMIN_PASSWORD setting`]);
    }
  } else {
    const { n } = await one(`SELECT count(*)::int AS n FROM users WHERE role = 'admin' AND active`);
    if (n === 0) throw new Error('Set the ADMIN_PASSWORD environment variable for the first admin login');
  }

  if (isDev) {
    await q(`INSERT INTO users (name, username, password_hash, role) VALUES ('Gate Scanner 1', 'scanner1', $1, 'scanner')
             ON CONFLICT (username) DO NOTHING`, [hashPassword('scan123')]);
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TZ || 'Asia/Kolkata' }).format(new Date());
  await q(`INSERT INTO sessions (title, date, start_time, end_time, venue, notes)
           SELECT 'Study Circle', $1, '17:00', '20:00', 'Mandir Sabha Hall, Isanpur',
                  'Please carry this QR pass. Gates open 30 minutes early.'
           WHERE NOT EXISTS (SELECT 1 FROM sessions)`, [today]);
}
