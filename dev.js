// Local development server: serves public/ and runs the same API handler Vercel uses.
// Without DATABASE_URL it uses PGlite (Postgres compiled to WASM) stored in .data/ — no install needed.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(path.dirname(fileURLToPath(import.meta.url)));

const PORT = Number(process.env.PORT) || 5190;
const ROOT = path.resolve('public');

if (!process.env.DATABASE_URL) {
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || './.data/pglite';
  await fs.mkdir(dir, { recursive: true });
  const db = new PGlite(dir);
  globalThis.__DEV_SQL = async (text, params) => (await db.query(text, params)).rows;
  console.log('Using local PGlite database (.data/pglite). Demo logins: admin/admin123, scanner1/scan123');
}
const { default: handler } = await import('./api/index.js');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    try { req.body = raw ? JSON.parse(raw) : undefined; } catch { req.body = undefined; }
    return handler(req, res);
  }
  const file = path.resolve(ROOT, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}).listen(PORT, () => console.log(`Running at http://localhost:${PORT}`));
