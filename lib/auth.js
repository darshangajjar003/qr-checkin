// Password hashing (scrypt) and signed login tokens (HMAC-SHA256). No external dependencies.
import crypto from 'node:crypto';

function secret() {
  const s = process.env.AUTH_SECRET;
  if (s) return s;
  if (process.env.VERCEL) throw new Error('AUTH_SECRET environment variable is not set');
  return 'dev-only-secret-do-not-use-in-production';
}

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 32);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw, stored) {
  try {
    const [, salt, hash] = stored.split('$');
    const expected = Buffer.from(hash, 'base64');
    const actual = crypto.scryptSync(pw, Buffer.from(salt, 'base64'), expected.length);
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

const sign = (body) => crypto.createHmac('sha256', secret()).update(body).digest('base64url');

export function signToken(payload, hours = 14) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + hours * 3600e3 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = sign(body);
  if (!sig || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}
