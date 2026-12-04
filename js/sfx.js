// Sound effects for the auction, designed with the Web Audio API.
// Nothing to download, nothing to license, works offline.
//
// Want a real recording instead? Put a file in /sounds named after the
// effect (gavel.mp3, applause.mp3, bid.mp3, fanfare.mp3, spotlight.mp3,
// unsold.mp3) and it is used in place of the designed sound.

const PREF_KEY = 'sd2027_sound';
const FILES = ['gavel', 'applause', 'bid', 'fanfare', 'spotlight', 'unsold'];
const prefs = (() => {
  try { return { on: true, volume: 0.8, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') }; }
  catch { return { on: true, volume: 0.8 }; }
})();
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };

let ctx, master, dry, reverbIn, noise;
const recordings = {};
const listeners = new Set();

function setup(c, volume) {
  ctx = c;
  // master → gentle compressor → speakers
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4;
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(comp).connect(ctx.destination);
  dry = ctx.createGain();
  dry.connect(master);
  // small-hall reverb from a generated impulse response
  const rev = ctx.createConvolver();
  rev.buffer = impulse(1.8, 2.6);
  reverbIn = ctx.createGain();
  reverbIn.gain.value = 0.9;
  reverbIn.connect(rev).connect(master);
  noise = noiseBuffer(2);
}

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    setup(new AC(), prefs.volume);
    loadRecordings();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Render a sound silently into a buffer (for checks and for exporting WAVs).
async function renderOffline(name, seconds = 6, ...args) {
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

async function loadRecordings() {
  await Promise.all(FILES.map(async (name) => {
    try {
      const r = await fetch(`sounds/${name}.mp3`, { cache: 'force-cache' });
      if (!r.ok || !/audio|octet/.test(r.headers.get('content-type') || '')) return;
      recordings[name] = await ctx.decodeAudioData(await r.arrayBuffer());
    } catch { /* no file: use the designed sound */ }
  }));
}
function playRecording(name, at, gain = 1) {
  const buf = recordings[name];
  if (!buf) return false;
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = buf; g.gain.value = gain;
  src.connect(g).connect(dry);
  src.start(at);
  return true;
}

// ── Building blocks ─────────────────────────────────
// output: gain node routed to dry and (optionally) the reverb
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
function tone(type, freq, at, { peak = 0.3, attack = 0.005, decay = 0.3, wet = 0.2, pan = 0, toFreq, detune = 0, filter } = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (toFreq) o.frequency.exponentialRampToValueAtTime(toFreq, at + attack + decay);
  o.detune.value = detune;
  const g = out(at, wet, pan);
  let chain = o;
  if (filter) { const f = ctx.createBiquadFilter(); Object.assign(f, { type: filter.type }); f.frequency.value = filter.freq; f.Q.value = filter.q || 0.7; o.connect(f); chain = f; }
  chain.connect(g);
  env(g, at, peak, attack, decay);
  o.start(at);
  o.stop(at + attack + decay + 0.05);
}
function burst(at, { type = 'bandpass', freq = 1500, q = 1, peak = 0.3, attack = 0.002, decay = 0.05, wet = 0.2, pan = 0, sweepTo } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true; // long sounds (the applause bed) outlast the 2 s noise buffer
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.setValueAtTime(freq, at); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + attack + decay);
  const g = out(at, wet, pan);
  src.connect(f).connect(g);
  env(g, at, peak, attack, decay);
  src.start(at, Math.random() * 1.5);
  src.stop(at + attack + decay + 0.05);
}

// ── The sounds ─────────────────────────────────────
// One strike of a hardwood gavel on a sound block, heard in a hall.
function gavelHit(at, strength = 1) {
  tone('sine', 190, at, { peak: 0.9 * strength, attack: 0.002, decay: 0.22, toFreq: 62, wet: 0.35 }); // body thump
  burst(at, { freq: 1900, q: 2.5, peak: 0.75 * strength, decay: 0.07, wet: 0.4 });                    // wood crack
  burst(at, { type: 'highpass', freq: 4500, peak: 0.35 * strength, decay: 0.012, wet: 0.1 });         // contact click
  tone('sine', 523, at, { peak: 0.12 * strength, decay: 0.12, wet: 0.3 });                             // block ring
  tone('sine', 871, at, { peak: 0.07 * strength, decay: 0.09, wet: 0.3 });
}

// A crowd applauding: hundreds of individual hand claps spread across the
// stereo field, swelling up and dying away, over a soft room bed.
function applause(at, seconds = 4, size = 1) {
  if (playRecording('applause', at, 0.9)) return;
  const rise = 0.35, fall = Math.min(1.8, seconds * 0.45);
  for (let t = 0; t < seconds; t += 1 / (34 * size)) {
    const level = t < rise ? t / rise : t > seconds - fall ? (seconds - t) / fall : 1;
    if (level <= 0) continue;
    const when = at + t + Math.random() * 0.03;
    burst(when, {
      freq: 900 + Math.random() * 1700, q: 0.9 + Math.random() * 0.8,
      peak: (0.05 + Math.random() * 0.1) * level, attack: 0.001, decay: 0.018 + Math.random() * 0.03,
      wet: 0.45, pan: Math.random() * 1.8 - 0.9,
    });
  }
  // room body under the claps
  burst(at, { type: 'lowpass', freq: 2600, peak: 0.05 * size, attack: rise, decay: seconds, wet: 0.5 });
}

// Short brass fanfare: arpeggio up to a held major chord.
function fanfare(at, k = 1) {
  if (k === 1 && playRecording('fanfare', at)) return;
  const brass = (f, t, len, peak) => [-7, 7].forEach((d) =>
    tone('sawtooth', f * k, t, { peak, attack: 0.03, decay: len, detune: d, wet: 0.35, filter: { type: 'lowpass', freq: 2400, q: 0.8 } }));
  [523.25, 659.25, 783.99].forEach((f, i) => brass(f, at + i * 0.11, 0.22, 0.07));
  [523.25, 659.25, 783.99, 1046.5].forEach((f) => brass(f, at + 0.36, 1.1, 0.06));
}

// Referee's pea whistle: a fast trill between two close pitches plus breath.
function whistle(at, len) {
  const step = 0.026;
  for (let t = 0, i = 0; t < len; t += step, i++) {
    tone('sine', i % 2 ? 2780 : 2620, at + t, { peak: 0.34, attack: 0.004, decay: 0.032, wet: 0.25 });
  }
  burst(at, { freq: 2700, q: 5, peak: 0.14, attack: 0.01, decay: len, wet: 0.2 });
}

const sounds = {
  // A player is brought up: spotlight whoosh and a bright shimmer.
  spotlight(at) {
    if (playRecording('spotlight', at)) return;
    burst(at, { freq: 300, sweepTo: 4200, q: 1.4, peak: 0.22, attack: 0.25, decay: 0.35, wet: 0.5 });
    [1318.5, 1568, 1975.5, 2637].forEach((f, i) => tone('triangle', f, at + 0.32 + i * 0.06, { peak: 0.09, decay: 0.5, wet: 0.5, pan: (i - 1.5) * 0.3 }));
  },

  // A bid lands: crisp auction bell, pitched per team so the room can tell them apart.
  bid(at, teamIndex = 0) {
    if (playRecording('bid', at)) return;
    const f = [783.99, 880, 987.77, 1046.5][teamIndex % 4];
    burst(at, { type: 'highpass', freq: 6000, peak: 0.15, decay: 0.01, wet: 0 });
    [[1, 0.32, 0.9], [2.01, 0.12, 0.5], [3.02, 0.06, 0.3], [4.2, 0.04, 0.2]].forEach(([m, p, d]) =>
      tone('sine', f * m, at, { peak: p, decay: d, wet: 0.3 }));
  },

  // SOLD: three gavel strikes (bang, bang, BANG!), then fanfare and applause.
  sold(at) {
    if (!playRecording('gavel', at)) {
      gavelHit(at, 0.7);
      gavelHit(at + 0.32, 0.8);
      gavelHit(at + 0.7, 1.0);
    }
    fanfare(at + 0.95);
    applause(at + 0.9, 4.5, 1.1);
  },

  // UNSOLD: a soft, sympathetic "bwomp".
  unsold(at) {
    if (playRecording('unsold', at)) return;
    const w = (f, t, to) => tone('square', f, t, { peak: 0.16, attack: 0.02, decay: 0.34, toFreq: to, wet: 0.25, filter: { type: 'lowpass', freq: 1100 } });
    w(392, at, 370); w(311.1, at + 0.28, 233);
  },

  // Undo: quick reverse blip.
  undo(at) { tone('sine', 520, at, { peak: 0.28, decay: 0.14, toFreq: 260, wet: 0.1 }); },

  // A bid the rules refused: low double buzz.
  error(at) {
    [0, 0.14].forEach((d) => tone('square', 110, at + d, { peak: 0.1, attack: 0.005, decay: 0.09, wet: 0, filter: { type: 'lowpass', freq: 700 } }));
  },

  // A match goes live: two blasts of the referee's whistle.
  kickoff(at) { whistle(at, 0.16); whistle(at + 0.28, 0.6); },

  // A result is saved: fanfare and a round of applause.
  result(at) {
    fanfare(at);
    applause(at + 0.3, 3, 0.9);
  },

  // A game's champions are decided: cymbal, double fanfare, big applause.
  champion(at) {
    burst(at, { type: 'highpass', freq: 5000, peak: 0.32, attack: 0.003, decay: 1.6, wet: 0.5 });
    fanfare(at);
    fanfare(at + 0.9, 1.3348);
    applause(at + 0.5, 6, 1.4);
  },

  // Overall Champions: drum roll, cymbal crash, triple fanfare rising, long ovation.
  overall(at) {
    for (let i = 0, t = 0; t < 1.4; i++, t += 0.045) {
      burst(at + t, { type: 'lowpass', freq: 900, peak: 0.08 + 0.22 * (t / 1.4), attack: 0.002, decay: 0.05, wet: 0.3, pan: i % 2 ? 0.2 : -0.2 });
    }
    const hit = at + 1.45;
    tone('sine', 70, hit, { peak: 0.7, attack: 0.003, decay: 0.6, toFreq: 40, wet: 0.4 });
    burst(hit, { type: 'highpass', freq: 4500, peak: 0.34, attack: 0.003, decay: 2.2, wet: 0.6 });
    fanfare(hit);
    fanfare(hit + 0.9, 1.3348);
    fanfare(hit + 1.8, 1.4983);
    applause(hit + 0.4, 8, 1.6);
  },

  // Sound switched on.
  test(at) { sounds.bid(at, 2); },
};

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
  get on() { return prefs.on; },
  get volume() { return prefs.volume; },
  setOn(on) { prefs.on = !!on; savePrefs(); listeners.forEach((f) => f()); if (on) sfx.play('test'); },
  setVolume(v) { prefs.volume = Math.max(0, Math.min(1, v)); savePrefs(); if (master) master.gain.value = prefs.volume; listeners.forEach((f) => f()); },
  onChange(fn) { listeners.add(fn); },
  hasRecording: (name) => !!recordings[name],
  render: renderOffline,
};

// Browsers only allow audio after the first click or key press.
const unlock = () => { if (prefs.on) audio(); };
['pointerdown', 'keydown'].forEach((e) => window.addEventListener(e, unlock, { capture: true, passive: true }));
