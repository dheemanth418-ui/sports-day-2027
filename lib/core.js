// Server-side save API shared by the Vercel functions (api/*.js) and the
// offline server (serve.mjs). Every change the auctioneer makes is written
// here, so refreshing, closing the browser or switching laptops loses nothing.
//
//   GET  /api/state   → { state, needsSetup, storage }        (anyone)
//   PUT  /api/state   → save { state, base }                   (admin token)
//   POST /api/login   → { token } for the admin password
//   POST /api/setup   → create the admin password (first time only)
//   GET  /api/photos  → { photos: { playerId: dataURL }, rev } (anyone)
//   PUT  /api/photos  → { set: { playerId: dataURL | null } }  (admin token)
//
// Admin password: the ADMIN_PASSWORD environment variable if set, otherwise
// created once from the app and stored (scrypt-hashed) next to the data.

import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, unlink, rename } from 'node:fs/promises';
import { join } from 'node:path';

const STATE = 'sd2027:state';
const HISTORY = 'sd2027:history';
const ADMIN = 'sd2027:admin';
const PHOTOS = 'sd2027:photos';         // kept apart from the state so the 2.5s poll stays small
const PHOTOS_REV = 'sd2027:photos-rev';
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const PHOTO_MAX = 200000; // characters per photo (the app sends ~20 KB JPEGs)
const KEEP_HISTORY = 200;

// ── Storage adapters ────────────────────────────────
export function redisStorage() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const cmd = async (...args) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    const j = await r.json();
    if (j.error) throw new Error(`Redis: ${j.error}`);
    return j.result;
  };
  return {
    kind: 'redis',
    get: (k) => cmd('GET', k),
    set: (k, v) => cmd('SET', k, v),
    async pushHistory(v) {
      await cmd('LPUSH', HISTORY, v);
      await cmd('LTRIM', HISTORY, 0, KEEP_HISTORY - 1);
    },
  };
}

// Postgres (e.g. Prisma Postgres / Neon connected in Vercel → Storage).
let pgReady;
export async function postgresStorage() {
  const raw = [process.env.POSTGRES_URL, process.env.DATABASE_URL]
    .find((u) => u && /^postgres(ql)?:\/\//.test(u));
  if (!raw) return null;
  if (!pgReady) {
    pgReady = (async () => {
      const { default: pg } = await import('pg');
      const url = new URL(raw);
      const local = /^(localhost|127\.0\.0\.1)$/.test(url.hostname) || url.searchParams.get('sslmode') === 'disable';
      url.searchParams.delete('sslmode'); // TLS is configured below
      const pool = new pg.Pool({ connectionString: url.toString(), max: 3, ssl: local ? false : { rejectUnauthorized: false } });
      await pool.query(`
        create table if not exists sd2027_kv (k text primary key, v text not null, updated_at timestamptz not null default now());
        create table if not exists sd2027_history (id bigserial primary key, v text not null, saved_at timestamptz not null default now());`);
      return pool;
    })().catch((e) => { pgReady = null; throw e; });
  }
  const pool = await pgReady;
  return {
    kind: 'postgres',
    async get(k) {
      const r = await pool.query('select v from sd2027_kv where k = $1', [k]);
      return r.rows[0]?.v ?? null;
    },
    async set(k, v) {
      await pool.query(
        'insert into sd2027_kv (k, v) values ($1, $2) on conflict (k) do update set v = excluded.v, updated_at = now()',
        [k, v],
      );
    },
    async pushHistory(v) {
      await pool.query('insert into sd2027_history (v) values ($1)', [v]);
      await pool.query(
        'delete from sd2027_history where id <= (select id from sd2027_history order by id desc offset $1 limit 1)',
        [KEEP_HISTORY],
      );
    },
  };
}

export function fileStorage(dir) {
  const file = (k) => join(dir, `${k.replace(/[^a-z0-9]+/gi, '_')}.json`);
  return {
    kind: 'file',
    async get(k) {
      try { return await readFile(file(k), 'utf8'); } catch { return null; }
    },
    async set(k, v) {
      await mkdir(dir, { recursive: true });
      const tmp = `${file(k)}.tmp`;
      await writeFile(tmp, v);
      await rename(tmp, file(k)); // atomic: never a half-written file
    },
    async pushHistory(v) {
      const hd = join(dir, 'history');
      await mkdir(hd, { recursive: true });
      await writeFile(join(hd, `${Date.now()}.json`), v);
      const files = (await readdir(hd)).sort();
      await Promise.all(files.slice(0, -KEEP_HISTORY).map((f) => unlink(join(hd, f)).catch(() => {})));
    },
  };
}

// ── Admin password ──────────────────────────────────
const hashPassword = (pw) => {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(String(pw), salt, 32).toString('hex')}`;
};
const checkPassword = (pw, stored) => {
  const [salt, hex] = String(stored).split(':');
  if (!salt || !hex) return false;
  const a = Buffer.from(hex, 'hex');
  const b = scryptSync(String(pw ?? ''), salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
};
const sameText = (a, b) => {
  const x = createHash('sha256').update(String(a ?? '')).digest();
  const y = createHash('sha256').update(String(b ?? '')).digest();
  return timingSafeEqual(x, y);
};
const tokenFor = (secret) => createHash('sha256').update(`sd2027-admin-token:${secret}`).digest('hex');

// ── Request handler ─────────────────────────────────
export async function handle({ method, route, body, headers }, store) {
  if (!store) {
    return { status: 503, json: { error: 'Storage is not connected. In Vercel: Storage → connect a Postgres or Upstash Redis database to this project, then redeploy.' } };
  }
  const envPassword = process.env.ADMIN_PASSWORD || '';
  const stored = envPassword ? null : await store.get(ADMIN);
  const secret = envPassword || stored;
  const needsSetup = !secret;
  const isAdmin = () => !!secret && sameText(headers['x-admin-token'], tokenFor(secret));

  if (route === 'state' && method === 'GET') {
    const raw = await store.get(STATE);
    const photosRev = Number(await store.get(PHOTOS_REV)) || 0;
    return { status: 200, json: { state: raw ? JSON.parse(raw) : null, needsSetup, storage: store.kind, photosRev } };
  }

  if (route === 'state' && method === 'PUT') {
    if (!isAdmin()) return { status: 401, json: { error: 'Signed out: please sign in again as admin' } };
    const next = body?.state;
    if (!next || !Array.isArray(next.players) || !Array.isArray(next.teams)) {
      return { status: 400, json: { error: 'Invalid data' } };
    }
    const raw = await store.get(STATE);
    const current = raw ? JSON.parse(raw) : null;
    // Refuse to overwrite newer data (e.g. from a second, out-of-date tab).
    if (current && (current.updatedAt || 0) !== (body.base || 0)) {
      return { status: 409, json: { error: 'Data changed elsewhere', state: current } };
    }
    const text = JSON.stringify(next);
    await store.set(STATE, text);
    await store.pushHistory(text);
    return { status: 200, json: { ok: true, updatedAt: next.updatedAt } };
  }

  if (route === 'photos' && method === 'GET') {
    const raw = await store.get(PHOTOS);
    return { status: 200, json: { photos: raw ? JSON.parse(raw) : {}, rev: Number(await store.get(PHOTOS_REV)) || 0 } };
  }

  if (route === 'photos' && method === 'PUT') {
    if (!isAdmin()) return { status: 401, json: { error: 'Signed out: please sign in again as admin' } };
    const set = body?.set;
    if (!set || typeof set !== 'object' || Array.isArray(set)) return { status: 400, json: { error: 'Invalid photos' } };
    const raw = await store.get(PHOTOS);
    const photos = raw ? JSON.parse(raw) : {};
    for (const [id, url] of Object.entries(set)) {
      if (!/^[\w-]{1,40}$/.test(id)) return { status: 400, json: { error: 'Invalid player id' } };
      if (url === null) { delete photos[id]; continue; }
      if (typeof url !== 'string' || url.length > PHOTO_MAX || !PHOTO_RE.test(url)) {
        return { status: 400, json: { error: 'The photo must be a JPEG, PNG or WebP image under 150 KB' } };
      }
      photos[id] = url;
    }
    if (Object.keys(photos).length > 400) return { status: 400, json: { error: 'Too many photos' } };
    const rev = Date.now();
    await store.set(PHOTOS, JSON.stringify(photos));
    await store.set(PHOTOS_REV, String(rev));
    return { status: 200, json: { ok: true, rev } };
  }

  if (route === 'login' && method === 'POST') {
    if (needsSetup) return { status: 409, json: { error: 'Create the admin password first' } };
    const ok = envPassword ? sameText(body?.password, envPassword) : checkPassword(body?.password, stored);
    if (!ok) return { status: 401, json: { error: 'Wrong password' } };
    return { status: 200, json: { token: tokenFor(secret) } };
  }

  if (route === 'setup' && method === 'POST') {
    if (!needsSetup) return { status: 409, json: { error: 'The admin password already exists. Please sign in.' } };
    const pw = String(body?.password || '');
    if (pw.length < 6) return { status: 400, json: { error: 'Use at least 6 characters' } };
    const hashed = hashPassword(pw);
    await store.set(ADMIN, hashed);
    return { status: 200, json: { token: tokenFor(hashed) } };
  }

  return { status: 404, json: { error: 'Not found' } };
}

// Wraps handle() as a Vercel serverless function.
export const vercelHandler = (route) => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    let body = req.body;
    if (typeof body === 'string') body = body ? JSON.parse(body) : {};
    const storage = redisStorage() || (await postgresStorage());
    const r = await handle({ method: req.method, route, body: body || {}, headers: req.headers }, storage);
    res.status(r.status).json(r.json);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: `Server error: ${e.message}` });
  }
};
