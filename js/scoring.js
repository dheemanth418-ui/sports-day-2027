// Live scoring for every game. The scorer's taps are kept on the match as a list
// of events (match.sheet.ev); every score, scorecard and award is worked out from
// that list, so Undo is simply "take the last event away".
//
// No imports: the server (lib/core.js) applies scorers' changes with this same file.
//
//   match.sheet = { setup: { a: [playerIds], b: [playerIds], …rules }, ev: [ … ] }
//   Chess      ev: { t: 'res', w: 'a' | 'b' | 'd' }
//   Carrom     ev: { t: 'board', w: 'a' | 'b', p: points, q: true if the queen was covered }
//              or coin by coin: { t: 'coin', s: 'a' | 'b', c: 'w' | 'k' | 'q', p: playerId } … then { t: 'bend' }
//              striker pocketed: { t: 'foul', s, p }: from a team's 2nd foul on a board, a black goes back (or is owed)
//              queen: { t: 'coin', c: 'q' } waits for a cover; the same team's next white/black covers it (+5),
//              anything else (or { t: 'qback' }) sends it back to the centre with no points
//   Badminton  ev: { t: 'pt', w: 'a' | 'b' }                       (rally scoring)
//   Cricket    ev: { t: 'bat', id, end: 's' | 'n' }  a new batter (striker / non-striker end)
//                  { t: 'bowl', id, baby }           the bowler for the over; baby: a baby over, 3 balls each
//                                                    by 2 bowlers (after 3 legal balls a second { t: 'bowl' } comes)
//                  { t: 'ball', r, x, xr, w, out, f } r runs off the bat; x '' | 'wd' | 'nb' | 'b' | 'lb';
//                                                    xr extra runs run (byes, wides run); w how out; f fielder
//                  { t: 'swap' } change strike · { t: 'end' } close the innings · { t: 'retire', id }

export const SCORE_GAMES = ['Chess', 'Carrom', 'Badminton', 'Cricket'];

export const DEFAULT_SCORE_RULES = {
  Chess: { minutes: 10 },
  Carrom: { to: 0 }, // 0: no target; a 15-minute match, the higher score wins
  // League and 3rd place: one game to 21. Final: best of 3 games to 15.
  Badminton: { to: 21, cap: 30, games: 1, finalTo: 11, finalCap: 15, finalGames: 3 }, // Final: 3 sets of 11
  Cricket: { overs: 6, players: 11, maxPerBowler: 1, wideRuns: 1, nbRuns: 1 }, // each bowler bowls one over
};

// Players on each side: [fewest, most].
export const SIDE_SIZE = { Chess: [1, 1], Carrom: [2, 2], Badminton: [1, 2], Cricket: [2, 11] }; // cricket: at most 11 may field (10 wickets)

export const HOW_OUT = {
  bowled: 'Bowled', caught: 'Caught', lbw: 'LBW', stumped: 'Stumped', runout: 'Run out', hitwicket: 'Hit wicket',
};
const BOWLER_WICKET = new Set(['bowled', 'caught', 'lbw', 'stumped', 'hitwicket']);
const FIELDER_WICKET = new Set(['caught', 'stumped', 'runout']);

const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const int = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const other = (side) => (side === 'a' ? 'b' : 'a');

export function scoreRules(s) {
  const r = s.scoreRules || {};
  return Object.fromEntries(SCORE_GAMES.map((g) => [g, { ...DEFAULT_SCORE_RULES[g], ...(r[g] || {}) }]));
}

// The players of a team who can be picked to play.
// Practice matches: two mixed sides that may pick anyone from any team.
export const PRACTICE_SIDES = [{ id: 'mixa', name: 'Mix A', color: '#0EA5A4' }, { id: 'mixb', name: 'Mix B', color: '#F97316' }];
const isMix = (id) => PRACTICE_SIDES.some((t) => t.id === id);
export const squadOf = (s, teamId) => (s.players || []).filter((p) => (isMix(teamId) ? !!p.team : p.team === teamId) && ['sold', 'assigned'].includes(p.status));

const findMatch = (s, id) => (s.matches || []).find((m) => m.id === id);
const sheetOf = (m) => m.sheet || { setup: null, ev: [] };
export const hasSetup = (m) => !!m.sheet?.setup;

// ── Setting up a match (who plays, the rules for this match) ─────
export function defaultSetup(s, m) {
  const R = scoreRules(s)[m.game];
  if (m.game === 'Carrom') return { a: [], b: [], to: R.to };
  if (m.game === 'Badminton') {
    const fin = m.stage === 'final';
    return { a: [], b: [], to: fin ? R.finalTo : R.to, cap: fin ? R.finalCap : R.cap, games: fin ? R.finalGames : R.games, serve: 'a' };
  }
  if (m.game === 'Cricket') return { a: [], b: [], overs: R.overs, players: R.players, maxPerBowler: R.maxPerBowler, wideRuns: R.wideRuns, nbRuns: R.nbRuns, toss: '', bat: '' };
  return { a: [], b: [] };
}

// One match per player in these games, unless the admin allows a second one.
export const ONE_MATCH_GAMES = ['Chess', 'Carrom', 'Badminton'];
export function playedBefore(s, m, id) {
  return (s.matches || []).find((k) => k.id !== m.id && k.game === m.game && k.stage === 'league' && k.status !== 'scheduled'
    && [...(k.sheet?.setup?.a || []), ...(k.sheet?.setup?.b || [])].includes(id)) || null;
}
export const repeatAllowed = (s, game, id) => (s.repeatOK?.[game] || []).includes(id);
const isWoman = (s, id) => (s.players || []).find((p) => p.id === id)?.gender === 'F';
const leagueOf = (s, m) => (s.matches || []).filter((k) => k.id !== m.id && k.game === m.game && k.stage === 'league');
const picksIn = (k) => [...(k.sheet?.setup?.a || []), ...(k.sheet?.setup?.b || [])];
export const leagueCount = (s, m, id) => leagueOf(s, m).filter((k) => k.status !== 'scheduled' && picksIn(k).includes(id)).length;
// Why this player may not play this match (with .label of the earlier match), or null.
// Chess / Carrom: one league match each. Badminton: a second league match only once every
// teammate has played, at most 2 matches, and only one player per team may play twice.
export function blockedFor(s, m, id, picked = []) {
  if (!ONE_MATCH_GAMES.includes(m.game) || m.stage !== 'league' || repeatAllowed(s, m.game, id)) return null;
  const prev = playedBefore(s, m, id);
  if (!prev) return null;
  if (m.game !== 'Badminton') return { label: prev.label, why: `already played in ${prev.label}` };
  if (leagueCount(s, m, id) >= 2) return { label: prev.label, why: 'has already played 2 league matches' };
  const team = (s.players || []).find((p) => p.id === id)?.team;
  const mates = squadOf(s, team);
  const waiting = mates.filter((p) => p.id !== id && !picked.includes(p.id) && !playedBefore(s, m, p.id));
  if (waiting.length) return { label: prev.label, why: `played in ${prev.label}; ${waiting.length} teammate${waiting.length === 1 ? ' has' : 's have'} not played yet` };
  const twice = mates.find((p) => p.id !== id && leagueCount(s, m, p.id) >= 2);
  if (twice) return { label: prev.label, why: `played in ${prev.label}; ${twice.name} has already played a second match` };
  return null;
}
// Rule 17: every team must field a woman in every sport. In the league games, a team's last
// league match must include a woman if none of its women has played yet.
export function womanStillNeeded(s, m, side) {
  const team = m[side];
  if (!team || !ONE_MATCH_GAMES.includes(m.game) || m.stage !== 'league') return false;
  if (!squadOf(s, team).some((p) => p.gender === 'F')) return false;
  const mine = leagueOf(s, m).filter((k) => k.a === team || k.b === team);
  const sideIn = (k) => (k.a === team ? 'a' : 'b');
  if (mine.some((k) => k.status !== 'scheduled' && (k.sheet?.setup?.[sideIn(k)] || []).some((id) => isWoman(s, id)))) return false;
  return !mine.some((k) => k.status === 'scheduled');
}

export function cleanSetup(s, m, data = {}, admin = false) {
  const base = { ...defaultSetup(s, m), ...(m.sheet?.setup || {}) };
  const [lo, hi] = SIDE_SIZE[m.game] || [1, 15];
  const out = { ...base };
  for (const side of ['a', 'b']) {
    const team = m[side];
    if (!team) throw new Error('Start the match first: both teams must be known');
    const ids = [...new Set((data[side] ?? base[side] ?? []).map(String))];
    const squad = new Set(squadOf(s, team).map((p) => p.id));
    const stranger = ids.find((id) => !squad.has(id));
    if (stranger) throw new Error('Pick players from the team\'s own squad');
    { // the rules apply to everyone; the admin can allow a player a second match (Admin, Scoring & awards)
      const kept = new Set(m.sheet?.setup?.[side] || []);
      for (const id of ids) {
        const was = kept.has(id) ? null : blockedFor(s, m, id, ids);
        if (was) throw new Error(`${(s.players || []).find((p) => p.id === id)?.name || 'A player'} ${was.why}. The admin can allow an exception in Admin, Scoring & awards.`);
      }
      if (m.game === 'Badminton' && m.stage === 'league' && ids.filter((id) => !kept.has(id) && playedBefore(s, m, id) && !repeatAllowed(s, m.game, id)).length > 1) {
        throw new Error('Only one player per team may play a second league match');
      }
    }
    if (ids.length < lo || ids.length > hi) {
      throw new Error(lo === hi ? `Pick ${lo} player${lo > 1 ? 's' : ''} for each team` : `Pick ${lo} to ${hi} players for each team`);
    }
    const tname = `Team ${[...(s.teams || []), ...PRACTICE_SIDES].find((t) => t.id === team)?.name || ''}`;
    if (womanStillNeeded(s, m, side) && !ids.some((id) => isWoman(s, id))) {
      throw new Error(`Rule 17: ${tname} has not fielded a woman in ${m.game} yet, and this is its last league match. Pick a woman.`);
    }
    if (m.game === 'Cricket' && squadOf(s, team).some((p) => p.gender === 'F') && !ids.some((id) => isWoman(s, id))) {
      throw new Error(`Rule 17: ${tname} must include at least one woman in the team`);
    }
    out[side] = ids;
  }
  if (m.stage === 'practice') {
    const both = out.a.find((id) => out.b.includes(id));
    if (both) throw new Error(`${(s.players || []).find((p) => p.id === both)?.name || 'A player'} is picked for both sides`);
  }
  if (m.game === 'Badminton' && out.a.length !== out.b.length) throw new Error('Both sides need the same number of players (singles or doubles)');
  if (m.game === 'Carrom') out.to = int(data.to ?? base.to, 0, 200, 0);
  if (m.game === 'Badminton') {
    out.to = int(data.to ?? base.to, 1, 99, 21);
    out.cap = Math.max(out.to, int(data.cap ?? base.cap, 1, 99, 30));
    out.games = [1, 3, 5].includes(Number(data.games ?? base.games)) ? Number(data.games ?? base.games) : 1;
    out.serve = (data.serve ?? base.serve) === 'b' ? 'b' : 'a';
    const court = String(data.court ?? base.court ?? '').trim();
    out.court = /^[1-6]$/.test(court) ? court : ''; // which court it is played on (several at once)
  }
  if (m.game === 'Cricket') {
    out.overs = int(data.overs ?? base.overs, 1, 50, 6);
    out.players = int(data.players ?? base.players, 2, 11, 11);
    out.maxPerBowler = int(data.maxPerBowler ?? base.maxPerBowler, 0, 50, 0);
    out.wideRuns = int(data.wideRuns ?? base.wideRuns, 0, 5, 1);
    out.nbRuns = int(data.nbRuns ?? base.nbRuns, 0, 5, 1);
    out.toss = ['a', 'b'].includes(data.toss ?? base.toss) ? (data.toss ?? base.toss) : '';
    out.bat = ['a', 'b'].includes(data.bat ?? base.bat) ? (data.bat ?? base.bat) : '';
    if (!out.toss || !out.bat) throw new Error('Choose who won the toss and who bats first');
    if (out.a.length > out.players || out.b.length > out.players) throw new Error(`Pick at most ${out.players} players for each team`);
    const ev = m.sheet?.ev || [];
    if (ev.length && base.bat && out.bat !== base.bat) throw new Error('The match has started: who bats first cannot change now. Undo every ball first.');
    // anyone who has already batted or bowled must stay in the team
    const used = new Set(ev.flatMap((e) => [e.id, e.out, e.f].filter(Boolean)));
    const dropped = [...used].find((id) => !out.a.includes(id) && !out.b.includes(id));
    if (dropped) throw new Error('A player who has already played in this match cannot be left out');
  }
  return out;
}

// ── Cricket ─────────────────────────────────────────
export const oversText = (balls) => `${Math.floor(balls / 6)}${balls % 6 ? `.${balls % 6}` : ''}`;

function newInnings(side, setup) {
  const xi = setup?.[side]?.length || setup?.players || 11;
  return {
    side, runs: 0, wkts: 0, balls: 0, maxWkts: Math.max(1, xi - 1),
    ext: { wd: 0, nb: 0, b: 0, lb: 0 },
    bat: [], bowl: [], fow: [], overs: [],
    s: null, n: null, bowler: null, lastBowler: null,
    over: [], overConceded: 0, part: { r: 0, b: 0 },
    log: [], perOver: [], // ball by ball (commentary) and runs/wickets per over (graphs)
    closed: false, why: '', target: null,
  };
}
const batter = (inn, id) => {
  let b = inn.bat.find((x) => x.id === id);
  if (!b) { b = { id, r: 0, b: 0, f4: 0, f6: 0, out: null, retired: false }; inn.bat.push(b); }
  return b;
};
const bowlerRec = (inn, id) => {
  let b = inn.bowl.find((x) => x.id === id);
  if (!b) { b = { id, balls: 0, r: 0, w: 0, m: 0, wd: 0, nb: 0, spells: 0 }; inn.bowl.push(b); }
  return b;
};

function playBall(inn, e, setup) {
  const x = e.x || '';
  const r = Number(e.r) || 0;
  const xr = Number(e.xr) || 0;
  const legal = x !== 'wd' && x !== 'nb';
  const before = inn.balls;
  const bowlerId = inn.bowler;
  const strikerId = inn.s;
  let outId = null;
  const bw = bowlerRec(inn, inn.bowler);
  if (!inn.spellCounted) { bw.spells++; inn.spellCounted = true; } // each time a player comes on to bowl
  const st = batter(inn, inn.s);
  let total = 0;
  let charged = 0; // runs against the bowler
  let label;
  if (x === 'wd') {
    const pen = (setup.wideRuns ?? 1) + xr;
    inn.ext.wd += pen; total = pen; charged = pen; bw.wd++;
    label = `${pen > 1 ? pen : ''}wd`;
  } else if (x === 'nb') {
    const pen = setup.nbRuns ?? 1;
    inn.ext.nb += pen; inn.ext.b += xr;
    st.r += r; st.b++;
    if (r === 4) st.f4++;
    if (r === 6) st.f6++;
    total = pen + r + xr; charged = pen + r; bw.nb++;
    label = `${r + xr ? r + xr : ''}nb`;
  } else if (x === 'b' || x === 'lb') {
    inn.ext[x] += xr; total = xr; st.b++;
    label = `${xr}${x}`;
  } else {
    st.r += r; st.b++;
    if (r === 4) st.f4++;
    if (r === 6) st.f6++;
    total = r; charged = r;
    label = String(r);
  }
  if (legal) { inn.balls++; bw.balls++; }
  bw.r += charged;
  inn.runs += total;
  inn.overConceded += charged;
  inn.part.r += total;
  if (legal) inn.part.b++;

  // the batters swap ends for every odd run they ran
  const ran = x === 'wd' ? xr : x === 'nb' ? r + xr : x ? xr : r;
  const boundary = !x && (r === 4 || r === 6);
  if (ran % 2 === 1 && !boundary) [inn.s, inn.n] = [inn.n, inn.s];

  if (e.w) {
    outId = e.out || st.id;
    const ob = batter(inn, outId);
    ob.out = { k: e.w, bw: BOWLER_WICKET.has(e.w) ? inn.bowler : null, f: e.f || null };
    if (BOWLER_WICKET.has(e.w)) bw.w++;
    inn.wkts++;
    if (inn.s === outId) inn.s = null;
    else if (inn.n === outId) inn.n = null;
    inn.fow.push({ runs: inn.runs, w: inn.wkts, id: outId, ov: oversText(inn.balls) });
    inn.part = { r: 0, b: 0 };
    label = label === '0' ? 'W' : `${label}+W`;
  }
  inn.over.push(label);
  const o = Math.floor(before / 6);
  inn.perOver[o] = inn.perOver[o] || { r: 0, w: 0 };
  inn.perOver[o].r += total;
  if (e.w) inn.perOver[o].w++;
  inn.log.push({
    t: 'ball', o, b: (before % 6) + 1, bowler: bowlerId, bat: strikerId, x, r, xr, total,
    w: e.w || null, out: outId, f: e.f || null, runs: inn.runs, wkts: inn.wkts, label,
  });

  // A no-ball makes the next delivery a free hit (a wide keeps it).
  if (x === 'nb') inn.freeHit = true; else if (legal) inn.freeHit = false;
  // Baby over: after 3 legal balls the first bowler stops and a second bowler finishes the over.
  if (legal && inn.baby && !inn.baby.second && inn.balls % 6 === 3) { inn.bowler = null; inn.babyWait = true; }
  if (legal && inn.balls % 6 === 0) {
    if (inn.overConceded === 0 && inn.over.length === 6 && !inn.baby) bw.m++;
    inn.overs.push({ bowler: inn.bowler, balls: inn.over, runs: inn.overConceded, ...(inn.baby ? { baby: [inn.baby.first, inn.baby.second] } : {}) });
    inn.baby = null;
    inn.over = [];
    inn.overConceded = 0;
    inn.lastBowler = inn.bowler;
    inn.bowler = null;
    [inn.s, inn.n] = [inn.n, inn.s];
  }
}

function closeCheck(inn, setup) {
  if (inn.closed) return;
  if (inn.target && inn.runs >= inn.target) { inn.closed = true; inn.why = 'target'; return; }
  if (inn.wkts >= inn.maxWkts) { inn.closed = true; inn.why = 'all out'; return; }
  if (inn.balls >= (setup.overs || 6) * 6) { inn.closed = true; inn.why = 'overs'; }
}

// The whole match worked out from the events.
export function cricket(m) {
  const { setup, ev } = sheetOf(m);
  const first = setup?.bat || 'a';
  const inns = [newInnings(first, setup), newInnings(other(first), setup)];
  let i = 0;
  if (setup?.bat) {
    for (const e of ev) {
      if (inns[i].closed) {
        if (i === 1) break;
        i = 1;
        inns[1].target = inns[0].runs + 1;
      }
      const inn = inns[i];
      if (e.t === 'bat') {
        if (!inn.bat.some((x) => x.id === e.id)) inn.log.push({ t: 'bat', id: e.id });
        const b = batter(inn, e.id);
        b.retired = false;
        const end = e.end === 'n' ? 'n' : 's';
        const alt = end === 's' ? 'n' : 's';
        if (!inn[end]) inn[end] = e.id;
        else if (!inn[alt]) inn[alt] = e.id;
      } else if (e.t === 'bowl') {
        inn.log.push({ t: 'bowl', id: e.id, o: Math.floor(inn.balls / 6), ...(e.baby || inn.babyWait ? { baby: true } : {}) });
        if (inn.babyWait) { inn.baby.second = e.id; inn.babyWait = false; }
        else inn.baby = e.baby ? { first: e.id, second: null } : null;
        inn.bowler = e.id;
        inn.spellCounted = false;
        bowlerRec(inn, e.id);
      } else if (e.t === 'swap') [inn.s, inn.n] = [inn.n, inn.s];
      else if (e.t === 'retire') {
        const b = batter(inn, e.id);
        b.retired = true;
        if (inn.s === e.id) inn.s = null; else if (inn.n === e.id) inn.n = null;
      } else if (e.t === 'end') { inn.closed = true; inn.why = 'closed'; } else if (e.t === 'ball') playBall(inn, e, setup);
      closeCheck(inn, setup);
    }
    if (inns[0].closed && i === 0) { i = 1; inns[1].target = inns[0].runs + 1; }
  }
  const cur = inns[i];
  const done = inns[1].closed;
  let need = null;
  if (!setup?.bat) need = 'setup';
  else if (done) need = null;
  else if (!cur.s || !cur.n) need = 'batter';
  else if (!cur.bowler) need = 'bowler';
  else need = 'ball';
  let winner = null, tie = false, note = '';
  if (done) {
    const [A, B] = inns;
    if (B.runs >= B.target) {
      winner = B.side;
      const w = B.maxWkts - B.wkts;
      const left = (setup.overs || 6) * 6 - B.balls;
      note = `won by ${w} wicket${w === 1 ? '' : 's'}${left ? ` (${left} ball${left === 1 ? '' : 's'} left)` : ''}`;
    } else if (B.runs === A.runs) { tie = true; note = 'Match tied'; } else {
      winner = A.side;
      const d = A.runs - B.runs;
      note = `won by ${d} run${d === 1 ? '' : 's'}`;
    }
  }
  return { inns, i, cur, need, done, winner, tie, note, setup };
}

export const inningsScore = (inn) => `${inn.runs}/${inn.wkts} (${oversText(inn.balls)})`;
export const runRate = (runs, balls) => (balls ? (runs * 6 / balls).toFixed(2) : '0.00');
export const extrasTotal = (inn) => inn.ext.wd + inn.ext.nb + inn.ext.b + inn.ext.lb;

// "c Arjun b Neha", "run out (Ravi)", "not out"
export function howOut(b, name) {
  if (b.retired && !b.out) return 'retired';
  if (!b.out) return 'not out';
  const { k, bw, f } = b.out;
  const n = (id) => (id ? name(id) : '');
  if (k === 'bowled') return `b ${n(bw)}`;
  if (k === 'caught') return f && f === bw ? `c & b ${n(bw)}` : `c ${n(f) || '?'} b ${n(bw)}`;
  if (k === 'lbw') return `lbw b ${n(bw)}`;
  if (k === 'stumped') return `st ${n(f) || '?'} b ${n(bw)}`;
  if (k === 'hitwicket') return `hit wicket b ${n(bw)}`;
  if (k === 'runout') return `run out${f ? ` (${n(f)})` : ''}`;
  return k;
}

// ── Badminton (rally scoring) ───────────────────────
export function rally(m) {
  const { setup, ev } = sheetOf(m);
  const to = setup?.to || 21, cap = setup?.cap || 30, games = setup?.games || 1;
  const need = Math.floor(games / 2) + 1;
  const gs = [{ a: 0, b: 0, w: null }];
  const won = { a: 0, b: 0 };
  let server = setup?.serve || 'a';
  let done = false, winner = null;
  for (const e of ev) {
    if (done || e.t !== 'pt') continue;
    const g = gs[gs.length - 1];
    g[e.w]++;
    server = e.w;
    const hi = Math.max(g.a, g.b), lo = Math.min(g.a, g.b);
    if ((hi >= to && hi - lo >= 2) || hi >= cap) {
      g.w = e.w;
      won[e.w]++;
      if (won[e.w] >= need) { done = true; winner = e.w; } else gs.push({ a: 0, b: 0, w: null });
    }
  }
  const g = gs[gs.length - 1];
  const point = !done && (() => { // game point / match point
    const lead = g.a > g.b ? 'a' : g.b > g.a ? 'b' : null;
    if (!lead) return null;
    const hi = g[lead], lo = g[other(lead)];
    if (!((hi + 1 >= to && hi + 1 - lo >= 2) || hi + 1 >= cap)) return null;
    return { side: lead, match: won[lead] + 1 >= need };
  })();
  return { gs, won, need, done, winner, server, to, cap, games, point };
}

// ── Carrom ──────────────────────────────────────────
export const COIN_PTS = { w: 2, k: 1, q: 5 };
// Coins pocketed by each player: { id: { w, k, q, pts } }
export function carromCoins(m) {
  const out = {};
  for (const e of sheetOf(m).ev || []) {
    if (!['coin', 'foul'].includes(e.t) || !e.p) continue;
    const x = out[e.p] || (out[e.p] = { w: 0, k: 0, q: 0, f: 0, pts: 0 });
    if (e.t === 'foul') { x.f++; continue; }
    x[e.c]++; x.pts += COIN_PTS[e.c] || 0;
  }
  return out;
}
export function carrom(m) {
  const { setup, ev } = sheetOf(m);
  const to = setup?.to ?? 0;
  const tot = { a: 0, b: 0 };
  const boards = [];
  let done = false, winner = null, cur = null;
  const reached = (w) => { if (to > 0 && (tot.a >= to || tot.b >= to)) { done = true; winner = tot.a === tot.b ? w : tot.a > tot.b ? 'a' : 'b'; } };
  for (const e of ev) {
    if (done) continue;
    const open = () => (cur = cur || { pa: 0, pb: 0, q: '', qPend: '', coins: [], fouls: { a: 0, b: 0 }, blacks: { a: 0, b: 0 }, due: { a: 0, b: 0 }, back: { a: 0, b: 0 } });
    const queenBack = () => { if (cur?.qPend) { cur.coins.push({ t: 'qback', s: cur.qPend }); cur.qPend = ''; } };
    if (e.t === 'qback') { if (cur) queenBack(); continue; }
    if (cur?.qPend) { // the queen is waiting for its cover
      if (e.t === 'coin' && e.s === cur.qPend && (e.c === 'w' || e.c === 'k')) {
        cur[`p${e.s}`] += COIN_PTS.q; tot[e.s] += COIN_PTS.q; cur.q = e.s;
        cur.coins.push({ t: 'coin', s: e.s, c: 'q', cover: true });
        cur.qPend = '';
      } else queenBack();
    }
    if (e.t === 'coin') { // white 2, black 1, queen (covered) 5
      open();
      if (e.c === 'k' && cur.due[e.s] > 0) { // owed a black: this one goes back instead of scoring
        cur.due[e.s]--; cur.back[e.s]++;
        cur.coins.push({ ...e, back: true });
        continue;
      }
      if (e.c === 'q') { cur.qPend = e.s; cur.coins.push({ ...e, pend: true }); continue; }
      const v = COIN_PTS[e.c] || 0;
      cur[`p${e.s}`] += v; tot[e.s] += v;
      if (e.c === 'k') cur.blacks[e.s]++;
      cur.coins.push(e);
      continue;
    }
    if (e.t === 'foul') { // striker pocketed
      open();
      const n = ++cur.fouls[e.s];
      let pen = '';
      if (n >= 2) {
        if (cur.blacks[e.s] > 0) { cur.blacks[e.s]--; cur[`p${e.s}`] -= 1; tot[e.s] -= 1; cur.back[e.s]++; pen = 'back'; } else { cur.due[e.s]++; pen = 'due'; }
      }
      cur.coins.push({ ...e, n, pen });
      continue;
    }
    if (e.t === 'bend') {
      if (!cur) continue;
      queenBack();
      const w = cur.pa > cur.pb ? 'a' : cur.pb > cur.pa ? 'b' : '';
      boards.push({ t: 'board', w, pa: cur.pa, pb: cur.pb, p: Math.max(cur.pa, cur.pb), q: cur.q, coins: cur.coins, fouls: cur.fouls, back: cur.back, a: tot.a, b: tot.b });
      cur = null;
      reached(w);
      continue;
    }
    if (e.t !== 'board') continue;
    const pa = e.pa ?? (e.w === 'a' ? e.p : 0), pb = e.pb ?? (e.w === 'b' ? e.p : 0);
    const w = e.w || (pa > pb ? 'a' : 'b');
    tot.a += pa; tot.b += pb;
    boards.push({ ...e, w, pa, pb, p: Math.max(pa, pb), a: tot.a, b: tot.b });
    reached(w);
  }
  return { tot, boards, to, done, winner, cur };
}

// ── Chess ───────────────────────────────────────────
export function chess(m) {
  const e = (sheetOf(m).ev || []).find((x) => x.t === 'res');
  const w = e ? (e.w === 'd' ? 'draw' : e.w) : null;
  return { done: !!e, winner: w };
}

// ── The same summary for every game ─────────────────
// done: the scorer's events decide the match · winner 'a' | 'b' | 'draw' | null
export function summary(m) {
  if (m.game === 'Cricket') {
    const c = cricket(m);
    const [x, y] = c.inns;
    const by = { [x.side]: x, [y.side]: y };
    const txt = (inn) => (inn.balls || inn.runs || inn.wkts || inn.closed ? `${inn.runs}/${inn.wkts} (${oversText(inn.balls)})` : '');
    return { done: c.done, winner: c.winner, tie: c.tie, scoreA: txt(by.a), scoreB: txt(by.b), note: c.note };
  }
  if (m.game === 'Badminton') {
    const r = rally(m);
    const list = r.gs.filter((g) => g.a || g.b).map((g) => `${g.a}-${g.b}`).join(', ');
    const d = Math.abs(r.gs[0].a - r.gs[0].b);
    if (r.games === 1) return { done: r.done, winner: r.winner, scoreA: String(r.gs[0].a), scoreB: String(r.gs[0].b), note: r.done && d ? `won by ${d} point${d === 1 ? '' : 's'}` : '' };
    return { done: r.done, winner: r.winner, scoreA: String(r.won.a), scoreB: String(r.won.b), note: list ? `Games ${list}` : '' };
  }
  if (m.game === 'Carrom') {
    const c = carrom(m);
    return { done: c.done, winner: c.winner, scoreA: String(c.tot.a), scoreB: String(c.tot.b), note: c.boards.length ? `${c.boards.length} board${c.boards.length === 1 ? '' : 's'}` : '' };
  }
  const c = chess(m);
  const pts = (side) => (c.winner === 'draw' ? '½' : c.winner === side ? '1' : c.winner ? '0' : '');
  return { done: c.done, winner: c.winner, scoreA: pts('a'), scoreB: pts('b'), note: '' };
}

// Cricket: the innings' last over must go to a woman if no woman has bowled yet (and one is in the XI).
export function womanOverNeeded(s, st, inn) {
  const fielding = st[other(inn.side)] || [];
  if (!fielding.some((id) => isWoman(s, id))) return false;
  if (inn.bowl.some((b) => b.balls > 0 && isWoman(s, b.id))) return false;
  return Math.floor(inn.balls / 6) >= (st.overs || 6) - 1;
}

// ── Checking a scorer's tap before it is saved ──────
export function checkEvent(m, raw, s = null) {
  const e = raw || {};
  const st = sheetOf(m).setup;
  if (!st) throw new Error('Pick the players first');
  if (m.game === 'Chess') {
    if (e.t !== 'res' || !['a', 'b', 'd'].includes(e.w)) throw new Error('Choose the result');
    if (chess(m).done) throw new Error('This game already has a result');
    return { t: 'res', w: e.w };
  }
  if (m.game === 'Carrom') {
    const cm = carrom(m);
    if (cm.done) throw new Error(`The game is over: a side has reached ${st.to}`);
    if (e.t === 'coin') {
      if (!['a', 'b'].includes(e.s) || !COIN_PTS[e.c]) throw new Error('Tap a white, black or queen button');
      if (e.c === 'q' && (cm.cur?.q || cm.cur?.qPend)) throw new Error('The queen is already covered or waiting for its cover on this board');
      return { t: 'coin', s: e.s, c: e.c, p: (st[e.s] || []).includes(e.p) ? e.p : '' };
    }
    if (e.t === 'qback') {
      if (!cm.cur?.qPend) throw new Error('No queen is waiting for a cover');
      return { t: 'qback' };
    }
    if (e.t === 'foul') {
      if (!['a', 'b'].includes(e.s)) throw new Error('Whose striker fell?');
      return { t: 'foul', s: e.s, p: (st[e.s] || []).includes(e.p) ? e.p : '' };
    }
    if (e.t === 'bend') {
      if (!cm.cur) throw new Error('Tap the coins pocketed on this board first');
      return { t: 'bend' };
    }
    if (e.t !== 'board') throw new Error('Enter the board points');
    if (cm.cur) throw new Error('End the board being tapped first, or undo its coins');
    if (e.pa !== undefined || e.pb !== undefined) { // points for both teams
      const pa = Math.round(Number(e.pa) || 0), pb = Math.round(Number(e.pb) || 0);
      if (pa < 0 || pb < 0 || pa > 40 || pb > 40) throw new Error('Board points must be from 0 to 40');
      if (pa === pb) throw new Error(pa ? 'Both teams cannot have the same points: one team wins the board' : 'Enter the points for the board');
      return { t: 'board', pa, pb, q: ['a', 'b'].includes(e.q) ? e.q : '' };
    }
    if (!['a', 'b'].includes(e.w)) throw new Error('Choose who won the board');
    const p = Math.round(Number(e.p));
    if (!(p >= 1 && p <= 40)) throw new Error('Board points must be from 1 to 40');
    return { t: 'board', w: e.w, p, q: !!e.q };
  }
  if (m.game === 'Badminton') {
    if (e.t !== 'pt' || !['a', 'b'].includes(e.w)) throw new Error('Tap the side that won the rally');
    if (rally(m).done) throw new Error('The match is over');
    return { t: 'pt', w: e.w };
  }
  // Cricket
  const c = cricket(m);
  if (c.done) throw new Error('The match is over');
  const inn = c.cur;
  const batting = st[inn.side] || [];
  const bowling = st[other(inn.side)] || [];
  if (e.t === 'bat') {
    if (!batting.includes(e.id)) throw new Error('Pick a batter from the batting team');
    const b = inn.bat.find((x) => x.id === e.id);
    if (b && (b.out || [inn.s, inn.n].includes(e.id))) throw new Error('That batter has already batted');
    if (inn.s && inn.n) throw new Error('Both batters are already in');
    const end = e.end === 'n' && !inn.n ? 'n' : !inn.s ? 's' : 'n';
    return { t: 'bat', id: e.id, end };
  }
  if (e.t === 'bowl') {
    if (!bowling.includes(e.id)) throw new Error('Pick a bowler from the fielding team');
    const half = !!inn.babyWait; // the second half of a baby over
    if (inn.over.length && !half) throw new Error('The over has started: finish it first');
    if (half && e.id === inn.baby?.first) throw new Error('Pick a different bowler for the last 3 balls of the baby over');
    if (!half && e.id === inn.lastBowler) throw new Error('A bowler cannot bowl two overs in a row');
    const max = st.maxPerBowler || 0;
    const done = inn.bowl.find((x) => x.id === e.id)?.spells || 0; // times this player has come on to bowl
    if (max && done >= max) throw new Error(max === 1 ? 'Each player bowls only once in a match (a full over or half a baby over)' : `Each bowler can bowl at most ${max} overs`);
    if (!half && s && womanOverNeeded(s, st, inn) && !isWoman(s, e.id)) throw new Error('Rule: at least 1 over must be bowled by a woman. This is the last over, so pick a woman bowler.');
    return half ? { t: 'bowl', id: e.id } : { t: 'bowl', id: e.id, ...(e.baby ? { baby: true } : {}) };
  }
  if (e.t === 'swap') { if (!inn.s && !inn.n) throw new Error('No batters in'); return { t: 'swap' }; }
  if (e.t === 'end') return { t: 'end' };
  if (e.t === 'retire') {
    if (![inn.s, inn.n].includes(e.id)) throw new Error('Pick a batter who is in');
    return { t: 'retire', id: e.id };
  }
  if (e.t !== 'ball') throw new Error('Unknown action');
  if (c.need === 'batter') throw new Error('Choose the new batter first');
  if (c.need === 'bowler') throw new Error('Choose the bowler for this over first');
  const x = ['', 'wd', 'nb', 'b', 'lb'].includes(e.x || '') ? e.x || '' : null;
  if (x === null) throw new Error('Unknown extra');
  const r = int(e.r, 0, 7, 0), xr = int(e.xr, 0, 7, 0);
  if ((x === 'wd' || x === 'b' || x === 'lb') && r) throw new Error('No runs off the bat on a wide, bye or leg bye');
  if ((x === 'b' || x === 'lb') && !xr) throw new Error('How many byes?');
  const out = { t: 'ball', r, x, xr };
  if (e.w) {
    if (!HOW_OUT[e.w]) throw new Error('Choose how the batter is out');
    if (x === 'wd' && !['stumped', 'runout', 'hitwicket'].includes(e.w)) throw new Error('Off a wide, only stumped, run out or hit wicket');
    if (x === 'nb' && e.w !== 'runout') throw new Error('Off a no-ball, only run out');
    if ((x === 'b' || x === 'lb') && e.w !== 'runout') throw new Error('Off a bye, only run out');
    const who = e.w === 'runout' ? e.out : inn.s;
    if (![inn.s, inn.n].includes(who)) throw new Error('Choose which batter is out');
    if (FIELDER_WICKET.has(e.w) && e.f && !bowling.includes(e.f)) throw new Error('The fielder must be from the fielding team');
    if (e.w === 'caught' && !e.f) throw new Error('Who took the catch?');
    Object.assign(out, { w: e.w, out: who, f: FIELDER_WICKET.has(e.w) ? e.f || null : null });
  }
  return out;
}

// ── Can this result be changed? (nothing built on it has started) ──
export function dependentsStarted(s, m) {
  return (s.matches || []).find((k) => k.game === m.game && k.id !== m.id && k.status !== 'scheduled' && ['aFrom', 'bFrom'].some((f) => {
    const src = k[f] || '';
    return src === `W:${m.id}` || src === `L:${m.id}` || (m.stage === 'league' && src.startsWith('R:'));
  }));
}

// Who plays this match, once the earlier results are in. Teams from the league
// table (R:n) are worked out on the scorer's screen and checked loosely here.
function knownSide(s, m, side, depth = 0) {
  if (m[side]) return m[side];
  const src = m[`${side}From`] || '';
  const [kind, ref] = src.split(':');
  if (kind === 'W' || kind === 'L') {
    const from = findMatch(s, ref);
    if (!from || from.status !== 'done' || !['a', 'b'].includes(from.winner) || depth > 8) return null;
    return knownSide(s, from, kind === 'W' ? from.winner : other(from.winner), depth + 1);
  }
  return kind === 'R' ? undefined : null; // undefined: decided by the table
}

// ── Scorer actions (used by the server and by the offline copy) ──
export function scoreOp(s, body) {
  const m = findMatch(s, body.matchId);
  if (!m) throw new Error('Match not found');
  const sheet = () => { if (!m.sheet) m.sheet = { setup: null, ev: [] }; return m.sheet; };
  const len = m.sheet?.ev?.length || 0;
  const sameLength = () => {
    if (Number(body.n) !== len) {
      const err = new Error('Someone else is scoring this match too: the screen has been refreshed. Check the score and tap again.');
      err.conflict = true;
      throw err;
    }
  };
  switch (body.op) {
    case 'start': {
      if (m.status === 'live') return 'Already live';
      if (m.status === 'done') throw new Error(`${m.label} already has a result`);
      const teams = new Set((s.teams || []).map((t) => t.id));
      const pick = {};
      for (const side of ['a', 'b']) {
        const known = knownSide(s, m, side);
        if (known === null) throw new Error('Both teams must be known before the match starts');
        if (known === undefined) { // from the league table: every league match must be over
          const league = (s.matches || []).filter((k) => k.game === m.game && k.stage === 'league');
          if (!league.length || league.some((k) => k.status !== 'done')) throw new Error('The league is not finished yet');
          if (!teams.has(body[side])) throw new Error('Both teams must be known before the match starts');
          pick[side] = body[side];
        } else pick[side] = known;
      }
      if (pick.a === pick.b) throw new Error('A team cannot play itself');
      Object.assign(m, { a: pick.a, b: pick.b, status: 'live', startedAt: Date.now() });
      return 'Match is live';
    }
    case 'setup': {
      if (m.status !== 'live') throw new Error('Start the match first');
      const setup = cleanSetup(s, m, body.setup || {}, !!body.admin);
      sheet().setup = setup;
      return 'Players saved';
    }
    case 'ev': {
      if (m.status !== 'live') throw new Error('This match is not live');
      sameLength();
      const e = checkEvent(m, body.ev, s);
      sheet().ev.push(e);
      return null;
    }
    case 'undo': {
      if (m.status !== 'live') throw new Error('This match is not live');
      sameLength();
      if (!len) throw new Error('Nothing to undo');
      m.sheet.ev.pop();
      return 'Undone';
    }
    case 'finish': {
      if (m.status !== 'live') throw new Error('This match is not live');
      if (!m.sheet?.setup) throw new Error('Pick the players first');
      const sm = summary(m);
      let w = sm.winner;
      const asked = ['a', 'b', 'draw'].includes(body.winner) ? body.winner : null;
      let timeUp = false;
      if (m.game === 'Carrom' && !sm.done && !asked) {
        const t = carrom(m).tot;
        if (t.a === t.b) throw new Error('Scores are level: play the queen and follow-up tie-break, then choose the winner');
        w = t.a > t.b ? 'a' : 'b'; timeUp = true;
      } else if (!sm.done || sm.tie) {
        if (!asked) throw new Error(sm.tie ? 'Tied: choose the winner of the super over' : 'The match is not finished: choose the winner (e.g. time up)');
        w = asked;
      }
      if (w === 'draw' && m.stage !== 'league') throw new Error(`The ${m.label} needs a winner`);
      const extra = String(body.note || '').trim().slice(0, 140);
      const note = [timeUp ? `won by ${Math.abs(carrom(m).tot.a - carrom(m).tot.b)} point${Math.abs(carrom(m).tot.a - carrom(m).tot.b) === 1 ? '' : 's'}` : sm.done && !sm.tie ? sm.note : sm.tie ? 'Tied, won the super over' : 'Finished early', extra].filter(Boolean).join(' · ');
      Object.assign(m, {
        status: 'done', winner: w, scoreA: sm.scoreA, scoreB: sm.scoreB, note, doneAt: Date.now(), resultId: uid(),
      });
      if (m.game === 'Badminton') { const r = rally(m); m.pts = r.gs.reduce((t, g) => ({ a: t.a + g.a, b: t.b + g.b }), { a: 0, b: 0 }); }
      if (m.game === 'Carrom') m.pts = { ...carrom(m).tot };
      if (body.mom !== undefined) setMom(m, body.mom);
      return 'Result saved';
    }
    case 'reopen': {
      if (m.status !== 'done') throw new Error('This match has no result');
      const busy = dependentsStarted(s, m);
      if (busy) throw new Error(`${busy.label} has already started with the teams from this result`);
      Object.assign(m, { status: 'live', winner: null, resultId: null, scoreA: '', scoreB: '', note: '' });
      return 'Match reopened for scoring';
    }
    case 'reset': { // back to an upcoming match: result, players and every point or ball scored are removed
      if (m.status === 'scheduled' && !m.sheet) return 'Nothing to reset';
      if (m.status === 'done') {
        const busy = dependentsStarted(s, m);
        if (busy) throw new Error(`${busy.label} has already started with the teams from this result. Reset that match first.`);
      }
      delete m.sheet; delete m.mom; delete m.startedAt; delete m.doneAt;
      Object.assign(m, { status: 'scheduled', winner: null, resultId: null, scoreA: '', scoreB: '', note: '' });
      for (const side of ['a', 'b']) if (m[`${side}From`]) m[side] = null; // teams from earlier results are worked out again
      return `${m.label} reset: back to upcoming`;
    }
    case 'mom': {
      setMom(m, body.mom);
      return body.mom ? 'Player of the match saved' : 'Player of the match removed';
    }
    default:
      throw new Error('Unknown scoring action');
  }
}

function setMom(m, id) {
  if (!id) { delete m.mom; return; }
  const st = m.sheet?.setup;
  if (!st || ![...(st.a || []), ...(st.b || [])].includes(id)) throw new Error('The player of the match must have played in it');
  m.mom = id;
}

// ── Short live score for cards and tickers ─────────
export function liveLine(m, teamName) {
  if (!m.sheet?.setup) return '';
  if (m.game === 'Cricket') {
    const c = cricket(m);
    const inn = c.cur;
    if (!inn.balls && !inn.runs && c.i === 0) return `${teamName(inn.side)} batting first`;
    let t = `${teamName(inn.side)} ${inn.runs}/${inn.wkts} (${oversText(inn.balls)})`;
    if (c.i === 1 && !c.done) {
      const left = (c.setup.overs || 6) * 6 - inn.balls;
      t += ` · need ${Math.max(0, inn.target - inn.runs)} off ${left}`;
    }
    return t;
  }
  if (m.game === 'Badminton') {
    const r = rally(m);
    const g = r.gs[r.gs.length - 1];
    return `${r.games > 1 ? `Games ${r.won.a}–${r.won.b} · Game ${r.gs.length}: ` : ''}${g.a}–${g.b}`;
  }
  if (m.game === 'Carrom') {
    const c = carrom(m);
    return `${c.tot.a}–${c.tot.b}${c.boards.length ? ` · after ${c.boards.length} board${c.boards.length === 1 ? '' : 's'}` : ''}${c.to ? ` · first to ${c.to}` : ` · 15-minute match`}`;
  }
  return 'Game in progress';
}

// ── Statistics & awards ─────────────────────────────
const sideOfPlayer = (m, id) => (m.sheet?.setup?.a?.includes(id) ? 'a' : m.sheet?.setup?.b?.includes(id) ? 'b' : null);
const blankStats = (p) => ({
  id: p.id, team: p.team, gender: p.gender,
  chess: { p: 0, w: 0, d: 0, l: 0, pts: 0 },
  carrom: { p: 0, w: 0, l: 0, d: 0, pf: 0, pa: 0 },
  bad: { p: 0, w: 0, l: 0, pf: 0, pa: 0 },
  cr: { m: 0, inn: 0, r: 0, b: 0, f4: 0, f6: 0, outs: 0, hs: 0, hsNo: false, bb: 0, rc: 0, wk: 0, ct: 0, st: 0, ro: 0, best: null, mom: 0, impact: 0 },
  mvp: 0, played: new Set(),
});

// Cricket impact for one match: 1 per run, 20 per wicket, 10 per catch, stumping or run-out.
export function cricketImpact(m) {
  const c = cricket(m);
  const imp = new Map();
  const add = (id, n) => id && imp.set(id, (imp.get(id) || 0) + n);
  c.inns.forEach((inn) => {
    inn.bat.forEach((b) => add(b.id, b.r));
    inn.bowl.forEach((b) => add(b.id, 20 * b.w));
    inn.bat.forEach((b) => { if (b.out && FIELDER_WICKET.has(b.out.k) && b.out.f) add(b.out.f, 10); });
  });
  return imp;
}

// MVP points across every game (shown on the Awards page):
export const MVP_POINTS = { win: 3, draw: 1, perRuns: 10, wicket: 2, field: 1, mom: 3 };

export function playerStats(s) {
  const map = new Map((s.players || []).filter((p) => p.team).map((p) => [p.id, blankStats(p)]));
  const get = (id) => map.get(id);
  const pairs = { Carrom: new Map(), Badminton: new Map() };
  for (const m of s.matches || []) {
    const st = m.sheet?.setup;
    if (!st || m.status === 'scheduled' || m.stage === 'practice') continue; // practice never counts
    const done = m.status === 'done';
    const res = (side) => (!done ? null : m.winner === 'draw' ? 'd' : m.winner === side ? 'w' : 'l');
    for (const side of ['a', 'b']) (st[side] || []).forEach((id) => get(id)?.played.add(m.game));
    if (m.game === 'Chess' && done) {
      for (const side of ['a', 'b']) (st[side] || []).forEach((id) => {
        const x = get(id)?.chess; if (!x) return;
        const r = res(side); x.p++; x[r]++; x.pts += r === 'w' ? 1 : r === 'd' ? 0.5 : 0;
      });
    }
    if ((m.game === 'Carrom' || m.game === 'Badminton') && done) {
      const pts = m.game === 'Carrom' ? carrom(m).tot : (() => { const r = rally(m); return r.gs.reduce((t, g) => ({ a: t.a + g.a, b: t.b + g.b }), { a: 0, b: 0 }); })();
      for (const side of ['a', 'b']) {
        const r = res(side);
        const key = m.game === 'Carrom' ? 'carrom' : 'bad';
        (st[side] || []).forEach((id) => {
          const x = get(id)?.[key]; if (!x) return;
          x.p++; x[r] = (x[r] || 0) + 1; x.pf += pts[side]; x.pa += pts[other(side)];
        });
        if ((st[side] || []).length === 2) {
          const k = [...st[side]].sort().join('+');
          const pr = pairs[m.game].get(k) || { ids: [...st[side]].sort(), team: m[side], p: 0, w: 0, l: 0, d: 0, pf: 0, pa: 0 };
          pr.p++; pr[r]++; pr.pf += pts[side]; pr.pa += pts[other(side)];
          pairs[m.game].set(k, pr);
        }
      }
    }
    if (m.game === 'Cricket') {
      const c = cricket(m);
      const seen = new Set();
      c.inns.forEach((inn) => {
        inn.bat.forEach((b) => {
          const x = get(b.id)?.cr; if (!x) return;
          x.inn++; x.r += b.r; x.b += b.b; x.f4 += b.f4; x.f6 += b.f6;
          if (b.out) x.outs++;
          if (b.r > x.hs || (b.r === x.hs && !b.out)) { x.hs = b.r; x.hsNo = !b.out; }
        });
        inn.bowl.forEach((b) => {
          const x = get(b.id)?.cr; if (!x) return;
          x.bb += b.balls; x.rc += b.r; x.wk += b.w;
          if (!x.best || b.w > x.best.w || (b.w === x.best.w && b.r < x.best.r)) x.best = { w: b.w, r: b.r };
        });
        inn.bat.forEach((b) => {
          if (!b.out?.f) return;
          const x = get(b.out.f)?.cr; if (!x) return;
          if (b.out.k === 'caught') x.ct++; else if (b.out.k === 'stumped') x.st++; else if (b.out.k === 'runout') x.ro++;
        });
      });
      for (const side of ['a', 'b']) (st[side] || []).forEach((id) => { if (!seen.has(id)) { seen.add(id); const x = get(id)?.cr; if (x) x.m++; } });
      cricketImpact(m).forEach((n, id) => { const x = get(id)?.cr; if (x) x.impact += n; });
      if (m.mom && get(m.mom)) get(m.mom).cr.mom++;
    }
  }
  const P = MVP_POINTS;
  map.forEach((x) => {
    const c = x.cr;
    x.mvp = Math.round(10 * (
      P.win * (x.chess.w + x.carrom.w + x.bad.w) + P.draw * (x.chess.d + (x.carrom.d || 0))
      + c.r / P.perRuns + P.wicket * c.wk + P.field * (c.ct + c.st + c.ro) + P.mom * c.mom)) / 10;
    x.played = [...x.played];
  });
  return { players: map, pairs };
}

// Players of one side who are women (rule 17: every sport needs a woman from each team).
export function womenCheck(s, game) {
  const female = new Set((s.players || []).filter((p) => p.gender === 'F').map((p) => p.id));
  const out = Object.fromEntries((s.teams || []).map((t) => [t.id, new Set()]));
  for (const m of s.matches || []) {
    if (m.game !== game || !m.sheet?.setup || m.status === 'scheduled' || m.stage === 'practice') continue;
    for (const side of ['a', 'b']) (m.sheet.setup[side] || []).forEach((id) => { if (female.has(id) && out[m[side]]) out[m[side]].add(id); });
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}

export const scoringActions = {
  allowRepeat(s, { game, player }) {
    if (!ONE_MATCH_GAMES.includes(game)) throw new Error('Pick Chess, Carrom or Badminton');
    if (!(s.players || []).some((p) => p.id === player && p.team)) throw new Error('Pick a player');
    s.repeatOK = s.repeatOK || {};
    const list = new Set(s.repeatOK[game] || []);
    list.add(player);
    s.repeatOK[game] = [...list];
  },
  stopRepeat(s, { game, player }) {
    if (s.repeatOK?.[game]) s.repeatOK[game] = s.repeatOK[game].filter((id) => id !== player);
  },
  saveRules(s, data) {
    const r = scoreRules(s);
    const n = (v, lo, hi, d) => int(v, lo, hi, d);
    s.scoreRules = {
      Chess: { minutes: n(data.chess_minutes, 0, 300, r.Chess.minutes) },
      Carrom: { to: n(data.carrom_to, 0, 200, r.Carrom.to) },
      Badminton: {
        to: n(data.bad_to, 1, 99, r.Badminton.to), cap: n(data.bad_cap, 1, 99, r.Badminton.cap), games: [1, 3, 5].includes(Number(data.bad_games)) ? Number(data.bad_games) : r.Badminton.games,
        finalTo: n(data.bad_finalTo, 1, 99, r.Badminton.finalTo), finalCap: n(data.bad_finalCap, 1, 99, r.Badminton.finalCap), finalGames: [1, 3, 5].includes(Number(data.bad_finalGames)) ? Number(data.bad_finalGames) : r.Badminton.finalGames,
      },
      Cricket: {
        overs: n(data.cr_overs, 1, 50, r.Cricket.overs), players: n(data.cr_players, 2, 11, r.Cricket.players),
        maxPerBowler: n(data.cr_maxPerBowler, 0, 50, r.Cricket.maxPerBowler), wideRuns: n(data.cr_wideRuns, 0, 5, r.Cricket.wideRuns), nbRuns: n(data.cr_nbRuns, 0, 5, r.Cricket.nbRuns),
      },
    };
  },
  addAward(s, { title, player, team, note }) {
    const t = String(title || '').trim().slice(0, 60);
    if (!t) throw new Error('Give the award a name, e.g. Best Catch');
    if (player && !(s.players || []).some((p) => p.id === player)) throw new Error('Unknown player');
    if (team && !(s.teams || []).some((x) => x.id === team)) throw new Error('Unknown team');
    if (!player && !team) throw new Error('Choose a player or a team');
    s.awards = [...(s.awards || []), { id: uid(), title: t, player: player || null, team: team || (s.players.find((p) => p.id === player)?.team ?? null), note: String(note || '').trim().slice(0, 140), t: Date.now() }];
  },
  deleteAward(s, id) { s.awards = (s.awards || []).filter((a) => a.id !== id); },
  clearSheet(s, id) {
    const m = findMatch(s, id);
    if (!m) throw new Error('Match not found');
    if (m.status === 'done') throw new Error('Clear the result first');
    delete m.sheet;
    delete m.mom;
  },
};

// ── Squad changes after the auction: a player leaves, a new player joins ──
export const squadActions = {
  markLeft(s, id) {
    const p = (s.players || []).find((x) => x.id === id);
    if (!p || !p.team || !['sold', 'assigned'].includes(p.status)) throw new Error('Pick a player who is in a team');
    p.wasStatus = p.status;
    p.status = 'left';
    p.leftAt = Date.now();
  },
  rejoin(s, id) {
    const p = (s.players || []).find((x) => x.id === id);
    if (!p || p.status !== 'left') throw new Error('This player has not left');
    p.status = p.wasStatus || 'assigned';
    delete p.leftAt;
  },
  addLate(s, data) {
    const name = String(data.name || '').trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('Enter the new player\'s name');
    if ((s.players || []).some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already in the list`);
    const team = (s.teams || []).find((t) => t.id === data.team);
    if (!team) throw new Error('Choose the team');
    const gender = data.gender === 'F' ? 'F' : data.gender === 'M' ? 'M' : '';
    if (!gender) throw new Error('Choose male or female');
    s.players.push({ id: uid(), name, gender, dept: '', role: '', games: [], basePrice: 0, note: String(data.note || '').trim(), status: 'assigned', team: team.id, price: 0, late: true, joinedAt: Date.now() });
  },
};
