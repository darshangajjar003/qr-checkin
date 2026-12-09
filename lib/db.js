// Database access. Production: Neon serverless Postgres over HTTP (no connection pool to exhaust,
// so it scales with Vercel functions). Local dev: dev.js injects an in-process PGlite instance.
import { neon } from '@neondatabase/serverless';

let run;
function client() {
  if (globalThis.__DEV_SQL) return globalThis.__DEV_SQL;
  if (!run) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    const sql = neon(url);
    run = (text, params) => sql.query(text, params);
  }
  return run;
}

/** Run a query, return rows. */
export const q = (text, params = []) => client()(text, params);
/** Run a query, return first row or null. */
export const one = async (text, params = []) => (await q(text, params))[0] || null;
