// Storage backends. Both expose the same interface:
//   subscribe(fn) · update(mutator) · isAdmin() · login() · logout() · onAuth(fn)
// LocalStore  → this browser only (tabs on the same computer stay in sync)
// FirebaseStore → Firestore real-time document, shared with every viewer

import { FIREBASE_CONFIG, ADMIN_EMAILS } from './config.js?v=20261203c';
import { defaultState } from './auction.js?v=20261203c';

const KEY = 'sd2027_state';
const PW_KEY = 'sd2027_admin_hash';
const SESSION_KEY = 'sd2027_admin';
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
  subs = new Set();
  authSubs = new Set();
  subscribe(fn) { this.subs.add(fn); fn(this.state); return () => this.subs.delete(fn); }
  emit() { this.subs.forEach((f) => f(this.state)); }
  onAuth(fn) { this.authSubs.add(fn); }
  emitAuth() { this.authSubs.forEach((f) => f()); }
}

class LocalStore extends Emitter {
  mode = 'local';
  constructor() {
    super();
    this.state = this.read();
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
  return new LocalStore();
}
