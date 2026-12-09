// Creates tables on first use and seeds the first admin. Runs once per server instance (cold start).
import { q, one } from './db.js';
import { hashPassword } from './auth.js';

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

let ready = null;

export function ensureSchema() {
  if (!ready) ready = init().catch((e) => { ready = null; throw e; });
  return ready;
}

async function init() {
  const t = await one(`SELECT to_regclass('public.audit_log') IS NOT NULL AS ok`);
  if (!t.ok) for (const s of STATEMENTS) await q(s);

  const { n } = await one('SELECT count(*)::int AS n FROM users');
  if (n > 0) return;

  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    if (process.env.VERCEL) throw new Error('Set the ADMIN_PASSWORD environment variable for the first admin login');
    password = 'admin123';
  }
  await q(`INSERT INTO users (name, username, password_hash, role) VALUES ('Administrator', $1, $2, 'admin')
           ON CONFLICT (username) DO NOTHING`, [username, hashPassword(password)]);
  if (!process.env.VERCEL) {
    await q(`INSERT INTO users (name, username, password_hash, role) VALUES ('Gate Scanner 1', 'scanner1', $1, 'scanner')
             ON CONFLICT (username) DO NOTHING`, [hashPassword('scan123')]);
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TZ || 'Asia/Kolkata' }).format(new Date());
  await q(`INSERT INTO sessions (title, date, start_time, end_time, venue, notes)
           SELECT 'Study Circle', $1, '17:00', '20:00', 'Mandir Sabha Hall, Isanpur',
                  'Please carry this QR pass. Gates open 30 minutes early.'
           WHERE NOT EXISTS (SELECT 1 FROM sessions)`, [today]);
}
