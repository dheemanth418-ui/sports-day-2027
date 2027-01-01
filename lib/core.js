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
//   GET  /api/forms   → { links, emails, dobs, profiles }      (admin token)
//   PUT  /api/forms   → { ensure: [playerId], emails: { playerId: email }, dobs: { playerId: 'DD-MM-YYYY' | '' },
//                         clearAnswers: true }                 (admin token)
//   POST /api/score   → live scoring: { pin } signs a scorer in → { token, game };
//                       { token | admin token, matchId, op, … } applies one scorer action (js/scoring.js) → { state }
//   GET  /api/scorers → { pins: { Chess, Carrom, Badminton, Cricket, All } }   (admin token)
//   PUT  /api/scorers → save the scorer PINs                                 (admin token)
//   POST /api/form    → a player's own form: { token } loads it, { token, answers } saves it
//                       common link: { list: true } → names; { pick: playerId, dob } → { token }
//                       private e-mail link: { token, dob } (the date of birth is asked first)
//
// Player form links, e-mail addresses and dates of birth are admin-only (sd2027:forms,
// sd2027:dobs). The date of birth is the player's password for opening their form.
// The answers (sd2027:profiles) are public, like the photos, and shown on the auction screens.
//
// Admin password: the ADMIN_PASSWORD environment variable if set, otherwise
// created once from the app and stored (scrypt-hashed) next to the data.

import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, unlink, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { scoreOp, SCORE_GAMES } from '../js/scoring.js';

const STATE = 'sd2027:state';
const HISTORY = 'sd2027:history';
const ADMIN = 'sd2027:admin';
const PHOTOS = 'sd2027:photos';         // kept apart from the state so the 2.5s poll stays small
const PHOTOS_REV = 'sd2027:photos-rev';
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const PHOTO_MAX = 200000; // characters per photo (the app sends ~20 KB JPEGs)
const FORMS = 'sd2027:forms';
const PROFILES = 'sd2027:profiles';
const SELF_EMAILS = 'sd2027:form-emails'; // e-mails players typed on the common form (one key per player, so no lost writes)
const DOBS = 'sd2027:dobs';             // { playerId: 'YYYY-MM-DD' }: the password for each player's form (admin-only)
const DOB_FAILS = 'sd2027:dob-fails';   // { playerId: { n, until } }: wrong dates of birth, to stop guessing
const DOB_TRIES = 5;                    // wrong tries before the form is locked for a while
const DOB_LOCK_MS = 15 * 60 * 1000;
const SCORERS = 'sd2027:scorers';       // { pins: { Chess: '1234', …, All: '…' } }: scorer PINs (admin-only)
const PIN_FAILS = 'sd2027:pin-fails';   // { ip: { n, until } }: wrong scorer PINs, to stop guessing
const PIN_TRIES = 8;
const PIN_LOCK_MS = 15 * 60 * 1000;
const PIN_GAMES = [...SCORE_GAMES, 'All'];

// A date of birth typed as DD-MM-YYYY (also DD/MM/YYYY, DD.MM.YYYY, DDMMYYYY or YYYY-MM-DD) → 'YYYY-MM-DD', or '' if not a real date.
export function parseDob(v) {
  const s = String(v ?? '').trim();
  let m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/.exec(s) || /^(\d{2})(\d{2})(\d{4})$/.exec(s);
  let d, mo, y;
  if (m) [, d, mo, y] = m;
  else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [, y, mo, d] = m;
  else return '';
  const dt = new Date(Date.UTC(+y, +mo - 1, +d));
  if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== +mo - 1 || dt.getUTCDate() !== +d) return '';
  if (+y < 1930 || dt > new Date()) return '';
  return dt.toISOString().slice(0, 10);
}
export const FORM_GAMES = ['Chess', 'Carrom', 'Badminton', 'Cricket'];
export const LEVELS = ['Beginner', 'Intermediate', 'Pro'];
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const readJson = async (store, k, fallback) => { const raw = await store.get(k); return raw ? JSON.parse(raw) : fallback; };
const bumpRev = async (store) => { const rev = Date.now(); await store.set(PHOTOS_REV, String(rev)); return rev; };

// A player's answers: every field except achievements and the jersey is required (the photo is checked separately).
export function cleanAnswers(a) {
  const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const name = text(a?.name, 80);
  if (!name) return { error: 'Please enter your name' };
  const levels = {};
  for (const g of FORM_GAMES) {
    const l = a?.levels?.[g];
    if (!LEVELS.includes(l)) return { error: `Please choose your level in ${g}` };
    levels[g] = l;
  }
  // Favourite sports: one or more (older forms sent a single `favourite`).
  const picked = Array.isArray(a?.favourites) ? a.favourites : a?.favourite ? [a.favourite] : [];
  const favourites = FORM_GAMES.filter((g) => picked.includes(g));
  if (!favourites.length) return { error: 'Please choose your favourite sport (one or more)' };
  const favourite = favourites[0];
  const achievements = String(a?.achievements ?? '').trim().slice(0, 600); // optional
  // Jersey name and number are collected after the auction: optional for now, but checked if given.
  const out = { name, levels, favourite, favourites, achievements };
  const jerseyName = text(a?.jerseyName, 15).toUpperCase();
  if (jerseyName) {
    if (!/^[A-Z0-9 .'-]+$/.test(jerseyName)) return { error: 'Jersey name: use only letters, numbers, spaces, dots and hyphens' };
    out.jerseyName = jerseyName;
  }
  const jn = String(a?.jerseyNumber ?? '').trim();
  if (jn) {
    if (!/^\d{1,2}$/.test(jn)) return { error: 'Please enter a jersey number from 0 to 99' };
    out.jerseyNumber = String(Number(jn));
  }
  return { answers: out };
}
const KEEP_HISTORY = 200;

// ── Storage adapters ────────────────────────────────
// patch(key, changes): merge { id: value | null } into the JSON object stored at
// key, so two players sending their forms at the same moment never undo each other.
const mergeObject = (raw, changes) => {
  const obj = raw ? JSON.parse(raw) : {};
  for (const [id, v] of Object.entries(changes)) { if (v === null) delete obj[id]; else obj[id] = v; }
  return JSON.stringify(obj);
};
let fileQueue = Promise.resolve();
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
    getMany: (keys) => cmd('MGET', ...keys),
    set: (k, v) => cmd('SET', k, v),
    async patch(k, changes) { await cmd('SET', k, mergeObject(await cmd('GET', k), changes)); },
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
    async getMany(keys) { // one query instead of one per key
      const r = await pool.query('select k, v from sd2027_kv where k = any($1::text[])', [keys]);
      const m = Object.fromEntries(r.rows.map((x) => [x.k, x.v]));
      return keys.map((k) => m[k] ?? null);
    },
    async set(k, v) {
      await pool.query(
        'insert into sd2027_kv (k, v) values ($1, $2) on conflict (k) do update set v = excluded.v, updated_at = now()',
        [k, v],
      );
    },
    // Save only if nobody else saved since `base` (one statement, so two saves at once can't both win).
    async setIfVersion(k, v, base) {
      const r = await pool.query(
        `update sd2027_kv set v = $2, updated_at = now() where k = $1 and coalesce((v::jsonb->>'updatedAt')::numeric, 0) = $3`,
        [k, v, base || 0],
      );
      return r.rowCount === 1;
    },
    async patch(k, changes) { // one atomic statement in the database
      const add = {};
      const remove = [];
      for (const [id, v] of Object.entries(changes)) { if (v === null) remove.push(id); else add[id] = v; }
      await pool.query(
        `insert into sd2027_kv (k, v) values ($1, $2::jsonb::text)
         on conflict (k) do update set v = ((sd2027_kv.v::jsonb - $3::text[]) || $2::jsonb)::text, updated_at = now()`,
        [k, JSON.stringify(add), remove],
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
    patch(k, changes) { // one writer at a time in this process
      const job = fileQueue.then(async () => this.set(k, mergeObject(await this.get(k), changes)));
      fileQueue = job.catch(() => {});
      return job;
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
const formSig = (secret, id) => createHash('sha256').update(`sd2027-form:${secret}:${id}`).digest('base64url').slice(0, 32);
const scorerSig = (secret, game, pin) => createHash('sha256').update(`sd2027-scorer:${secret}:${game}:${pin}`).digest('base64url').slice(0, 24);
const tokenFor = (secret) => createHash('sha256').update(`sd2027-admin-token:${secret}`).digest('hex');

// ── Request handler ─────────────────────────────────
export async function handle({ method, route, body, headers }, store) {
  if (!store) {
    return { status: 503, json: { error: 'Storage is not connected. In Vercel: Storage → connect a Postgres or Upstash Redis database to this project, then redeploy.' } };
  }
  const envPassword = process.env.ADMIN_PASSWORD || '';
  // The public screens poll this many times a minute: read everything in one go.
  if (route === 'state' && method === 'GET') {
    const keys = envPassword ? [STATE, PHOTOS_REV] : [STATE, PHOTOS_REV, ADMIN];
    const [raw, rev, admin] = store.getMany ? await store.getMany(keys) : await Promise.all(keys.map((k) => store.get(k)));
    const state = raw ? JSON.parse(raw) : null;
    // One-time change (Jan 2027): badminton matches have no start times (3 courts run side by side).
    if (state && !state.migrated?.badmintonNoTime) {
      const base = state.updatedAt || 0;
      for (const m of state.matches || []) if (m.game === 'Badminton') m.time = '';
      state.migrated = { ...(state.migrated || {}), badmintonNoTime: true };
      state.updatedAt = Math.max(Date.now(), base + 1);
      const text = JSON.stringify(state);
      const saved = store.setIfVersion ? await store.setIfVersion(STATE, text, base) : (await store.set(STATE, text), true);
      if (saved) await store.pushHistory(text);
    }
    // Shared by every viewer through Vercel's CDN: a few seconds while a player
    // is on the block, longer otherwise. The admin asks with ?fresh and skips it.
    const live = state?.auction?.status === 'live' || (state?.matches || []).some((m) => m.status === 'live');
    return {
      status: 200,
      // While bidding: at most ~1 database read a second however many people watch,
      // never more than a second or two behind. Otherwise 15 s, to save reads.
      // Once the auction has started every screen must follow the auctioneer within a second or two.
      cache: live || (state?.auction?.status && state.auction.status !== 'idle') ? 'public, max-age=0, s-maxage=1' : 'public, max-age=0, s-maxage=3',
      json: { state, needsSetup: !(envPassword || admin), storage: store.kind, photosRev: Number(rev) || 0 },
    };
  }
  const stored = envPassword ? null : await store.get(ADMIN);
  const secret = envPassword || stored;
  const needsSetup = !secret;
  const isAdmin = () => !!secret && sameText(headers['x-admin-token'], tokenFor(secret));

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
    if (current && store.setIfVersion) {
      if (!(await store.setIfVersion(STATE, text, body.base || 0))) {
        return { status: 409, json: { error: 'Data changed elsewhere', state: JSON.parse(await store.get(STATE)) } };
      }
    } else await store.set(STATE, text);
    await store.pushHistory(text);
    return { status: 200, json: { ok: true, updatedAt: next.updatedAt } };
  }

  if (route === 'photos' && method === 'GET') {
    const [raw, prof, rev] = store.getMany ? await store.getMany([PHOTOS, PROFILES, PHOTOS_REV]) : await Promise.all([PHOTOS, PROFILES, PHOTOS_REV].map((k) => store.get(k)));
    let profiles = {};
    try { profiles = prof ? JSON.parse(prof) : {}; } catch { /* keep empty */ }
    return {
      status: 200,
      // The URL carries the revision (?rev=N), so the CDN can keep it a long time.
      cache: 'public, max-age=0, s-maxage=86400',
      json: { photos: raw ? JSON.parse(raw) : {}, profiles, rev: Number(rev) || 0 },
    };
  }

  if (route === 'photos' && method === 'PUT') {
    if (!isAdmin()) return { status: 401, json: { error: 'Signed out: please sign in again as admin' } };
    const set = body?.set || {};
    if (typeof set !== 'object' || Array.isArray(set)) return { status: 400, json: { error: 'Invalid photos' } };
    // A backup restore may also bring the players' form answers back.
    const profiles = body?.profiles;
    if (profiles !== undefined) {
      if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles) || JSON.stringify(profiles).length > 600000
        || Object.keys(profiles).some((id) => !/^[\w-]{1,40}$/.test(id))) return { status: 400, json: { error: 'Invalid form answers in the backup' } };
    }
    if (Object.keys(set).length > 100) return { status: 400, json: { error: 'Too many photos at once' } };
    for (const [id, url] of Object.entries(set)) {
      if (!/^[\w-]{1,40}$/.test(id)) return { status: 400, json: { error: 'Invalid player id' } };
      if (url !== null && (typeof url !== 'string' || url.length > PHOTO_MAX || !PHOTO_RE.test(url))) {
        return { status: 400, json: { error: 'The photo must be a JPEG, PNG or WebP image under 150 KB' } };
      }
    }
    if (Object.keys(set).length) await store.patch(PHOTOS, set);
    if (profiles) await store.patch(PROFILES, profiles);
    return { status: 200, json: { ok: true, rev: await bumpRev(store) } };
  }

  if (route === 'forms' && (method === 'GET' || method === 'PUT')) {
    if (!isAdmin()) return { status: 401, json: { error: 'Signed out: please sign in again as admin' } };
    const forms = await readJson(store, FORMS, { links: {}, emails: {} });
    if (method === 'PUT') {
      const state = await readJson(store, STATE, null);
      const ids = new Set((state?.players || []).map((p) => p.id));
      for (const id of Array.isArray(body?.ensure) ? body.ensure : []) {
        if (ids.has(id) && !forms.links[id]) forms.links[id] = randomBytes(18).toString('base64url');
      }
      for (const [id, email] of Object.entries(body?.emails || {})) {
        if (!ids.has(id)) continue;
        const e = String(email || '').trim();
        if (!e) { delete forms.emails[id]; continue; }
        if (!EMAIL_RE.test(e) || e.length > 120) return { status: 400, json: { error: `Not an e-mail address: ${e}` } };
        forms.emails[id] = e;
      }
      const dobChanges = {};
      for (const [id, dob] of Object.entries(body?.dobs || {})) {
        if (!ids.has(id)) continue;
        const raw = String(dob || '').trim();
        if (!raw) { dobChanges[id] = null; continue; }
        const iso = parseDob(raw);
        if (!iso) return { status: 400, json: { error: `Not a date of birth: ${raw} (use DD-MM-YYYY)` } };
        dobChanges[id] = iso;
      }
      await store.set(FORMS, JSON.stringify(forms));
      if (Object.keys(dobChanges).length) {
        await store.patch(DOBS, dobChanges);
        await store.patch(DOB_FAILS, Object.fromEntries(Object.keys(dobChanges).map((id) => [id, null])));
      }
      if (body?.clearAnswers === true) { // remove every sent form: answers, the photos sent with them, typed e-mails
        const sent = Object.keys(await readJson(store, PROFILES, {}));
        await store.set(PROFILES, '{}');
        await store.set(SELF_EMAILS, '{}');
        if (sent.length) await store.patch(PHOTOS, Object.fromEntries(sent.map((id) => [id, null])));
        await bumpRev(store);
      }
    }
    const selfEmails = await readJson(store, SELF_EMAILS, {});
    return { status: 200, json: { ...forms, emails: { ...selfEmails, ...forms.emails }, dobs: await readJson(store, DOBS, {}), profiles: await readJson(store, PROFILES, {}) } };
  }

  if (route === 'form' && method === 'POST') {
    const token = String(body?.token || '');
    const forms = await readJson(store, FORMS, { links: {}, emails: {} });
    const players = (await readJson(store, STATE, null))?.players || [];
    const dobs = await readJson(store, DOBS, {});
    // The player's date of birth is the password for their form. After DOB_TRIES wrong dates the
    // form is locked for DOB_LOCK_MS, so nobody can try every date until one works.
    const checkDob = async (p) => {
      if (!dobs[p.id]) return { status: 403, json: { error: `The form for ${p.name} is not open yet. Please ask the Sports Day team.` } };
      const fail = (await readJson(store, DOB_FAILS, {}))[p.id];
      if (fail?.until > Date.now()) {
        return { status: 429, json: { needDob: true, error: `Too many wrong dates of birth. Please try again in ${Math.ceil((fail.until - Date.now()) / 60000)} minutes, or ask the Sports Day team.` } };
      }
      if (body?.dob && parseDob(body.dob) === dobs[p.id]) {
        if (fail) await store.patch(DOB_FAILS, { [p.id]: null });
        return null;
      }
      if (!body?.dob) return { status: 401, json: { needDob: true, error: 'Please enter your date of birth' } };
      const n = (fail?.until ? 0 : fail?.n || 0) + 1;
      await store.patch(DOB_FAILS, { [p.id]: n >= DOB_TRIES ? { n, until: Date.now() + DOB_LOCK_MS } : { n } });
      return { status: 401, json: { needDob: true, error: n >= DOB_TRIES ? `Too many wrong dates of birth. Please try again in ${DOB_LOCK_MS / 60000} minutes, or ask the Sports Day team.` : 'That date of birth does not match. Please check it (DD-MM-YYYY) and try again.' } };
    };
    // Common link for everyone: the player picks their name and types their date of birth. The code
    // they get is tied to that date, so it stops working if the admin changes the date of birth.
    if (body?.list) {
      return { status: 200, json: { players: players.map((p) => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)) } };
    }
    if (body?.pick !== undefined) {
      const me = players.find((p) => p.id === body.pick);
      if (!me || !secret) return { status: 404, json: { error: 'Please choose your name from the list' } };
      const bad = await checkDob(me);
      if (bad) return bad;
      return { status: 200, json: { token: `c.${me.id}.${formSig(secret, `${me.id}:${dobs[me.id]}`)}` } };
    }
    const signed = /^c\.([\w-]{1,40})\.([\w-]{32})$/.exec(token);
    const id = signed ? (secret && dobs[signed[1]] && sameText(signed[2], formSig(secret, `${signed[1]}:${dobs[signed[1]]}`)) ? signed[1] : null)
      : token.length >= 20 ? Object.keys(forms.links).find((k) => sameText(forms.links[k], token)) : null;
    const player = id && players.find((p) => p.id === id);
    if (!player) {
      return { status: 404, json: { error: signed ? 'Please open the form again and enter your date of birth.' : 'This form link is not valid. Please ask the Sports Day team for a new one.' } };
    }
    if (!signed) { // a private e-mail link still needs the date of birth
      const bad = await checkDob(player);
      if (bad) return { ...bad, json: { ...bad.json, name: player.name } };
    }
    const profiles = await readJson(store, PROFILES, {});
    const photos = await readJson(store, PHOTOS, {});
    if (!body.answers) {
      return { status: 200, json: { name: player.name, profile: profiles[id] || null, photo: photos[id] || null, games: FORM_GAMES, levels: LEVELS } };
    }
    const { answers, error } = cleanAnswers(body.answers);
    if (error) return { status: 400, json: { error } };
    const photo = body.photo;
    if (photo) {
      if (typeof photo !== 'string' || photo.length > PHOTO_MAX || !PHOTO_RE.test(photo)) {
        return { status: 400, json: { error: 'The photo could not be read. Please choose a JPEG or PNG picture.' } };
      }
      await store.patch(PHOTOS, { [id]: photo });
    } else if (!photos[id]) {
      return { status: 400, json: { error: 'Please add your photo' } };
    }
    await store.patch(PROFILES, { [id]: { ...answers, at: Date.now() } });
    await bumpRev(store);
    return { status: 200, json: { ok: true } };
  }

  if (route === 'scorers') {
    if (!isAdmin()) return { status: 401, json: { error: 'Signed out: please sign in again as admin' } };
    const cur = await readJson(store, SCORERS, { pins: {} });
    if (method === 'PUT') {
      const pins = {};
      for (const g of PIN_GAMES) {
        const p = String(body?.pins?.[g] ?? '').trim();
        if (!p) continue;
        if (!/^\d{4,8}$/.test(p)) return { status: 400, json: { error: `${g} PIN: use 4 to 8 digits` } };
        pins[g] = p;
      }
      const dup = Object.values(pins).find((p, i, all) => all.indexOf(p) !== i);
      if (dup) return { status: 400, json: { error: 'Give each game its own PIN' } };
      await store.set(SCORERS, JSON.stringify({ pins }));
      return { status: 200, json: { pins } };
    }
    return { status: 200, json: cur };
  }

  if (route === 'score' && method === 'POST') {
    if (!secret) return { status: 409, json: { error: 'The admin password has not been set up yet' } };
    const { pins = {} } = await readJson(store, SCORERS, { pins: {} });
    // Signing in with a PIN. Wrong PINs are counted per connection and locked out for a while.
    if (body?.pin !== undefined) {
      const ip = String(headers['x-forwarded-for'] || headers['x-real-ip'] || 'local').split(',')[0].trim().slice(0, 60);
      const fails = await readJson(store, PIN_FAILS, {});
      const f = fails[ip];
      if (f?.until > Date.now()) return { status: 429, json: { error: `Too many wrong PINs. Try again in ${Math.ceil((f.until - Date.now()) / 60000)} minutes.` } };
      const pin = String(body.pin).trim();
      const game = PIN_GAMES.find((g) => pins[g] && sameText(pins[g], pin));
      if (!game) {
        const n = (f?.until ? 0 : f?.n || 0) + 1;
        await store.patch(PIN_FAILS, { [ip]: n >= PIN_TRIES ? { n, until: Date.now() + PIN_LOCK_MS } : { n } });
        return { status: 401, json: { error: n >= PIN_TRIES ? 'Too many wrong PINs. Try again in 15 minutes.' : 'Wrong PIN' } };
      }
      if (f) await store.patch(PIN_FAILS, { [ip]: null });
      return { status: 200, json: { token: `s.${game}.${scorerSig(secret, game, pins[game])}`, game } };
    }
    // A scorer's token is tied to the PIN: changing the PIN signs that scorer out.
    const tok = /^s\.([A-Za-z]+)\.([\w-]{24})$/.exec(String(body?.token || ''));
    const tokGame = tok && pins[tok[1]] && sameText(tok[2], scorerSig(secret, tok[1], pins[tok[1]])) ? tok[1] : null;
    if (!isAdmin() && !tokGame) return { status: 401, json: { error: 'Please sign in with your scorer PIN again', signedOut: true } };
    for (let attempt = 0; attempt < 4; attempt++) {
      const raw = await store.get(STATE);
      if (!raw) return { status: 404, json: { error: 'No data yet' } };
      const state = JSON.parse(raw);
      const m = (state.matches || []).find((k) => k.id === body?.matchId);
      if (!m) return { status: 404, json: { error: 'Match not found', state } };
      if (!isAdmin() && tokGame !== 'All' && tokGame !== m.game) return { status: 403, json: { error: `This PIN is for ${tokGame} only`, state } };
      if (!isAdmin() && ['reopen'].includes(body.op)) return { status: 403, json: { error: 'Only the admin can reopen a finished match', state } };
      if (!isAdmin() && body.op === 'reset' && m.status === 'done') return { status: 403, json: { error: 'Only the admin can reset a finished match', state } };
      const base = state.updatedAt || 0;
      let msg;
      try {
        msg = scoreOp(state, { ...body, admin: isAdmin() });
      } catch (e) {
        return { status: e.conflict ? 409 : 400, json: { error: e.message, state } };
      }
      state.updatedAt = Math.max(Date.now(), base + 1);
      const text = JSON.stringify(state);
      if (store.setIfVersion) { if (!(await store.setIfVersion(STATE, text, base))) continue; } else await store.set(STATE, text);
      if (['start', 'finish', 'reopen', 'reset'].includes(body.op)) await store.pushHistory(text);
      return { status: 200, json: { ok: true, msg, state } };
    }
    return { status: 409, json: { error: 'Busy: please tap again' } };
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
    // Only cache what is the same for everyone, and never for the admin.
    const fresh = /[?&]fresh=/.test(req.url || '');
    if (r.cache && r.status === 200 && req.method === 'GET' && !fresh) res.setHeader('Cache-Control', r.cache);
    res.status(r.status).json(r.json);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: `Server error: ${e.message}` });
  }
};
