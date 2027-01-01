// Sound and voice for Sports Day 2027.
// Every sound is designed in code with the Web Audio API, and the announcer
// uses the browser's own speech voice: nothing to download, works offline.

const PREF_KEY = 'sd2027_sound';
// Announcer voice is off by default (sound effects only); a screen can still turn it on in Admin → Data & sound.
// cr: match commentary calls: 'mix' = English and Kannada half and half (both on big moments),
// 'both' = English then Kannada every time, 'en', 'kn' or 'off'.
const DEFAULTS = { on: true, volume: 0.8, voice: false, voiceName: '', rate: 1.2, music: true, cr: 'mix', v: 4 };
const prefs = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    if ((saved.v || 0) < 2) { delete saved.rate; delete saved.voiceName; } // new faster announcer, and pick the Indian voice afresh
    if ((saved.v || 0) < 3) delete saved.voice; // v3: the voice is switched off on every screen
    if ((saved.v || 0) < 4) delete saved.cr; // v4: commentary starts on the mostly-English mix
    return { ...DEFAULTS, ...saved, v: DEFAULTS.v };
  } catch { return { ...DEFAULTS }; }
})();
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };

let ctx, master, dry, reverbIn, noise;
const listeners = new Set();
const changed = () => listeners.forEach((f) => f());

function setup(c, volume) {
  ctx = c;
  const comp = ctx.createDynamicsCompressor(); // keeps the loud moments from clipping
  comp.threshold.value = -12; comp.knee.value = 12; comp.ratio.value = 5;
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(comp).connect(ctx.destination);
  dry = ctx.createGain();
  dry.connect(master);
  const rev = ctx.createConvolver(); // a big hall
  rev.buffer = impulse(2.4, 3);
  reverbIn = ctx.createGain();
  reverbIn.gain.value = 0.8;
  reverbIn.connect(rev).connect(master);
  noise = noiseBuffer(2);
}

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    setup(new AC(), prefs.volume);
  }
  if (ctx.state === 'suspended') ctx.resume();
  loadClips();
  return ctx;
}

// Render a sound silently into a buffer (used by checks).
async function renderOffline(name, seconds = 8, ...args) {
  const saved = [ctx, master, dry, reverbIn, noise];
  const off = new OfflineAudioContext(2, 44100 * seconds, 44100);
  setup(off, 0.8);
  try {
    sounds[name](0.02, ...args);
    return await off.startRendering();
  } finally {
    [ctx, master, dry, reverbIn, noise] = saved;
  }
}

function impulse(seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}
function noiseBuffer(seconds) {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

// ── Building blocks ─────────────────────────────────
function out(at, wet = 0.2, pan = 0) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (p) { p.pan.value = pan; g.connect(p); }
  const node = p || g;
  node.connect(dry);
  if (wet > 0) { const s = ctx.createGain(); s.gain.value = wet; node.connect(s).connect(reverbIn); }
  return g;
}
function env(g, at, peak, attack, decay) {
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
}
function tone(type, freq, at, { peak = 0.3, attack = 0.005, decay = 0.3, wet = 0.2, pan = 0, toFreq, detune = 0, filter, vibrato } = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, at + attack + decay);
  o.detune.value = detune;
  if (vibrato) { // [rate Hz, depth cents]
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = vibrato[0]; depth.gain.value = vibrato[1];
    lfo.connect(depth).connect(o.detune);
    lfo.start(at); lfo.stop(at + attack + decay + 0.05);
  }
  const g = out(at, wet, pan);
  let chain = o;
  if (filter) { const f = ctx.createBiquadFilter(); f.type = filter.type; f.frequency.value = filter.freq; f.Q.value = filter.q || 0.7; o.connect(f); chain = f; }
  chain.connect(g);
  env(g, at, peak, attack, decay);
  o.start(at);
  o.stop(at + attack + decay + 0.05);
}
function hiss(at, { type = 'bandpass', freq = 1500, q = 1, peak = 0.3, attack = 0.002, decay = 0.05, wet = 0.2, pan = 0, sweepTo } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.setValueAtTime(freq, at); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + attack + decay);
  const g = out(at, wet, pan);
  src.connect(f).connect(g);
  env(g, at, peak, attack, decay);
  src.start(at, Math.random() * 1.5);
  src.stop(at + attack + decay + 0.05);
}

// ── Instruments ─────────────────────────────────────
// Snare drum roll that builds up.
function drumRoll(at, len, from = 0.05, to = 0.3) {
  for (let t = 0, i = 0; t < len; t += 0.04, i++) {
    const k = t / len;
    hiss(at + t, { freq: 2200, q: 0.8, peak: from + (to - from) * k, decay: 0.06, wet: 0.3, pan: i % 2 ? 0.15 : -0.15 });
    tone('triangle', 190, at + t, { peak: (from + (to - from) * k) * 0.5, decay: 0.05, toFreq: 150, wet: 0.1 });
  }
}
// Timpani roll (deep and rumbling).
function timpaniRoll(at, len) {
  for (let t = 0; t < len; t += 0.055) {
    const k = t / len;
    tone('sine', 98 + Math.random() * 3, at + t, { peak: 0.1 + 0.3 * k, decay: 0.25, toFreq: 92, wet: 0.35 });
  }
}
// One deep boom (bass drum + sub).
function boom(at, strength = 1) {
  tone('sine', 120, at, { peak: 0.9 * strength, attack: 0.003, decay: 0.7, toFreq: 38, wet: 0.45 });
  hiss(at, { type: 'lowpass', freq: 400, peak: 0.4 * strength, decay: 0.25, wet: 0.4 });
}
// Crash cymbal.
function cymbal(at, len = 2, peak = 0.3) {
  hiss(at, { type: 'highpass', freq: 5200, peak, attack: 0.004, decay: len, wet: 0.6 });
  hiss(at, { freq: 8000, q: 2, peak: peak * 0.4, attack: 0.004, decay: len * 0.6, wet: 0.5 });
}
// The auctioneer's gavel: one heavy slam on a hardwood block.
function gavel(at, strength = 1) {
  tone('sine', 230, at, { peak: 0.9 * strength, attack: 0.002, decay: 0.16, toFreq: 80, wet: 0.5 });
  hiss(at, { freq: 1400, q: 3, peak: 0.9 * strength, decay: 0.06, wet: 0.5 });
  hiss(at, { type: 'highpass', freq: 5000, peak: 0.45 * strength, decay: 0.01, wet: 0.1 });
  tone('sine', 640, at, { peak: 0.14 * strength, decay: 0.1, wet: 0.4 });
}
// Stadium air horn: three detuned brassy voices with a slight sag.
function airHorn(at, len = 0.9, f = 466) {
  [-12, 0, 9].forEach((d, i) => tone('sawtooth', f * (i === 2 ? 1.25 : 1), at, {
    peak: 0.09, attack: 0.03, decay: len, toFreq: f * (i === 2 ? 1.25 : 1) * 0.97, detune: d, wet: 0.35,
    filter: { type: 'lowpass', freq: 3000, q: 1.2 },
  }));
}
// Stadium organ note (rich square + octave).
function organ(f, at, len, peak = 0.07) {
  tone('square', f, at, { peak, attack: 0.01, decay: len, wet: 0.45, filter: { type: 'lowpass', freq: 2600 } });
  tone('sine', f * 2, at, { peak: peak * 0.8, attack: 0.01, decay: len, wet: 0.45 });
  tone('sine', f / 2, at, { peak: peak * 0.7, attack: 0.01, decay: len, wet: 0.3 });
}
// The stadium "Charge!" call on the organ.
function charge(at, k = 1) {
  const n = [392, 523.25, 659.25, 783.99];
  [[0, 0, 0.14], [1, 0.16, 0.14], [2, 0.32, 0.14], [3, 0.48, 0.32], [2, 0.86, 0.14], [3, 1.02, 0.9]]
    .forEach(([i, t, len]) => organ(n[i] * k, at + t, len));
}
// A crowd cheering: a roaring bed of voices plus hand claps and whoops.
function crowd(at, seconds = 4, size = 1) {
  const rise = 0.4, fall = Math.min(2, seconds * 0.5);
  [[600, 0.9], [1100, 1.2], [1900, 1.6]].forEach(([f, q], i) =>
    hiss(at, { freq: f, q, peak: 0.07 * size, attack: rise, decay: seconds, wet: 0.6, pan: (i - 1) * 0.4 }));
  for (let t = 0; t < seconds; t += 1 / (28 * size)) {
    const level = t < rise ? t / rise : t > seconds - fall ? (seconds - t) / fall : 1;
    if (level <= 0) continue;
    hiss(at + t + Math.random() * 0.03, {
      freq: 1000 + Math.random() * 1500, q: 1 + Math.random(), peak: (0.04 + Math.random() * 0.08) * level,
      attack: 0.001, decay: 0.02 + Math.random() * 0.03, wet: 0.5, pan: Math.random() * 1.8 - 0.9,
    });
  }
  for (let i = 0; i < 4 * size; i++) { // whistles and whoops from the crowd
    const t = at + 0.3 + Math.random() * seconds * 0.6;
    const f = 1400 + Math.random() * 900;
    tone('sine', f, t, { peak: 0.035, attack: 0.05, decay: 0.45, toFreq: f * 1.4, wet: 0.6, pan: Math.random() * 1.6 - 0.8 });
  }
}
// Fireworks: a rising whistle and a crackling pop.
function firework(at, pan = 0) {
  tone('sine', 900, at, { peak: 0.05, attack: 0.05, decay: 0.6, toFreq: 2600, wet: 0.3, pan });
  boom(at + 0.7, 0.45);
  for (let i = 0; i < 14; i++) hiss(at + 0.75 + Math.random() * 0.7, { type: 'highpass', freq: 3000, peak: 0.08, decay: 0.02, wet: 0.5, pan: pan + Math.random() * 0.6 - 0.3 });
}
// Referee's whistle.
function whistle(at, len) {
  for (let t = 0, i = 0; t < len; t += 0.024, i++) tone('sine', i % 2 ? 3050 : 2880, at + t, { peak: 0.3, attack: 0.004, decay: 0.03, wet: 0.3 });
  hiss(at, { freq: 2950, q: 6, peak: 0.12, attack: 0.01, decay: len, wet: 0.25 });
}
// ── Cricket sound packs (original sounds, made in code) ──
// Stadium brass fanfare: a rising call and a big held chord (an IPL-style "big moment" sting, our own tune).
function brass(f, at, len, peak = 0.08) {
  [-7, 0, 7].forEach((d) => tone('sawtooth', f, at, { peak, attack: 0.02, decay: len, detune: d, wet: 0.35, filter: { type: 'lowpass', freq: 2400, q: 1 }, vibrato: [5.5, 8] }));
}
function fanfare(at, k = 1, minor = false) {
  const third = minor ? 311.13 : 329.63;
  [[196, 0, 0.12], [261.63, 0.14, 0.12], [third, 0.28, 0.12]].forEach(([f, t, l]) => brass(f * k, at + t, l));
  [261.63, third, 392, 523.25].forEach((f) => brass(f * k, at + 0.44, 1.1, 0.06));
  boom(at + 0.44, 0.7);
  cymbal(at + 0.44, 1.4, 0.18);
}
// Dhol: "dha" (low boom) and "na" (sharp slap) in a celebration rhythm.
const DHOL = [
  'D.n.D.n.DnDn.DDD', // bhangra-style
  'D..nD..nD.nnD.DD', // nagada gallop
  'DnnDnnDnDnnDnnDD', // fast teen-taal feel
];
function dhol(at, which = 0, speed = 0.11) {
  [...DHOL[which % DHOL.length]].forEach((c, i) => {
    const t = at + i * speed;
    if (c === 'D') { tone('sine', 95, t, { peak: 0.6, attack: 0.002, decay: 0.28, toFreq: 60, wet: 0.3 }); hiss(t, { type: 'lowpass', freq: 500, peak: 0.25, decay: 0.08, wet: 0.2 }); }
    if (c === 'n') { hiss(t, { freq: 2600, q: 2, peak: 0.35, decay: 0.05, wet: 0.25, pan: 0.2 }); tone('triangle', 520, t, { peak: 0.12, decay: 0.05, wet: 0.2 }); }
  });
}
// Crowd claps in a chant rhythm, then a rising "ohhh".
function claps(at, pattern = 'x.x.xxx.') {
  [...pattern].forEach((c, i) => {
    if (c !== 'x') return;
    for (let k = 0; k < 6; k++) hiss(at + i * 0.18 + Math.random() * 0.02, { type: 'highpass', freq: 1800 + Math.random() * 1500, peak: 0.12, decay: 0.03, wet: 0.4, pan: Math.random() * 1.6 - 0.8 });
  });
}
function chant(at) {
  claps(at, 'x.x.xxx.');
  claps(at + 1.5, 'x.x.xxx.');
  hiss(at + 2.9, { freq: 500, sweepTo: 1400, q: 1, peak: 0.18, attack: 0.6, decay: 1.6, wet: 0.6 });
  crowd(at + 2.9, 2.5, 1);
}
// Stadium DJ: rapid air-horn blasts and a rising siren.
function djHorn(at) {
  [0, 0.18, 0.36].forEach((t) => airHorn(at + t, 0.12, 466));
  airHorn(at + 0.56, 0.9, 466);
}
function siren(at, n = 3) {
  for (let i = 0; i < n; i++) {
    tone('sine', 620, at + i * 0.5, { peak: 0.12, attack: 0.02, decay: 0.24, toFreq: 1250, wet: 0.3 });
    tone('sine', 1250, at + i * 0.5 + 0.25, { peak: 0.12, attack: 0.01, decay: 0.24, toFreq: 620, wet: 0.3 });
  }
}
// A different variant each time, never the same one twice in a row.
const lastPick = {};
function variant(name, n) {
  let i = Math.floor(Math.random() * n);
  if (n > 1 && i === lastPick[name]) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
  lastPick[name] = i;
  return i;
}
// IPL-style anthem riff for a six: driving drums, a heroic brass melody and a roar (our own tunes).
const ANTHEMS = [
  // [note frequency, start beat, length in beats]
  [[293.66, 0, 0.5], [293.66, 0.5, 0.5], [349.23, 1, 0.5], [392, 1.5, 0.5], [440, 2, 1.5], [392, 3.5, 0.5], [440, 4, 0.5], [523.25, 4.5, 0.5], [587.33, 5, 2.5]],
  [[392, 0, 0.75], [440, 0.75, 0.25], [466.16, 1, 1], [523.25, 2, 0.5], [466.16, 2.5, 0.5], [440, 3, 1], [392, 4, 0.5], [523.25, 4.5, 0.5], [587.33, 5, 2.5]],
  [[349.23, 0, 0.5], [440, 0.5, 0.5], [523.25, 1, 1], [523.25, 2, 0.5], [587.33, 2.5, 0.5], [523.25, 3, 0.5], [440, 3.5, 0.5], [466.16, 4, 1], [523.25, 5, 2.5]],
];
function anthem(at, which) {
  const beat = 0.2;
  const tune = ANTHEMS[which % ANTHEMS.length];
  tune.forEach(([f, b, len]) => { brass(f, at + b * beat, len * beat + 0.08, 0.13); brass(f / 2, at + b * beat, len * beat + 0.08, 0.07); brass(f * 2, at + b * beat, len * beat + 0.08, 0.03); });
  for (let i = 0; i < 32; i++) { // driving beat under the tune
    const t = at + i * beat / 2;
    if (i % 4 === 0) tone('sine', 95, t, { peak: 0.6, attack: 0.002, decay: 0.25, toFreq: 55, wet: 0.25 });
    if (i % 4 === 2) hiss(t, { freq: 2200, q: 0.8, peak: 0.25, decay: 0.08, wet: 0.3 });
    hiss(t, { type: 'highpass', freq: 7000, peak: 0.05, decay: 0.02, wet: 0.1 });
  }
  const end = at + 5 * beat;
  [ANTHEMS[which % ANTHEMS.length].at(-1)[0] / 2, ANTHEMS[which % ANTHEMS.length].at(-1)[0] * 0.75].forEach((f) => brass(f, end, 2.5 * beat + 0.4, 0.05));
  cymbal(end, 1.8, 0.24);
  boom(end, 0.9);
  crowdSing(at, tune, beat);
}

// A real-sounding crowd: dozens of voices shouting "wooo" (sawtooth through vowel formants,
// gliding up) over the roar, with claps and whistles.
function roar(at, len = 3, size = 1) {
  crowd(at, len, size);
  const voices = Math.round(18 * size);
  for (let i = 0; i < voices; i++) {
    const t = at + Math.random() * 0.35;
    const f = 140 + Math.random() * 260;
    const d = len * (0.45 + Math.random() * 0.5);
    tone('sawtooth', f, t, { peak: 0.022 * size, attack: 0.12, decay: d, toFreq: f * (1.15 + Math.random() * 0.35), wet: 0.55, pan: Math.random() * 1.8 - 0.9, vibrato: [4 + Math.random() * 3, 25], filter: { type: 'bandpass', freq: 650 + Math.random() * 500, q: 2.2 } });
  }
  claps(at + 0.4, 'xxxxxxxxxxxx');
}
// The crowd sings the riff ("oh-oh-oh-OH"): a chorus of voices on each note.
function crowdSing(at, tune, beat) {
  tune.forEach(([f, b, len]) => {
    for (let k = 0; k < 7; k++) {
      tone('sawtooth', (f / 2) * (1 + (Math.random() - 0.5) * 0.02), at + b * beat + Math.random() * 0.03, { peak: 0.03, attack: 0.04, decay: len * beat + 0.05, wet: 0.5, pan: Math.random() * 1.6 - 0.8, vibrato: [5, 15], filter: { type: 'bandpass', freq: 520 + Math.random() * 200, q: 3 } });
    }
  });
}

// Marimba note (for the bids).
function marimba(f, at, peak = 0.3) {
  tone('sine', f, at, { peak, attack: 0.003, decay: 0.45, wet: 0.25 });
  tone('sine', f * 3.93, at, { peak: peak * 0.3, attack: 0.002, decay: 0.08, wet: 0.2 });
  tone('sine', f * 9.2, at, { peak: peak * 0.08, attack: 0.001, decay: 0.03, wet: 0.1 });
}

// ── The sounds ─────────────────────────────────────
// ── Real recordings (Mixkit, free licence: see sounds/LICENSE.txt) ──
// Loaded once sound is switched on; until a clip is ready the code-made sound plays instead.
const CLIP_FILES = ['bat-hit', 'crowd-huge', 'crowd-stadium-joy', 'crowd-whistle', 'crowd-stadium', 'crowd-short', 'crowd-drums-chants', 'crowd-chant', 'crowd-rhythmic', 'crowd-yell',
  'siren-police', 'siren-ambulance', 'horns-fanfare', 'drum-roll', 'drum-impact', 'whistle-short',
  'fun-boing', 'fun-trombone', 'fun-dazzle', 'fun-falling-whistle', 'fun-fail-low', 'fun-buzzer', 'fun-squeaky', 'fun-clown-horn'];
const buffers = {};
let clipsLoading = null;
function loadClips() {
  if (clipsLoading || !ctx || typeof fetch !== 'function' || (typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext)) return clipsLoading;
  const c = ctx;
  clipsLoading = Promise.all(CLIP_FILES.map(async (n) => {
    try { buffers[n] = await c.decodeAudioData(await (await fetch(`sounds/${n}.sfx`)).arrayBuffer()); } catch { /* keep the code-made sound */ }
  }));
  return clipsLoading;
}
// Play a clip: from an offset, for a length, with a fade-out at the end.
function clip(name, at, { gain = 0.8, from = 0, len = 0, fade = 0.7, rate = 1 } = {}) {
  const buf = buffers[name];
  if (!buf || !ctx) return false;
  const dur = Math.max(0.1, Math.min(len || buf.duration - from, buf.duration - from));
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.setValueAtTime(gain, at + Math.max(0.01, dur - fade));
  g.gain.linearRampToValueAtTime(0.0001, at + dur);
  src.connect(g).connect(dry);
  src.start(at, from, dur + 0.05);
  return true;
}
// One of several clips, never the same twice in a row; false if none is loaded yet.
function clipOf(name, list, at, opts) {
  const ready = list.filter((n) => buffers[n]);
  if (!ready.length) return false;
  return clip(ready[variant(name, ready.length)], at, opts);
}

const sounds = {
  // ── Real recordings first, code-made sound if a clip is not loaded yet ──
  bat(at) { if (!clip('bat-hit', at, { gain: 0.9, len: 0.6, fade: 0.2 })) sounds._bat(at); },
  four(at) {
    const crowds = ['crowd-whistle', 'crowd-stadium', 'crowd-short', 'crowd-stadium-joy'];
    if (!crowds.some((n) => buffers[n])) return sounds._four(at);
    sounds.bat(at);
    clipOf('fourCrowd', crowds, at + 0.12, { gain: 0.75, len: 3.4, fade: 1 });
    if (variant('fourExtra', 3) === 0) dhol(at + 0.3, variant('dhol', 3));
  },
  six(at) {
    if (!buffers['horns-fanfare'] || !buffers['crowd-huge']) return sounds._six(at);
    sounds.bat(at);
    boom(at + 0.1, 0.8);
    [
      () => { clip('horns-fanfare', at + 0.25, { gain: 0.8, fade: 0.6 }); clip('crowd-huge', at + 0.2, { gain: 0.85, len: 5, fade: 1.6 }); },
      () => { clip('crowd-drums-chants', at + 0.2, { gain: 0.9, len: 5.5, fade: 1.6 }); clip('horns-fanfare', at + 0.3, { gain: 0.7, fade: 0.6 }); },
      () => { anthem(at + 0.4, variant('anthem', ANTHEMS.length)); clip('crowd-stadium-joy', at + 0.2, { gain: 0.8, len: 5, fade: 1.6 }); },
      () => { clip('crowd-chant', at + 0.2, { gain: 0.85, len: 5, fade: 1.6 }); clip('horns-fanfare', at + 0.3, { gain: 0.7, fade: 0.6 }); dhol(at + 0.5, variant('dhol', 3), 0.1); },
    ][variant('six', 4)]();
    if (variant('sixFire', 2)) { firework(at + 1.6, -0.4); firework(at + 2, 0.4); }
  },
  wicket(at) {
    if (!buffers['drum-impact'] && !buffers['crowd-yell']) return sounds._wicket(at);
    [0, 0.035, 0.08].forEach((d, i) => hiss(at + d, { freq: 1800 + i * 400, q: 3, peak: 0.3, decay: 0.06, wet: 0.25, pan: i % 2 ? 0.3 : -0.3 })); // stumps rattle
    clip('drum-impact', at, { gain: 0.9, len: 2.5, fade: 1 });
    clipOf('wicketCrowd', ['crowd-yell', 'crowd-short', 'crowd-huge'], at + 0.25, { gain: 0.8, len: 3.5, fade: 1.2 });
  },
  dot(at) {
    const n = variant('dotKind', 3); // two in three a real funny clip, else a code-made one
    if (n === 2 || !clipOf('dotClip', ['fun-boing', 'fun-trombone', 'fun-dazzle', 'fun-falling-whistle', 'fun-fail-low', 'fun-squeaky'], at, { gain: 0.7, len: 2, fade: 0.3 })) sounds._dot(at);
  },
  wide(at) {
    if (!clipOf('wideClip', ['fun-buzzer', 'fun-clown-horn', 'whistle-short', 'fun-falling-whistle'], at, { gain: 0.75, len: 1.8, fade: 0.3 })) sounds._wide(at);
  },
  noball(at) {
    if (!clipOf('nbClip', ['siren-police', 'siren-ambulance'], at, { gain: 0.8, len: 3, fade: 0.8 })) return sounds._noball(at);
    clip('crowd-short', at + 0.6, { gain: 0.5, len: 2, fade: 0.8 });
  },
  freehit(at) {
    sounds._freehit(at);
    clip('horns-fanfare', at + 0.8, { gain: 0.6, fade: 0.5 });
  },
  walkin(at) { if (!clip('crowd-rhythmic', at, { gain: 0.45, len: 2.5, fade: 1 })) sounds._walkin(at); },
  streak(at) { if (!clip('horns-fanfare', at, { gain: 0.6, len: 2, fade: 0.6 })) sounds._streak(at); },
  tension(at) {
    sounds._tension(at);
    clip('drum-roll', at + 2, { gain: 0.6, fade: 0.6 });
  },
  milestone(at) {
    if (!buffers['crowd-rhythmic']) return sounds._milestone(at);
    clip('horns-fanfare', at, { gain: 0.8, fade: 0.6 });
    clip('crowd-rhythmic', at + 0.3, { gain: 0.8, len: 5, fade: 1.5 });
  },
  // A player is taken up for auction: drum roll, boom and a bright brass chord.
  spotlight(at) {
    drumRoll(at, 0.9);
    hiss(at, { freq: 400, sweepTo: 5000, q: 1.2, peak: 0.12, attack: 0.85, decay: 0.2, wet: 0.5 });
    boom(at + 0.92, 0.8);
    cymbal(at + 0.92, 1.4, 0.18);
    [261.63, 329.63, 392, 523.25].forEach((f) => [-8, 8].forEach((d) =>
      tone('sawtooth', f, at + 0.92, { peak: 0.045, attack: 0.02, decay: 0.9, detune: d, wet: 0.45, filter: { type: 'lowpass', freq: 2800 } })));
  },

  // A team bids: a two-note marimba call, each team in its own key.
  bid(at, teamIndex = 0) {
    const base = [392, 440, 493.88, 523.25][teamIndex % 4];
    hiss(at, { type: 'highpass', freq: 7000, peak: 0.12, decay: 0.01, wet: 0 });
    marimba(base, at);
    marimba(base * 1.5, at + 0.09, 0.26);
  },

  // SOLD: a rising build, one big gavel slam with a boom, the air horn, then the crowd.
  sold(at) {
    hiss(at, { freq: 300, sweepTo: 3500, q: 1.5, peak: 0.14, attack: 0.55, decay: 0.05, wet: 0.4 });
    drumRoll(at, 0.55, 0.06, 0.22);
    gavel(at + 0.6, 1);
    boom(at + 0.6, 1);
    cymbal(at + 0.6, 2.2, 0.26);
    airHorn(at + 0.85, 0.5);
    airHorn(at + 1.45, 1.1);
    crowd(at + 0.7, 5, 1.2);
  },

  // UNSOLD: the sad trombone, "wah wah wah waaah".
  unsold(at) {
    const trom = (f, t, len, vib) => tone('sawtooth', f, at + t, {
      peak: 0.24, attack: 0.04, decay: len, toFreq: f * 0.97, wet: 0.3,
      filter: { type: 'lowpass', freq: 1200, q: 1.5 }, vibrato: vib,
    });
    trom(293.66, 0, 0.32); trom(277.18, 0.38, 0.32); trom(261.63, 0.76, 0.32); trom(246.94, 1.14, 1.1, [5.5, 40]);
  },

  // "Going once" / "Going twice": a deep cinematic hit and a bell, struck once or twice.
  going(at, n = 1) {
    boom(at, 0.9);
    [55, 82.4, 110].forEach((f) => tone('sawtooth', f * (n === 2 ? 1.06 : 1), at, {
      peak: 0.1, attack: 0.02, decay: 1.6, wet: 0.5, filter: { type: 'lowpass', freq: 500 + n * 250, q: 2 },
    }));
    for (let i = 0; i < n; i++) {
      const t = at + 0.05 + i * 0.42;
      [[1, 0.28, 1.6], [2.76, 0.08, 0.7], [5.4, 0.04, 0.3]].forEach(([m, p, d]) => tone('sine', 660 * m, t, { peak: p, decay: d, wet: 0.5 }));
    }
  },

  // Undo: a quick tape-rewind.
  undo(at) {
    tone('sawtooth', 1200, at, { peak: 0.2, decay: 0.24, toFreq: 180, wet: 0.1, filter: { type: 'lowpass', freq: 2500 } });
    tone('sine', 900, at, { peak: 0.2, decay: 0.24, toFreq: 220, wet: 0.1 });
    hiss(at, { freq: 3000, sweepTo: 600, q: 2, peak: 0.2, decay: 0.24, wet: 0.1 });
  },

  // A bid the rules refused: a soft two-tone "nope".
  error(at) {
    tone('triangle', 440, at, { peak: 0.22, decay: 0.12, wet: 0.05 });
    tone('triangle', 311, at + 0.13, { peak: 0.22, decay: 0.2, wet: 0.05 });
  },

  // A match starts: "pip, pip, peeeep" from the referee, and the crowd stirs.
  kickoff(at) {
    whistle(at, 0.1); whistle(at + 0.2, 0.1); whistle(at + 0.4, 0.75);
    crowd(at + 0.5, 2.2, 0.6);
  },

  // A result is in: a boom, the air horn and a cheer.
  result(at) {
    clip('crowd-huge', at + 0.2, { gain: 0.7, len: 4, fade: 1.4 });
    boom(at, 0.8);
    airHorn(at + 0.05, 0.8, 523.25);
    crowd(at + 0.2, 3, 0.9);
  },

  // A game's champions: cymbal, the "Charge!" call and a big roar.
  champion(at) {
    clip('crowd-rhythmic', at + 1, { gain: 0.8, len: 6, fade: 2 });
    cymbal(at, 2, 0.28);
    boom(at, 1);
    charge(at + 0.1);
    crowd(at + 1.2, 6, 1.4);
    firework(at + 1.5, -0.5);
  },

  // Overall Champions: timpani roll, crash, "Charge!" twice rising, fireworks and a long ovation.
  overall(at) {
    timpaniRoll(at, 1.8);
    const hit = at + 1.85;
    boom(hit, 1.2);
    cymbal(hit, 3, 0.34);
    charge(hit + 0.1);
    charge(hit + 2.1, 1.335);
    [-0.6, 0.5, 0, -0.3, 0.7].forEach((p, i) => firework(hit + 0.6 + i * 0.7, p));
    crowd(hit + 0.4, 9, 1.7);
  },

  // A team's squad is complete: 30 s of dhol, tumbi, hand claps, fireworks and the crowd.
  party(at, seconds = 30) {
    const beat = 60 / 108; // bhangra chaal, swung in threes
    const dha = (t, k = 1) => { tone('sine', 78, t, { peak: 0.75 * k, attack: 0.004, decay: 0.32, toFreq: 46, wet: 0.25 }); hiss(t, { type: 'lowpass', freq: 300, peak: 0.25 * k, decay: 0.08, wet: 0.2 }); };
    const tilli = (t, k = 1) => { hiss(t, { freq: 2400, q: 2.5, peak: 0.28 * k, decay: 0.045, wet: 0.2, pan: 0.25 }); tone('triangle', 520, t, { peak: 0.08 * k, decay: 0.05, wet: 0.15, pan: 0.25 }); };
    const clap = (t) => { for (let i = 0; i < 3; i++) hiss(t + i * 0.008, { freq: 1300, q: 0.8, peak: 0.22, decay: 0.05, wet: 0.35, pan: -0.3 }); };
    const tumbi = (f, t, k = 1) => tone('sawtooth', f, t, { peak: 0.06 * k, attack: 0.002, decay: 0.22, wet: 0.3, filter: { type: 'bandpass', freq: f * 2.2 }, pan: -0.2 });
    // an original catchy riff (D major pentatonic), two bars, repeated
    const D = 587.33, E = 659.25, Fs = 739.99, A = 880, B = 987.77, D6 = 1174.66;
    const riff = [[D6, 0], [B, 2], [A, 3], [Fs, 5], [A, 6], [B, 8], [A, 9], [Fs, 11], [E, 12], [Fs, 14], [A, 15], [B, 17], [A, 18], [Fs, 20], [E, 21], [D, 23]];
    const sub = beat / 3;
    const beats = Math.floor(seconds / beat);
    for (let b = 0; b < beats; b++) {
      const t = at + b * beat;
      const fade = b > beats - 6 ? (beats - b) / 6 : 1;
      dha(t, fade);
      tilli(t + 2 * sub, fade);
      if (b % 2) { dha(t + 2 * sub, 0.6 * fade); tilli(t + sub, 0.5 * fade); }
      if (b % 4 === 3) tilli(t + 2.5 * sub, 0.6 * fade);
      if (b % 2 === 1) clap(t);
      if (b >= 4) riff.filter(([, s]) => Math.floor(s / 3) === b % 8).forEach(([f, s]) => tumbi(f, at + (b - (b % 8)) * beat + s * sub, fade));
    }
    boom(at, 1); cymbal(at, 2.5, 0.3);
    for (let i = 0; i < 16; i++) firework(at + 0.8 + i * (seconds - 3) / 16, Math.random() * 1.4 - 0.7);
    crowd(at + 0.3, 6, 1.4);
    crowd(at + seconds - 7, 6, 1.2);
  },

  // Sound switched on.
  test(at) { sounds.bid(at, 2); },

  // ── Cricket ──
  // The crack of bat on ball.
  _bat(at) {
    hiss(at, { type: 'highpass', freq: 2500, peak: 0.35, decay: 0.03, wet: 0.15 });
    tone('triangle', 820, at, { peak: 0.3, decay: 0.07, toFreq: 600, wet: 0.2 });
    tone('sine', 240, at, { peak: 0.25, decay: 0.12, wet: 0.1 });
  },
  // FOUR: crack, then one of four celebrations.
  _four(at) {
    sounds._bat(at);
    [
      () => { roar(at + 0.15, 2.8, 1); airHorn(at + 0.35, 0.5, 523.25); },
      () => { dhol(at + 0.2, variant('dhol', 3)); roar(at + 0.2, 2.4, 0.8); },
      () => { claps(at + 0.25); roar(at + 0.2, 2.4, 0.9); },
      () => { fanfare(at + 0.2, 1.12); roar(at + 0.5, 2.4, 0.8); },
    ][variant('four', 4)]();
  },
  // SIX: crack, boom, then one of four big celebrations.
  _six(at) {
    sounds.bat(at);
    boom(at + 0.1, 0.9);
    hiss(at + 0.05, { freq: 400, sweepTo: 6000, q: 1.5, peak: 0.16, attack: 0.35, decay: 0.05, wet: 0.4 }); // riser into the riff
    anthem(at + 0.45, variant('anthem', ANTHEMS.length)); // the IPL-style riff, every six
    dhol(at + 0.45, variant('dhol', 3), 0.1);
    roar(at + 0.3, 4, 1.4);
    [
      () => { firework(at + 1.4, -0.4); firework(at + 1.8, 0.4); },
      () => djHorn(at + 1.9),
      () => dhol(at + 1.9, variant('dhol', 3), 0.1),
      () => claps(at + 2.2),
    ][variant('six', 4)]();
  },
  // WICKET: the stumps rattle, then one of three reactions.
  _wicket(at) {
    [0, 0.035, 0.08, 0.13].forEach((d, i) => {
      hiss(at + d, { freq: 1800 + i * 400, q: 3, peak: 0.3, decay: 0.06, wet: 0.25, pan: i % 2 ? 0.3 : -0.3 });
      tone('square', 600 + i * 90, at + d, { peak: 0.07, decay: 0.05, wet: 0.2 });
    });
    boom(at + 0.05, 0.7);
    [
      () => { whistle(at + 0.3, 0.5); crowd(at + 0.35, 3, 1.1); },
      () => { fanfare(at + 0.3, 1, true); crowd(at + 0.6, 2.5, 1); },
      () => { dhol(at + 0.3, variant('dhol', 3)); crowd(at + 0.35, 2.5, 1); },
    ][variant('wicket', 3)]();
  },
  // Wide or no-ball (old name): a short whistle.
  extra(at) { whistle(at, 0.25); },
  // ── GullyCrix-style fun (our own sounds) ──
  // Dot ball: a different funny sound each time.
  _dot(at) {
    [
      () => { // cartoon boing
        tone('sine', 180, at, { peak: 0.6, attack: 0.005, decay: 0.55, toFreq: 520, wet: 0.15, vibrato: [14, 90] });
        tone('triangle', 360, at, { peak: 0.24, attack: 0.005, decay: 0.45, toFreq: 1040, wet: 0.1, vibrato: [14, 90] });
      },
      () => tone('sine', 1700, at, { peak: 0.6, attack: 0.02, decay: 0.7, toFreq: 260, wet: 0.2, vibrato: [7, 25] }), // slide whistle down
      () => { // "wah wah wah waaah", short
        const trom = (f, t, len, vib) => tone('sawtooth', f, at + t, { peak: 0.44, attack: 0.04, decay: len, toFreq: f * 0.97, wet: 0.3, filter: { type: 'lowpass', freq: 1200, q: 1.5 }, vibrato: vib });
        trom(277.18, 0, 0.2); trom(261.63, 0.24, 0.2); trom(246.94, 0.48, 0.7, [5.5, 40]);
      },
      () => { // cartoon bonk on the head, and a little dizzy tweet
        tone('sine', 700, at, { peak: 0.6, attack: 0.002, decay: 0.12, toFreq: 180, wet: 0.2 });
        hiss(at, { freq: 1200, q: 4, peak: 0.6, decay: 0.04, wet: 0.2 });
        [0.2, 0.34, 0.48].forEach((t, i) => tone('sine', 2400 + i * 200, at + t, { peak: 0.16, attack: 0.01, decay: 0.08, toFreq: 2900, wet: 0.4 }));
      },
      () => { // crickets chirping in the silence
        for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) tone('sine', 4300, at + i * 0.32 + k * 0.035, { peak: 0.16, attack: 0.003, decay: 0.025, wet: 0.5, pan: i % 2 ? 0.4 : -0.4 });
      },
      () => { // a duck says no
        [0, 0.22].forEach((t) => tone('sawtooth', 620, at + t, { peak: 0.5, attack: 0.01, decay: 0.16, toFreq: 380, wet: 0.15, filter: { type: 'bandpass', freq: 1100, q: 3 } }));
      },
      () => { // yawn: "booooring"
        tone('triangle', 330, at, { peak: 0.5, attack: 0.15, decay: 0.9, toFreq: 150, wet: 0.3, vibrato: [4, 30] });
        hiss(at, { freq: 700, q: 2, peak: 0.12, attack: 0.15, decay: 0.8, wet: 0.3 });
      },
    ][variant('dot', 7)]();
  },
  // No ball: a siren every time (three kinds).
  _noball(at) { // a loud stadium siren every time (three kinds), then the crowd reacts
    const wail = (t0, n, lo, hi, speed) => { for (let i = 0; i < n; i++) [0, 7, -7].forEach((d) => { tone('sawtooth', lo, at + t0 + i * speed, { peak: 0.15, attack: 0.02, decay: speed / 2, toFreq: hi, detune: d, wet: 0.3, filter: { type: 'lowpass', freq: 3200 } }); tone('sawtooth', hi, at + t0 + i * speed + speed / 2, { peak: 0.15, attack: 0.01, decay: speed / 2, toFreq: lo, detune: d, wet: 0.3, filter: { type: 'lowpass', freq: 3200 } }); }); };
    [
      () => wail(0, 3, 600, 1300, 0.6), // police wail
      () => { for (let i = 0; i < 6; i++) [0, 9].forEach((d) => tone('square', i % 2 ? 740 : 980, at + i * 0.26, { peak: 0.22, attack: 0.01, decay: 0.24, detune: d, wet: 0.25, filter: { type: 'lowpass', freq: 2600 } })); }, // hi-lo alarm
      () => { [0, 6, -6].forEach((d) => tone('sawtooth', 260, at, { peak: 0.22, attack: 0.35, decay: 1.3, toFreq: 880, detune: d, wet: 0.35, filter: { type: 'lowpass', freq: 2400 } })); wail(1.4, 1, 700, 1200, 0.5); }, // hooter rising into a wail
    ][variant('noball', 3)]();
    hiss(at + 0.3, { freq: 900, q: 1, peak: 0.15, attack: 0.3, decay: 1.4, wet: 0.5 }); // the crowd's "ohhh"
  },
  // Free hit after a no-ball: a DJ scratch, a rising synth and a double horn.
  _freehit(at) {
    [0, 0.12].forEach((t, i) => hiss(at + t, { freq: i ? 1800 : 900, sweepTo: i ? 600 : 2600, q: 4, peak: 0.3, attack: 0.01, decay: 0.1, wet: 0.2 })); // scratch
    tone('sawtooth', 220, at + 0.25, { peak: 0.12, attack: 0.4, decay: 0.15, toFreq: 880, wet: 0.3, filter: { type: 'lowpass', freq: 3000 } });
    airHorn(at + 0.85, 0.18, 523.25);
    airHorn(at + 1.1, 0.5, 659.25);
    dhol(at + 0.85, 2, 0.08);
  },
  // Wide: a funny "oops".
  _wide(at) {
    [
      () => { [0, 0.22].forEach((t) => tone('square', 140, at + t, { peak: 0.12, attack: 0.005, decay: 0.18, wet: 0.1, filter: { type: 'lowpass', freq: 900 } })); }, // wrong-answer buzzer
      () => tone('sine', 300, at, { peak: 0.28, attack: 0.02, decay: 0.55, toFreq: 1800, wet: 0.2, vibrato: [7, 25] }), // slide whistle up
      () => { whistle(at, 0.15); tone('sine', 900, at + 0.25, { peak: 0.25, attack: 0.005, decay: 0.4, toFreq: 250, wet: 0.2, vibrato: [12, 60] }); }, // whistle and a wobble
    ][variant('wide', 3)]();
  },

  // A new batter walks in: claps and a light cheer.
  _walkin(at) { claps(at, 'xxxxxxxx'); crowd(at, 1.6, 0.5); },
  // Streaks (two in two, three dots, a maiden): a quick sting.
  _streak(at) { variant('streak', 2) ? dhol(at, 2, 0.08) : fanfare(at, 1.26); },
  // Last over of a close chase: a heartbeat under a snare roll.
  _tension(at) {
    for (let i = 0; i < 5; i++) { boom(at + i * 0.75, 0.45); boom(at + i * 0.75 + 0.22, 0.3); }
    drumRoll(at + 2.2, 1.6, 0.03, 0.22);
  },
  // Fifty, hat-trick, three wickets: the "Charge!" call or the fanfare, and a roar.
  _milestone(at) {
    if (variant('milestone', 2)) charge(at); else fanfare(at, 1.12);
    crowd(at + 0.9, 4, 1.2);
  },
};

// ── Suspense music ──────────────────────────────────
// A heartbeat, a pulsing bass line and a dark drone while bids come in.
// "Going once" adds a ticking clock and speeds up; "going twice" adds
// trembling strings and speeds up again.
let want = { level: 0, heat: 0 };
let music = null;
const BASS = [55, 55, 65.41, 55, 58.27, 55, 65.41, 61.74]; // A, C, B-flat: dark and uneasy

function startMusic() {
  const c = audio();
  if (!c) return;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.55, ctx.currentTime + 1.2);
  gain.connect(master);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 3;
  const drone = ctx.createGain(); drone.gain.value = 0.05;
  lp.connect(drone).connect(gain);
  const oscs = [55, 55.3, 110.2].map((f) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); return o; });
  music = { gain, lp, oscs, next: ctx.currentTime + 0.1, step: 0, timer: setInterval(scheduleMusic, 90) };
}
function stopMusic() {
  if (!music) return;
  const m = music; music = null;
  clearInterval(m.timer);
  const t = ctx.currentTime;
  m.gain.gain.cancelScheduledValues(t);
  m.gain.gain.setTargetAtTime(0.0001, t, 0.25);
  m.oscs.forEach((o) => o.stop(t + 1.5));
  setTimeout(() => m.gain.disconnect(), 1600);
}
function applyMusic() {
  const play = prefs.on && prefs.music && want.level > 0;
  if (!play) return stopMusic();
  if (!music) startMusic();
  if (music) music.lp.frequency.setTargetAtTime(260 + want.level * 220 + Math.min(want.heat, 10) * 15, ctx.currentTime, 0.4);
}
// a note routed into the music bus (so it fades with the music)
function mtone(type, f, at, peak, decay, filterFreq) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
  const g = ctx.createGain();
  let src = o;
  if (filterFreq) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = filterFreq; o.connect(fl); src = fl; }
  src.connect(g).connect(music.gain);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  o.start(at); o.stop(at + decay + 0.05);
}
function mnoise(at, freq, peak, decay) {
  const s = ctx.createBufferSource(); s.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = freq;
  const g = ctx.createGain();
  s.connect(f).connect(g).connect(music.gain);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  s.start(at, Math.random()); s.stop(at + decay + 0.05);
}
function scheduleMusic() {
  if (!music) return;
  const { level, heat } = want;
  const bpm = [0, 84, 104, 126][level] + Math.min(heat, 10) * 2;
  const eighth = 30 / bpm;
  if (music.next < ctx.currentTime) music.next = ctx.currentTime + 0.05; // after the tab was in the background
  while (music.next < ctx.currentTime + 0.3) {
    const t = music.next;
    const i = music.step++;
    if (i % 2 === 0) { // every beat: the heartbeat, "lub-dub"
      mtone('sine', 58, t, 0.55, 0.22);
      mtone('sine', 52, t + eighth * 0.42, 0.32, 0.2);
    }
    mtone('sawtooth', BASS[i % 8] * 2, t, 0.09, eighth * 0.9, 380 + level * 120); // pulsing bass
    if (level >= 2 && i % 2 === 0) { mtone('sine', i % 4 ? 1500 : 2000, t, 0.06, 0.04); mnoise(t, 6000, 0.05, 0.02); } // tick, tock
    if (level >= 3) { // trembling strings, a semitone apart
      [220, 233.08].forEach((f) => mtone('sawtooth', f, t, 0.025, eighth * 0.95, 1800));
      mtone('sawtooth', 440 + (i % 4 < 2 ? 0 : 26), t + eighth / 2, 0.018, eighth * 0.45, 2400);
    }
    music.next += eighth;
  }
}

// ── The announcer's voice ───────────────────────────
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let voiceTimers = [];

// The announcer is an Indian man. Browsers don't say which voices are male,
// so we go by the voice's name:
//   Edge: "Microsoft Prabhat Online (Natural) - English (India)"
//   Windows with the English (India) speech pack: "Microsoft Ravi"
//   Mac / iPhone: "Rishi"
const INDIAN_MALE = /prabhat|ravi|rishi|madhur|hemant|kunal|aarav|arjun/i;
const MALE = /\bmale\b|david|mark|george|ryan|guy|christopher|eric|roger|brian|andrew|thomas|william|daniel|arthur|oliver|james|liam|steffan|connor|mitchell/i;
const natural = (v) => /natural|online|neural/i.test(v.name); // these sound like a real person
const isIndian = (v) => /[-_]IN$/i.test(v.lang);
function englishVoices() {
  return (synth?.getVoices() || []).filter((v) => /^(en|hi)[-_]/i.test(v.lang));
}
function rank(v) { // lower is better
  if (isIndian(v) && INDIAN_MALE.test(v.name)) return (/^en/i.test(v.lang) ? 0 : 2) + (natural(v) ? 0 : 1);
  if (/^en/i.test(v.lang) && MALE.test(v.name) && !/female/i.test(v.name)) return 10 + (natural(v) ? 0 : 1) + (/GB/i.test(v.lang) ? 0 : 1);
  if (/^en[-_]IN/i.test(v.lang)) return 20 + (natural(v) ? 0 : 1);
  return /^en/i.test(v.lang) ? 30 + (natural(v) ? 0 : 1) : 99;
}
function pickVoice() {
  const list = englishVoices();
  if (!list.length) return null;
  return list.find((v) => v.name === prefs.voiceName) || list.slice().sort((a, b) => rank(a) - rank(b))[0];
}
const isIndianMale = (v) => !!v && isIndian(v) && INDIAN_MALE.test(v.name);

// Lower the sound effects while the announcer is talking, so every word is clear.
// ── Natural commentary voice: lines recorded in advance with Microsoft neural voices
// (Prabhat for English, Gagan for Kannada), in voice/. Never the phone's own robot voice.
let voiceIdx = null;
function loadVoiceIndex() {
  if (voiceIdx || typeof fetch !== 'function') return;
  voiceIdx = {};
  fetch('voice/index.json?v=4').then((r) => r.json()).then((j) => { voiceIdx = j; }).catch(() => { voiceIdx = null; });
}
const voiceBufs = new Map(); // id -> Promise<AudioBuffer>
function voiceBuffer(id) {
  if (!voiceBufs.has(id)) {
    const c = ctx;
    voiceBufs.set(id, fetch(`voice/${id}.sfx`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((buf) => {
      // skip the silence at the start of the clip, so the voice comes in at once
      const d = buf.getChannelData(0);
      let i = 0; while (i < d.length && Math.abs(d[i]) < 0.02) i++;
      buf.lead = i < d.length ? Math.max(0, i / buf.sampleRate - 0.02) : 0;
      return buf;
    }).catch(() => null));
    if (voiceBufs.size > 300) voiceBufs.delete(voiceBufs.keys().next().value);
  }
  return voiceBufs.get(id);
}
let vGen = 0, vQueue = [], vNow = null, vTimers = [], vGain = null;
function stopVoice() {
  vGen++; vQueue = []; vTimers.forEach(clearTimeout); vTimers = [];
  if (vNow) { try { vNow.stop?.(); } catch { /* already ended */ } vNow = null; }
  duck(false);
}
// Lines play strictly one after another, in the order they were called: the ball's own call
// first, then the milestone / over summary / chase update, each after the previous one ends.
function speakClip(text, lang, { delay = 0 } = {}) {
  const id = voiceIdx?.[lang]?.[text];
  if (!id || !audio()) return;
  vQueue.push({ gen: vGen, buf: voiceBuffer(id), at: Date.now() + delay });
  playVoice();
}
const wait = (ms) => new Promise((r) => { vTimers.push(setTimeout(r, ms)); });
async function playVoice() {
  if (vNow || !vQueue.length) return;
  const job = vQueue.shift();
  const token = {}; // this job owns the voice until it ends or is cut off
  vNow = token;
  const buf = await job.buf;
  if (job.at > Date.now()) await wait(job.at - Date.now()); // let the sound effect land first
  if (vNow !== token) return; // cut off while loading: a newer line has the voice now
  if (job.gen !== vGen || !buf || !ctx) { vNow = null; playVoice(); return; }
  if (!vGain) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    vGain = ctx.createGain(); vGain.connect(comp); comp.connect(ctx.destination);
  }
  vGain.gain.value = Math.min(2.2, 1 + prefs.volume * 1.2);
  const src = ctx.createBufferSource();
  src.buffer = buf; src.connect(vGain);
  src.onended = () => { if (vNow === src) { vNow = null; if (!vQueue.length) duck(false); vTimers.push(setTimeout(playVoice, 90)); } }; // a short breath between lines
  vNow = src; duck(true); src.start(0, buf.lead || 0);
}
loadVoiceIndex();

function duck(on) {
  if (!master || !ctx) return;
  const t = ctx.currentTime;
  master.gain.cancelScheduledValues(t);
  master.gain.setTargetAtTime(prefs.volume * (on ? 0.15 : 1), t, on ? 0.05 : 0.5);
}

// Kannada voice: Edge has "Microsoft Gagan / Sapna Online (Natural) - Kannada (India)",
// Android Chrome has Google's Kannada voice. Prefer a natural male voice.
function kannadaVoice() {
  const list = (synth?.getVoices() || []).filter((v) => /^kn[-_]/i.test(v.lang));
  return list.sort((a, b) => (/gagan/i.test(b.name) - /gagan/i.test(a.name)) || (natural(b) - natural(a)))[0] || null;
}

// Browsers have speech bugs this works around:
//  - a line started right after cancel() is often dropped (Chrome, Edge): wait a moment after cancelling;
//  - a line whose object is garbage-collected stops mid-way (Chrome): keep a reference until it ends;
//  - the queue can get stuck "paused" (Chrome): resume() before speaking;
//  - online "Natural" voices fail with a changed pitch: change the pitch only on the phone's own voices;
//  - if a voice fails, say the line again with the default voice.
const speaking = new Set();
let lastCancel = 0;
function speak(text, { delay = 0, interrupt = false, lang = 'en', big = false, match = false, retry = true } = {}) {
  if (!synth) return;
  if (interrupt) {
    voiceTimers.forEach(clearTimeout); voiceTimers = [];
    if (synth.speaking || synth.pending) { synth.cancel(); lastCancel = Date.now(); }
  }
  if (!text) return;
  const go = (useDefault = false) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = useDefault ? null : lang === 'kn' ? kannadaVoice() : pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang === 'kn' ? 'kn-IN' : 'en-IN';
    // match commentary: a natural pace, a touch faster and brighter on the big moments
    const base = match ? prefs.rate * 0.88 : prefs.rate;
    u.rate = lang === 'kn' ? Math.max(0.9, base * 0.95) : big ? base * 1.08 : base;
    u.pitch = big && v && !natural(v) ? 1.1 : 1;
    u.volume = Math.min(1, 0.4 + prefs.volume);
    speaking.add(u);
    u.onstart = () => duck(true);
    u.onend = () => { speaking.delete(u); if (!synth.speaking) duck(false); };
    u.onerror = (e) => {
      speaking.delete(u);
      if (!synth.speaking) duck(false);
      if (retry && !useDefault && v && e.error !== 'interrupted' && e.error !== 'canceled') go(true);
    };
    synth.resume();
    synth.speak(u);
  };
  const wait = Math.max(delay, lastCancel ? 120 - (Date.now() - lastCancel) : 0);
  if (wait > 0) voiceTimers.push(setTimeout(go, wait)); else go();
}
synth?.addEventListener?.('voiceschanged', changed);

// ── Public API ─────────────────────────────────────
export const sfx = {
  play(name, ...args) {
    if (!prefs.on) return;
    const c = audio();
    if (!c || !sounds[name]) return;
    sounds[name](c.currentTime + 0.02, ...args);
  },
  preview(name, ...args) { // always plays (used by the test buttons)
    const c = audio();
    if (c && sounds[name]) sounds[name](c.currentTime + 0.02, ...args);
  },
  // The announcer: speaks only when sound and the voice are both on.
  say(text, opts) { if (prefs.on && prefs.voice) speak(text, opts); },
  sayPreview(text) { speak(text, { interrupt: true }); },
  // Match commentary in English and/or Kannada (its own setting, separate from the auction announcer).
  // big: a big moment (hat-trick, fifty, last over, result) is said in both languages in the mix.
  call(en, kn, { delay = 0, interrupt = false, force = false, big = false } = {}) {
    if (!force && (!prefs.on || prefs.cr === 'off')) return;
    let mode = force && prefs.cr === 'off' ? 'mix' : prefs.cr;
    // One language per call, never both: about 2 in 6 calls in Kannada.
    if (mode !== 'en' && mode !== 'kn') mode = Math.random() < 1 / 3 ? 'kn' : 'en';
    const text = mode === 'kn' ? kn || en : en || kn;
    const lang = text === kn && kn ? 'kn' : 'en';
    if (interrupt) stopVoice();
    if (text) speakClip(text, lang, { delay });
  },
  get crLang() { return prefs.cr; },
  hasClip: (text, lang) => !!(text && voiceIdx?.[lang]?.[text]),
  // Load a line's clip ahead of time (the next ball's likely calls), so it plays without a wait.
  preload(text, lang) { const id = text && voiceIdx?.[lang]?.[text]; if (id && ctx && prefs.on && prefs.cr !== 'off') voiceBuffer(id); },
  setCrLang(v) { prefs.cr = ['mix', 'both', 'en', 'kn', 'off'].includes(v) ? v : 'mix'; savePrefs(); if (v === 'off') { synth?.cancel(); stopVoice(); } changed(); },
  get kannadaVoice() { return kannadaVoice()?.name || ''; },
  get on() { return prefs.on; },
  get volume() { return prefs.volume; },
  get voice() { return prefs.voice; },
  get rate() { return prefs.rate; },
  get voiceName() { return pickVoice()?.name || ''; },
  get indianMale() { return isIndianMale(pickVoice()); },
  get music() { return prefs.music; },
  setMusic(on) { prefs.music = !!on; savePrefs(); if (!on) stopMusic(); else applyMusic(); changed(); },
  // Suspense music while a player is on the block: 0 off, 1 bidding, 2 going once, 3 going twice.
  setMusicLevel(level, heat = 0) { want = { level, heat }; applyMusic(); },
  get canSpeak() { return !!synth; },
  voices: () => englishVoices().sort((a, b) => rank(a) - rank(b)).map((v) => ({ name: v.name, lang: v.lang, indianMale: isIndianMale(v) })),
  setOn(on) {
    prefs.on = !!on; savePrefs();
    if (!on) { synth?.cancel(); stopVoice(); voiceTimers.forEach(clearTimeout); voiceTimers = []; stopMusic(); } else applyMusic();
    changed();
    if (on) sfx.play('test');
  },
  setVolume(v) { prefs.volume = Math.max(0, Math.min(1, v)); savePrefs(); if (master) master.gain.value = prefs.volume; changed(); },
  setVoice(on) { prefs.voice = !!on; savePrefs(); if (!on) synth?.cancel(); changed(); },
  setVoiceName(name) { prefs.voiceName = name; savePrefs(); changed(); },
  setRate(r) { prefs.rate = Math.max(0.8, Math.min(1.8, Number(r) || 1.2)); savePrefs(); changed(); },
  onChange(fn) { listeners.add(fn); },
  render: renderOffline,
};

// Browsers only allow sound after the first click or key press on the page.
let voiceUnlocked = false;
const unlock = () => {
  if (!prefs.on) return;
  audio();
  if (!voiceUnlocked && synth) { // iPhone only lets a page speak after it has spoken once from a tap
    voiceUnlocked = true;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);
  }
};
['pointerdown', 'keydown'].forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));
