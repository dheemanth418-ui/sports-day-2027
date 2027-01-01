// Storage backends. Both expose the same interface:
//   subscribe(fn) · update(mutator) · isAdmin() · login() · logout() · onAuth(fn)
// LocalStore  → this browser only (tabs on the same computer stay in sync)
// FirebaseStore → Firestore real-time document, shared with every viewer

import { FIREBASE_CONFIG, ADMIN_EMAILS } from './config.js?v=20270101a';
import { defaultState } from './auction.js?v=20270101a';
import { scoreOp } from './scoring.js?v=20270101a';

const KEY = 'sd2027_state';
const PW_KEY = 'sd2027_admin_hash';
const SESSION_KEY = 'sd2027_admin';
const SCORER_KEY = 'sd2027_scorer'; // { token, game }: a scorer signed in with a PIN on this phone
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';

function normalize(s) {
  const d = defaultState();
  if (!s || typeof s !== 'object') return d;
  return {
    ...d,
    ...s,
    settings: { ...d.settings, ...(s.settings || {}) },
    auction: { ...d.auction, ...(s.auction || {}), bids: s.auction?.bids || [] },
    players: s.players || [],
    teams: s.teams?.length ? s.teams : d.teams,
    log: s.log || [],
  };
}

const safe = (fn, fallback = null) => {
  try { return fn(); } catch { return fallback; }
};

async function sha256(text) {
  if (!crypto?.subtle) return 'plain:' + text;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sd2027:' + text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

class Emitter {
  photos = {}; // playerId → image data URL
  profiles = {}; // playerId → the player's own form answers
  subs = new Set();
  authSubs = new Set();
  subscribe(fn) { this.subs.add(fn); fn(this.state); return () => this.subs.delete(fn); }
  emit() { this.subs.forEach((f) => f(this.state)); }
  onAuth(fn) { this.authSubs.add(fn); }
  scorer() { return safe(() => JSON.parse(localStorage.getItem(SCORER_KEY))) || null; }
  scorerLogout() { safe(() => localStorage.removeItem(SCORER_KEY)); this.emitAuth(); }
  emitAuth() { this.authSubs.forEach((f) => f()); }
}

class LocalStore extends Emitter {
  mode = 'local';
  constructor() {
    super();
    this.state = this.read();
    this.photos = safe(() => JSON.parse(localStorage.getItem('sd2027_photos'))) || {};
    window.addEventListener('storage', (e) => {
      if (e.key === KEY) { this.state = this.read(); this.emit(); }
      if (e.key === PW_KEY) this.emitAuth();
    });
  }
  read() { return normalize(safe(() => JSON.parse(localStorage.getItem(KEY)))); }
  async update(mutator) {
    const draft = structuredClone(this.read());
    const result = mutator(draft);
    draft.updatedAt = Date.now();
    safe(() => localStorage.setItem(KEY, JSON.stringify(draft)));
    this.state = draft;
    this.emit();
    return result;
  }
  needsSetup() { return !safe(() => localStorage.getItem(PW_KEY)); }
  isAdmin() { return !this.needsSetup() && safe(() => sessionStorage.getItem(SESSION_KEY)) === '1'; }
  async setup(pw) {
    if (!pw || pw.length < 6) throw new Error('Use at least 6 characters');
    localStorage.setItem(PW_KEY, await sha256(pw));
    sessionStorage.setItem(SESSION_KEY, '1');
    this.emitAuth();
  }
  async login(_email, pw) {
    if ((await sha256(pw)) !== safe(() => localStorage.getItem(PW_KEY))) throw new Error('Wrong password');
    sessionStorage.setItem(SESSION_KEY, '1');
    this.emitAuth();
  }
  async logout() { safe(() => sessionStorage.removeItem(SESSION_KEY)); this.emitAuth(); }
  score(body) { return this.update((s) => scoreOp(s, { ...body, admin: this.isAdmin() })); }
  async scorerLogin() { throw new Error('Scorer PINs need the Vercel server'); }
  async scorers() { throw new Error('Scorer PINs need the Vercel server'); }
  async savePhotos(set) {
    const all = { ...(safe(() => JSON.parse(localStorage.getItem('sd2027_photos'))) || {}) };
    Object.entries(set).forEach(([id, url]) => { if (url) all[id] = url; else delete all[id]; });
    safe(() => localStorage.setItem('sd2027_photos', JSON.stringify(all)));
    this.photos = all;
    this.emit();
  }
}

// Saves every change on the server (Vercel + Redis, or serve.mjs + ./data).
// A refresh, a closed browser or a different laptop always gets the latest
// data back. The browser keeps a backup copy, and other screens poll for updates.
const TOKEN_KEY = 'sd2027_token';
const POLL_MS = 2500;
const POLL_LIVE_MS = 1000;
const POLL_ADMIN_MS = 5000;

async function api(path, options = {}) {
  // Never wait forever: a hung request must fail visibly, not look saved.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), options.timeout || 8000);
  options.signal?.addEventListener('abort', () => ctrl.abort());
  const res = await fetch(`api/${path}`, {
    cache: options.shared ? 'default' : 'no-store',
    ...options,
    signal: ctrl.signal,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  }).finally(() => clearTimeout(timer));
  let json = {};
  try { json = await res.json(); } catch { /* empty body */ }
  return { ok: res.ok, status: res.status, json };
}

class ServerStore extends Emitter {
  mode = 'server';
  syncSubs = new Set();
  queue = Promise.resolve();
  busy = false;

  async init() {
    const r = await api(this.statePath(), { timeout: 6000, shared: !this.isAdminTab() });
    if (!r.ok) throw new Error(r.json.error || `Server returned ${r.status}`);
    this.storage = r.json.storage;
    this.needs = r.json.needsSetup;
    this.token = safe(() => localStorage.getItem(TOKEN_KEY));
    this.state = normalize(r.json.state);
    this.backup();
    this.sync = 'saved';
    await this.loadPhotos(r.json.photosRev);
    // Check for updates faster while a player is on the block, so every screen hears each bid promptly.
    const tick = async () => {
      if (!document.hidden) await this.poll(); // a hidden tab doesn't need updates
      // The admin makes the changes itself and reads the database directly, so it
      // polls slowly; viewers share the CDN copy and can poll fast at no extra cost.
      const adminPage = this.isAdminTab() && location.hash.startsWith('#/admin');
      const going = (this.state?.auction?.status && this.state.auction.status !== 'idle') || (this.state?.matches || []).some((m) => m.status === 'live');
      setTimeout(tick, adminPage ? POLL_ADMIN_MS : this.isProjector() ? 500 : going ? POLL_LIVE_MS : POLL_MS);
    };
    setTimeout(tick, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.poll(); });
    // Another tab of this browser (the auctioneer) saved: show it at once, no waiting
    // for the next poll. Makes a projector tab on the auctioneer's laptop instant.
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY || !e.newValue || this.busy) return;
      const next = safe(() => JSON.parse(e.newValue));
      // newer, or the auctioneer's tab took back a change the server refused
      if (next && (next.updatedAt || 0) !== (this.state.updatedAt || 0)) { this.state = normalize(next); this.emit(); }
    });
  }

  backup() { safe(() => localStorage.setItem(KEY, JSON.stringify(this.state))); }
  onSync(fn) { this.syncSubs.add(fn); fn(this.sync); }
  setSync(s) { this.sync = s; this.syncSubs.forEach((f) => f(s)); }

  // The admin reads the database directly; everyone else shares a copy cached
  // for a few seconds by Vercel's CDN, so viewers don't each hit the database.
  isAdminTab() { return !!safe(() => localStorage.getItem(TOKEN_KEY)); }
  // The projector reads the database directly too: it must follow the auctioneer with no delay.
  isProjector() { return document.body.classList.contains('projector'); }
  statePath() { return this.isAdminTab() || this.isProjector() ? `state?fresh=${Date.now()}` : 'state'; }

  async poll() {
    if (this.busy || this.scoring) return;
    try {
      const r = await api(this.statePath(), { shared: !this.isAdminTab() && !this.isProjector() });
      if (!r.ok || this.busy || this.scoring) return;
      this.needs = r.json.needsSetup;
      if ((r.json.photosRev || 0) !== this.photosRev) await this.loadPhotos(r.json.photosRev, true);
      const remote = r.json.state;
      // A cached copy can be a few seconds old: never step back to older data.
      if (remote && (remote.updatedAt || 0) > (this.state.updatedAt || 0)) {
        this.state = normalize(remote);
        this.backup();
        this.emit();
      }
      if (this.sync === 'offline') this.setSync('saved');
    } catch {
      this.setSync('offline');
    }
  }

  update(mutator) {
    const job = this.queue.then(() => this.save(mutator));
    this.queue = job.catch(() => {});
    return job;
  }

  async save(mutator) {
    this.busy = true;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const base = this.state;
        const draft = structuredClone(base);
        let result;
        try { result = mutator(draft); } catch (e) { this.emit(); throw e; } // a rule says no: nothing is saved, the screen shows the real data
        draft.updatedAt = Math.max(Date.now(), (base.updatedAt || 0) + 1);

        // Show it straight away (also on a projector tab of this browser), then confirm with the server.
        this.state = draft;
        this.backup();
        this.emit();
        this.setSync('saving');
        let r;
        try {
          r = await api('state', {
            method: 'PUT',
            headers: { 'x-admin-token': this.token || '' },
            body: JSON.stringify({ state: draft, base: base.updatedAt || 0 }),
          });
        } catch {
          r = { ok: false, status: 0, json: {} };
        }
        if (r.ok) { this.backup(); this.setSync('saved'); return result; }

        if (r.status === 409 && r.json.state) { // newer data on the server: show it, then redo on top of it
          this.state = normalize(r.json.state);
          this.backup();
          this.emit();
          continue;
        }
        this.state = base; // not saved: undo on screen so nothing looks saved that isn't
        this.backup();
        this.emit();
        if (r.status === 401) {
          this.token = null;
          safe(() => localStorage.removeItem(TOKEN_KEY));
          this.emitAuth();
        }
        this.setSync(r.status === 0 ? 'offline' : 'error');
        throw new Error(r.status === 0
          ? 'Not saved: no internet connection. Check the connection and try again.'
          : r.json.error || 'Not saved. Please try again.');
      }
      throw new Error('Not saved: the data kept changing. Please try again.');
    } finally {
      this.busy = false;
    }
  }

  // Photos live apart from the state: fetched once, and again only when they change.
  async loadPhotos(rev = 0, notify = false) {
    this.photosRev = rev || 0;
    if (!rev) { this.photos = {}; this.profiles = {}; if (notify) this.emit(); return; }
    try {
      const r = await api(`photos?rev=${rev}`, { timeout: 15000, shared: true });
      if (r.ok) { this.photos = r.json.photos || {}; this.profiles = r.json.profiles || {}; this.photosRev = r.json.rev || rev; } else this.photosRev = -1;
    } catch { this.photosRev = -1; } // try again on the next poll
    if (notify) this.emit();
  }
  async savePhotos(set, profiles) {
    const r = await api('photos', {
      method: 'PUT', timeout: 30000,
      headers: { 'x-admin-token': this.token || '' },
      body: JSON.stringify(profiles ? { set, profiles } : { set }),
    }).catch(() => ({ ok: false, status: 0, json: {} }));
    if (!r.ok) throw new Error(r.status === 0 ? 'Photo not saved: no internet connection' : r.json.error || 'Photo not saved');
    Object.entries(set).forEach(([id, url]) => { if (url) this.photos[id] = url; else delete this.photos[id]; });
    if (profiles) this.profiles = { ...this.profiles, ...profiles };
    this.photosRev = r.json.rev;
    this.emit();
  }

  // ── Live scoring ──
  // A scorer's tap shows at once on this phone, then is sent to the server in order.
  // If the server says no, the screen goes back to the server's data.
  scoring = 0;
  scoreQueue = Promise.resolve();
  score(body) {
    // A tap means "one more" on what this phone shows now, so number it from the latest data here.
    if (['ev', 'undo'].includes(body.op)) {
      const m = (this.state.matches || []).find((x) => x.id === body.matchId);
      body = { ...body, n: m?.sheet?.ev?.length || 0 };
    }
    const draft = structuredClone(this.state);
    const msg = scoreOp(draft, { ...body, admin: this.isAdmin() }); // a rule says no: nothing is sent
    if (['ev', 'undo'].includes(body.op)) { this.state = draft; this.emit(); } // taps show at once; results wait for the server
    this.scoring++;
    const send = async () => {
      const r = await api('score', {
        method: 'POST', timeout: 12000,
        headers: { 'x-admin-token': this.token || '' },
        body: JSON.stringify({ ...body, token: this.scorer()?.token || '' }),
      }).catch(() => ({ ok: false, status: 0, json: {} }));
      this.scoring--;
      if (r.json.state && (!r.ok || this.scoring === 0)) { this.state = normalize(r.json.state); this.backup(); this.emit(); }
      if (r.ok) { this.setSync('saved'); return r.json.msg ?? msg; }
      if (r.json.signedOut) this.scorerLogout();
      if (r.status === 0) { await this.poll(); this.setSync('offline'); }
      throw new Error(r.status === 0 ? 'Not saved: no internet connection. Check the score and tap again.' : r.json.error || 'Not saved. Please try again.');
    };
    this.setSync('saving');
    const job = this.scoreQueue.then(send);
    this.scoreQueue = job.catch(() => {});
    return job;
  }
  async scorerLogin(pin) {
    const r = await api('score', { method: 'POST', body: JSON.stringify({ pin }) }).catch(() => ({ ok: false, status: 0, json: {} }));
    if (!r.ok) throw new Error(r.status === 0 ? 'No internet connection' : r.json.error || 'Could not sign in');
    safe(() => localStorage.setItem(SCORER_KEY, JSON.stringify({ token: r.json.token, game: r.json.game })));
    this.emitAuth();
    return r.json.game;
  }
  // Scorer PINs (admin only).
  async scorers(body) {
    const r = await api('scorers', {
      method: body ? 'PUT' : 'GET',
      headers: { 'x-admin-token': this.token || '' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }).catch(() => ({ ok: false, status: 0, json: {} }));
    if (!r.ok) throw new Error(r.status === 0 ? 'No internet connection' : r.json.error || 'Could not load the scorer PINs');
    return r.json;
  }
  // Player form links and e-mails (admin only).
  async forms(body) {
    const r = await api('forms', {
      method: body ? 'PUT' : 'GET', timeout: 15000,
      headers: { 'x-admin-token': this.token || '' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }).catch(() => ({ ok: false, status: 0, json: {} }));
    if (!r.ok) throw new Error(r.status === 0 ? 'No internet connection' : r.json.error || 'Could not load the player forms');
    this.profiles = r.json.profiles || this.profiles;
    return r.json;
  }

  needsSetup() { return !!this.needs; }
  isAdmin() { return !!this.token && !this.needs; } // an old token means nothing before a password exists
  async setup(pw) {
    const r = await api('setup', { method: 'POST', body: JSON.stringify({ password: pw }) });
    if (!r.ok) throw new Error(r.json.error || 'Could not create the password');
    this.needs = false;
    this.setToken(r.json.token);
  }
  async login(_email, pw) {
    const r = await api('login', { method: 'POST', body: JSON.stringify({ password: pw }) });
    if (!r.ok) throw new Error(r.json.error || 'Could not sign in');
    this.setToken(r.json.token);
  }
  setToken(t) {
    this.token = t;
    safe(() => localStorage.setItem(TOKEN_KEY, t));
    this.emitAuth();
  }
  async logout() {
    this.token = null;
    safe(() => localStorage.removeItem(TOKEN_KEY));
    this.emitAuth();
  }
}

class FirebaseStore extends Emitter {
  mode = 'live';
  async init() {
    const [app, fs, auth] = await Promise.all([
      import(FB + 'firebase-app.js'),
      import(FB + 'firebase-firestore.js'),
      import(FB + 'firebase-auth.js'),
    ]);
    const fbApp = app.initializeApp(FIREBASE_CONFIG);
    this.db = fs.getFirestore(fbApp);
    this.auth = auth.getAuth(fbApp);
    this.ref = fs.doc(this.db, 'sportsday', 'auction2027');
    this.fs = fs;
    this.fa = auth;
    this.user = null;
    this.state = defaultState();
    await new Promise((resolve) => {
      fs.onSnapshot(
        this.ref,
        (snap) => { this.state = normalize(snap.exists() ? snap.data() : null); this.emit(); resolve(); },
        (err) => { console.error(err); this.error = err.message; this.emit(); resolve(); },
      );
    });
    auth.onAuthStateChanged(this.auth, (u) => { this.user = u; this.emitAuth(); });
  }
  async update(mutator) {
    let result;
    await this.fs.runTransaction(this.db, async (tx) => {
      const snap = await tx.get(this.ref);
      const draft = normalize(snap.exists() ? snap.data() : null);
      result = mutator(draft);
      draft.updatedAt = Date.now();
      tx.set(this.ref, JSON.parse(JSON.stringify(draft)));
    });
    return result;
  }
  needsSetup() { return false; }
  isAdmin() {
    const email = (this.user?.email || '').toLowerCase();
    return !!this.user && (ADMIN_EMAILS.length === 0 || ADMIN_EMAILS.some((e) => e.toLowerCase() === email));
  }
  async login(email, pw) {
    try {
      await this.fa.signInWithEmailAndPassword(this.auth, email, pw);
    } catch (e) {
      throw new Error(/invalid|wrong|not-found/i.test(e.code || '') ? 'Wrong e-mail or password' : e.message);
    }
    if (!this.isAdmin()) { await this.logout(); throw new Error('This account is not an admin'); }
  }
  logout() { return this.fa.signOut(this.auth); }
  async savePhotos() { throw new Error('Photos need the Vercel server'); }
}

export async function createStore() {
  if (FIREBASE_CONFIG) {
    try {
      const s = new FirebaseStore();
      await s.init();
      return s;
    } catch (e) {
      console.error('Firebase failed, falling back to local mode', e);
      const s = new LocalStore();
      s.fallbackReason = e.message;
      return s;
    }
  }
  // Prefer the server (Vercel or serve.mjs). Fall back to this browser only
  // when there is no server, e.g. the GitHub Pages copy or a file opened directly.
  let reason = 'This copy of the site has no server, so data is saved only in this browser. Run the auction on the Vercel site.';
  if (location.protocol.startsWith('http')) {
    try {
      const s = new ServerStore();
      await s.init();
      return s;
    } catch (e) {
      if (!/404/.test(e.message)) reason = `Server storage is not available (${e.message}). Data is saved only in this browser for now.`;
    }
  }
  const s = new LocalStore();
  s.fallbackReason = reason;
  return s;
}
