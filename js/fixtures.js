// Fixtures & results: creating the draw for each game, entering results and
// working out league tables and game winners. Actions mutate a draft copy of
// the state and throw an Error with a friendly message when not allowed.
//
// A match's two sides ("a" and "b") are either a team id, or a source that is
// filled in once it is known:  W:<matchId> winner of a match,
// L:<matchId> loser of a match,  R:<n> team ranked n in the league table.

import { GAMES, uid } from './auction.js?v=20270102a';

export const FORMATS = {
  chit_playoff: { label: 'Chit draw + 3rd place & Final', help: 'Each team plays a set number of games (5 by default) against opponents drawn by chit. Then 3rd place (3rd vs 4th in the table) and the Final (1st vs 2nd).' },
  double_playoff: { label: 'Double league + 3rd place & Final', help: 'Every team plays every other team twice (12 matches). Then 3rd place (3rd vs 4th in the table) and the Final (1st vs 2nd).' },
  league_playoff: { label: 'League + 3rd place & Final', help: 'Every team plays every other team once (6 matches). Then 3rd place (3rd vs 4th) and the Final (1st vs 2nd).' },
  league_final: { label: 'League + Final', help: 'Every team plays every other team once (6 matches). The top two in the table play the Final.' },
  knockout: { label: 'Knockout', help: 'Two semi-finals, then a 3rd-place match and the Final (4 matches).' },
  league: { label: 'League only', help: 'Every team plays every other team once (6 matches). Top of the table wins.' },
  custom: { label: 'Custom', help: 'Start with no matches and add each one yourself.' },
};
// The format each game starts with in Admin (Sports Day 2027 plan).
export const DEFAULT_FORMAT = { Chess: 'chit_playoff', Carrom: 'chit_playoff', Badminton: 'double_playoff', Cricket: 'knockout' };
export const STAGES = { league: 'League', semi: 'Semi-final', third: '3rd place', final: 'Final', practice: 'Practice' };
export const SCORE_HINT = { Chess: 'e.g. 2½', Carrom: 'e.g. 25', Badminton: 'e.g. 21-17, 21-15', Cricket: 'e.g. 86/4 (8 ov)' };
export const MATCH_MINUTES = { Chess: 25, Carrom: 25, Badminton: 15, Cricket: 45 };

export const slug = (g) => String(g).toLowerCase();
export const gameFromSlug = (v) => GAMES.find((g) => slug(g) === String(v || '').toLowerCase()) || null;

// Practice matches (stage 'practice', mixed sides) never count: they are kept out of every list here.
export const isPractice = (m) => m?.stage === 'practice';
export const matchesFor = (s, game) => (s.matches || []).filter((m) => !isPractice(m) && (!game || m.game === game));
export const practiceMatches = (s, game) => (s.practiceOff ? [] : (s.matches || []).filter((m) => isPractice(m) && (!game || m.game === game)));
const findMatch = (s, id) => (s.matches || []).find((m) => m.id === id);

// Chronological: date, time, game, then match number. Undated matches go last.
export function byTime(a, b) {
  return (a.date || '9999').localeCompare(b.date || '9999')
    || (a.time || '99').localeCompare(b.time || '99')
    || GAMES.indexOf(a.game) - GAMES.indexOf(b.game)
    || (a.no || 0) - (b.no || 0);
}

// ── Who is playing ──────────────────────────────────
export function sideTeam(s, m, side, depth = 0) {
  if (m[side]) return m[side];
  const src = m[`${side}From`];
  if (!src || depth > 8) return null;
  const [kind, ref] = src.split(':');
  if (kind === 'R') {
    if (m.stage === 'league' || !leagueComplete(s, m.game)) return null;
    return standings(s, m.game)[Number(ref) - 1]?.id || null;
  }
  const from = findMatch(s, ref);
  if (!from || from.status !== 'done' || !['a', 'b'].includes(from.winner)) return null;
  const pick = kind === 'W' ? from.winner : from.winner === 'a' ? 'b' : 'a';
  return sideTeam(s, from, pick, depth + 1);
}

export function sourceLabel(s, src) {
  if (!src) return 'To be decided';
  const [kind, ref] = src.split(':');
  if (kind === 'R') return `League #${ref}`;
  const from = findMatch(s, ref);
  return `${kind === 'W' ? 'Winner' : 'Loser'} of ${from ? from.label : 'a deleted match'}`;
}

// ── League table ───────────────────────────────────
export const leagueMatches = (s, game) => matchesFor(s, game).filter((m) => m.stage === 'league');
export function leagueComplete(s, game) {
  const l = leagueMatches(s, game);
  return l.length > 0 && l.every((m) => m.status === 'done');
}

export function standings(s, game) {
  const league = leagueMatches(s, game);
  const pts = leaguePointsFor(s, game);
  const rows = new Map();
  const row = (id) => {
    if (!rows.has(id)) rows.set(id, { id, p: 0, w: 0, d: 0, l: 0, pts: 0, pd: 0 });
    return rows.get(id);
  };
  league.forEach((m) => [m.a, m.b].forEach((t) => t && row(t)));
  league.filter((m) => m.status === 'done' && m.a && m.b).forEach((m) => {
    const A = row(m.a), B = row(m.b);
    A.p++; B.p++;
    const num = (v) => (String(v).trim() === '½' ? 0.5 : parseFloat(v));
    const da = num(m.scoreA), db = num(m.scoreB);
    if (m.pts) { A.pd += m.pts.a - m.pts.b; B.pd += m.pts.b - m.pts.a; } // points scored (badminton, carrom)
    else if (Number.isFinite(da) && Number.isFinite(db) && !/\//.test(m.scoreA + m.scoreB)) { A.pd += da - db; B.pd += db - da; }
    if (m.winner === 'draw') { A.d++; B.d++; A.pts += pts.draw; B.pts += pts.draw; return; }
    const [W, L] = m.winner === 'a' ? [A, B] : [B, A];
    W.w++; L.l++; W.pts += pts.win;
  });
  // head-to-head between two level teams: negative when x beat y
  const h2h = (x, y) => {
    let n = 0;
    league.filter((k) => k.status === 'done' && ((k.a === x && k.b === y) || (k.a === y && k.b === x)) && ['a', 'b'].includes(k.winner))
      .forEach((k) => { n += k[k.winner] === x ? -1 : 1; });
    return Math.sign(n);
  };
  const order = s.teams.map((t) => t.id);
  const pdFirst = PD_FIRST.includes(game);
  // The game rules: chess is split by points only; carrom and badminton by points, then points
  // difference. Teams still level play a tie-break match (no head-to-head count).
  const list = [...rows.values()].sort((x, y) => y.pts - x.pts || (pdFirst ? y.pd - x.pd : 0) || order.indexOf(x.id) - order.indexOf(y.id));
  void h2h;
  list.forEach((r, i) => {
    const level = (o) => o && o.pts === r.pts && o.p > 0 && (!pdFirst || o.pd === r.pd);
    r.tied = level(list[i - 1]) || level(list[i + 1]);
  });
  return list;
}

// ── Game winners ────────────────────────────────────
export function gameOutcome(s, game) {
  const ms = matchesFor(s, game);
  const played = ms.filter((m) => m.status === 'done').length;
  const final = ms.find((m) => m.stage === 'final');
  const third = ms.find((m) => m.stage === 'third');
  const decided = (m) => m && m.status === 'done' && ['a', 'b'].includes(m.winner);
  const loser = (m) => sideTeam(s, m, m.winner === 'a' ? 'b' : 'a');
  let gold = null, silver = null, bronze = null;
  if (final) {
    if (decided(final)) { gold = sideTeam(s, final, final.winner); silver = loser(final); }
  } else if (leagueComplete(s, game)) {
    // Level at the top: no champion until a play-off (add a Final) settles it.
    const table = standings(s, game);
    if (!table[0]?.tied) [gold, silver, bronze] = table.map((r) => r.id);
  }
  if (third) {
    if (decided(third)) bronze = sideTeam(s, third, third.winner);
  } else if (final && leagueComplete(s, game)) {
    // League + Final: the best team in the table that did not reach the Final
    const finalists = [sideTeam(s, final, 'a'), sideTeam(s, final, 'b')];
    bronze = standings(s, game).find((r) => !finalists.includes(r.id))?.id || null;
  }
  if (!gold) bronze = null;
  // 4th place: the one team in this game left over once 1st–3rd are known
  let fourth = null;
  if (gold && silver && bronze) {
    const teams = new Set();
    ms.forEach((m) => ['a', 'b'].forEach((side) => { const t = sideTeam(s, m, side); if (t) teams.add(t); }));
    const rest = [...teams].filter((t) => ![gold, silver, bronze].includes(t));
    if (rest.length === 1) [fourth] = rest;
  }
  return { gold, silver, bronze, fourth, played, total: ms.length };
}

export function medalTable(s) {
  const rows = s.teams.map((t) => ({ id: t.id, gold: 0, silver: 0, bronze: 0, titles: [] }));
  const get = (id) => rows.find((r) => r.id === id);
  GAMES.forEach((g) => {
    const o = gameOutcome(s, g);
    if (o.gold) { get(o.gold).gold++; get(o.gold).titles.push(g); }
    if (o.silver) get(o.silver).silver++;
    if (o.bronze) get(o.bronze).bronze++;
  });
  return rows.sort((x, y) => y.gold - x.gold || y.silver - x.silver || y.bronze - x.bronze);
}

// ── Helpers ─────────────────────────────────────────
const clean = (v) => String(v ?? '').trim();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const getMatch = (s, id) => {
  const m = findMatch(s, id);
  if (!m) throw new Error('Match not found');
  return m;
};

function newMatch(game, no, label, stage, a = null, b = null, aFrom = null, bFrom = null) {
  return {
    id: uid(), game, no, label, stage, a, b, aFrom, bFrom,
    date: '', time: '', venue: '',
    status: 'scheduled', // scheduled | live | done
    scoreA: '', scoreB: '', winner: null, note: '', resultId: null,
  };
}

// Round robin by the circle method: each round every team plays once.
function roundRobin(ids) {
  const list = ids.length % 2 ? [...ids, null] : [...ids];
  const n = list.length;
  const out = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const x = list[i], y = list[n - 1 - i];
      if (x && y) out.push(r % 2 ? [y, x] : [x, y]);
    }
    list.splice(1, 0, list.pop());
  }
  return out;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Chit draw: every team plays `per` games. Whole round robins first, then extra
// rounds drawn at random, so nobody meets the same team twice before everyone else.
// Returns rounds; in each round every team plays once (games side by side).
function chitDraw(ids, per) {
  const rounds = [];
  const rr = () => { const r = []; const list = roundRobin(shuffle(ids.slice())); const k = Math.floor(ids.length / 2) || 1; for (let i = 0; i < list.length; i += k) r.push(list.slice(i, i + k)); return r; };
  const full = Math.floor(per / Math.max(1, ids.length - 1));
  for (let i = 0; i < full; i++) rounds.push(...shuffle(rr()));
  const extra = per - full * Math.max(1, ids.length - 1);
  if (extra > 0) {
    // avoid repeating the last round's pairings straight away
    const pool = shuffle(rr());
    const last = rounds[rounds.length - 1]?.map((g) => g.slice().sort().join()) || [];
    pool.sort((x, y) => Number(x.some((g) => last.includes(g.slice().sort().join()))) - Number(y.some((g) => last.includes(g.slice().sort().join()))));
    rounds.push(...pool.slice(0, extra));
  }
  return rounds;
}

const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (n) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

// Matches that take their teams from this one.
function dependents(s, m) {
  return (s.matches || []).filter((k) => k.game === m.game && k.id !== m.id && ['aFrom', 'bFrom'].some((f) => {
    const src = k[f] || '';
    return src === `W:${m.id}` || src === `L:${m.id}` || (m.stage === 'league' && src.startsWith('R:'));
  }));
}
function guardDependents(s, m) {
  const busy = dependents(s, m).find((k) => k.status !== 'scheduled');
  if (busy) {
    throw new Error(`${busy.label} has already ${busy.status === 'live' ? 'started' : 'been played'} with the teams from this result. Clear ${busy.label} first.`);
  }
}
const sideValue = (m, side) => (m[`${side}From`] ? `f:${m[`${side}From`]}` : m[side] ? `t:${m[side]}` : '');

// ── Actions ─────────────────────────────────────────
// From the Sports Rules 2027 documents.
export const OFFICIAL = {
  letters: { A: 'Yellow', B: 'Red', C: 'Purple', D: 'Blue' },
  Chess: { date: '2027-01-06', start: '18:00', gap: 25, venue: 'MCA Office Premises', pairs: ['AB', 'CD', 'BD', 'AC', 'DA', 'CB', 'AD', 'BC', 'AB', 'CD'] },
  Carrom: { date: '2027-01-07', start: '18:00', gap: 20, venue: 'MCA Office Premises', pairs: ['AC', 'DB', 'CD', 'BA', 'AB', 'DC', 'CA', 'BD', 'AD', 'CB'] },
  Badminton: { date: '2027-01-08', venue: 'Playsmart Fitness Academy', pairs: ['AC', 'DB', 'CD', 'BA', 'AD', 'CB', 'DC', 'AB', 'BD', 'CA', 'DA', 'BC'] },
  Cricket: { semis: ['AC', 'BD'] },
};
// League points per game: chess counts a win as 1 and a draw as ½ (the documents); others use the admin's setting.
export const leaguePointsFor = (s, game) => s.leaguePointsBy?.[game] || (game === 'Chess' ? { win: 1, draw: 0.5 } : s.leaguePoints || { win: 2, draw: 1 });
// Badminton and carrom rank level teams by points difference first (the documents).
const PD_FIRST = ['Badminton', 'Carrom'];

export const fixtureActions = {
  // The official fixtures from the Sports Rules documents (chit draw: A Yellow, B Red, C Purple, D Blue).
  // Only games with nothing started are changed; played matches are never touched.
  applyOfficial(s) {
    const byName = (n) => s.teams.find((t) => t.name.toLowerCase() === n.toLowerCase())?.id;
    const L = Object.fromEntries(Object.entries(OFFICIAL.letters).map(([k, n]) => [k, byName(n)]));
    if (Object.values(L).some((v) => !v)) throw new Error('The teams must be named Yellow, Red, Purple and Blue');
    const done = [], skipped = [];
    const busy = (game) => matchesFor(s, game).some((m) => m.status !== 'scheduled');
    for (const game of ['Chess', 'Carrom']) {
      if (busy(game)) { skipped.push(game); continue; }
      const o = OFFICIAL[game];
      const list = [];
      let at = toMin(o.start);
      o.pairs.forEach((p, i) => {
        const m = newMatch(game, i + 1, `Match ${i + 1}`, 'league', L[p[0]], L[p[1]]);
        m.round = Math.floor(i / 2) + 1; // two matches side by side
        if (i && i % 2 === 0) at += o.gap;
        Object.assign(m, { date: o.date, time: fromMin(at), venue: o.venue });
        list.push(m);
      });
      at += o.gap;
      const third = newMatch(game, list.length + 1, '3rd place', 'third', null, null, 'R:3', 'R:4');
      const fin = newMatch(game, list.length + 2, 'Final', 'final', null, null, 'R:1', 'R:2');
      [third, fin].forEach((m) => Object.assign(m, { date: o.date, time: fromMin(at), venue: o.venue }));
      list.push(third, fin);
      s.matches = [...(s.matches || []).filter((m) => m.game !== game || isPractice(m)), ...list];
      s.formats = { ...(s.formats || {}), [game]: 'league_playoff' };
      done.push(game);
    }
    // Badminton: the 12 league matches in the documents' order; dates, times and the playoffs stay.
    if (busy('Badminton')) skipped.push('Badminton');
    else {
      const o = OFFICIAL.Badminton;
      const league = matchesFor(s, 'Badminton').filter((m) => m.stage === 'league').sort((a, b) => a.no - b.no);
      if (league.length === o.pairs.length) {
        league.forEach((m, i) => { m.a = L[o.pairs[i][0]]; m.b = L[o.pairs[i][1]]; m.label = `Match ${i + 1}`; });
      } else {
        const list = o.pairs.map((p, i) => Object.assign(newMatch('Badminton', i + 1, `Match ${i + 1}`, 'league', L[p[0]], L[p[1]]), { date: o.date, venue: o.venue }));
        list.push(Object.assign(newMatch('Badminton', 13, '3rd place', 'third', null, null, 'R:3', 'R:4'), { date: o.date, venue: o.venue }));
        list.push(Object.assign(newMatch('Badminton', 14, 'Final', 'final', null, null, 'R:1', 'R:2'), { date: o.date, venue: o.venue }));
        s.matches = [...(s.matches || []).filter((m) => m.game !== 'Badminton' || isPractice(m)), ...list];
        s.formats = { ...(s.formats || {}), Badminton: 'double_playoff' };
      }
      done.push('Badminton');
    }
    // Cricket: semi-final 1 A v C, semi-final 2 B v D.
    if (busy('Cricket')) skipped.push('Cricket');
    else {
      const semis = matchesFor(s, 'Cricket').filter((m) => m.stage === 'semi').sort((a, b) => a.no - b.no);
      if (semis.length === 2) {
        OFFICIAL.Cricket.semis.forEach((p, i) => { semis[i].a = L[p[0]]; semis[i].b = L[p[1]]; });
        done.push('Cricket');
      } else skipped.push('Cricket');
    }
    return { done, skipped };
  },

  generate(s, game, format, opts = {}) {
    if (!GAMES.includes(game)) throw new Error('Choose a game');
    if (!FORMATS[format]) throw new Error('Choose a format');
    if (matchesFor(s, game).some((m) => m.status !== 'scheduled'))
      throw new Error(`${game} already has matches started or played. Delete them first.`);
    const ids = s.teams.map((t) => t.id);
    if (opts.shuffle) shuffle(ids);
    const list = [];
    const add = (...args) => { const m = newMatch(game, list.length + 1, ...args); list.push(m); return m; };

    if (format === 'league' || format === 'league_final' || format === 'league_playoff') {
      roundRobin(ids).forEach(([a, b], i) => add(`Match ${i + 1}`, 'league', a, b));
    } else if (format === 'double_playoff') {
      const first = roundRobin(ids);
      [...first, ...first.map(([a, b]) => [b, a])].forEach(([a, b], i) => add(`Match ${i + 1}`, 'league', a, b));
    } else if (format === 'chit_playoff') {
      chitDraw(ids, Math.max(1, Math.min(20, parseInt(opts.perTeam, 10) || 5))).forEach((round, r) => round.forEach(([a, b]) => {
        const m = add(`Game ${list.length + 1}`, 'league', a, b);
        m.round = r + 1;
      }));
    }
    if (['league_playoff', 'double_playoff', 'chit_playoff'].includes(format)) {
      if (ids.length < 4) throw new Error('3rd place needs at least 4 teams');
      add('3rd place', 'third', null, null, 'R:3', 'R:4');
      add('Final', 'final', null, null, 'R:1', 'R:2');
    }
    if (format === 'league_final') add('Final', 'final', null, null, 'R:1', 'R:2');
    else if (format === 'knockout') {
      if (ids.length !== 4) throw new Error('Knockout needs exactly 4 teams');
      const sf1 = add('Semi-final 1', 'semi', ids[0], ids[3]);
      const sf2 = add('Semi-final 2', 'semi', ids[1], ids[2]);
      add('3rd place', 'third', null, null, `L:${sf1.id}`, `L:${sf2.id}`);
      add('Final', 'final', null, null, `W:${sf1.id}`, `W:${sf2.id}`);
    }

    // Optional schedule: same date and venue, times spaced out from the first match.
    const date = clean(opts.date), venue = clean(opts.venue), time = clean(opts.time);
    if (date && !DATE.test(date)) throw new Error('Date is not valid');
    const gap = Math.max(0, parseInt(opts.gap, 10) || MATCH_MINUTES[game]);
    let at = TIME.test(time) ? toMin(time) : null;
    list.forEach((m, i) => {
      m.date = date;
      m.venue = venue;
      if (at == null) return;
      const prev = list[i - 1];
      if (prev && m.round && prev.round === m.round) { m.time = prev.time; return; } // same round: played side by side
      if (prev) at += gap;
      m.time = fromMin(at);
    });

    s.matches = [...(s.matches || []).filter((m) => m.game !== game || isPractice(m)), ...list];
    s.formats = { ...(s.formats || {}), [game]: format };
    return list.length;
  },

  // Create (id = null) or edit a match's teams, date, time and venue.
  saveMatch(s, id, data) {
    const m = id ? getMatch(s, id) : null;
    const game = m ? m.game : data.game;
    if (!GAMES.includes(game)) throw new Error('Choose a game');
    const locked = m && m.status !== 'scheduled';
    const stage = data.stage === undefined && m ? m.stage : STAGES[data.stage] ? data.stage : 'league';
    const pick = (side) => {
      const v = data[side] === undefined && m ? sideValue(m, side) : clean(data[side]);
      if (v.startsWith('t:')) {
        if (!s.teams.some((t) => t.id === v.slice(2))) throw new Error('Unknown team');
        return { team: v.slice(2), from: null, v };
      }
      if (v.startsWith('f:')) return { team: null, from: v.slice(2), v };
      return { team: null, from: null, v: '' };
    };
    const A = pick('a'), B = pick('b');
    if (locked && (A.v !== sideValue(m, 'a') || B.v !== sideValue(m, 'b') || stage !== m.stage))
      throw new Error('This match has started or has a result. Clear it before changing the teams or stage.');
    if (A.team && A.team === B.team) throw new Error('A team cannot play itself');
    if (A.from && A.from === B.from) throw new Error('Both sides come from the same place');
    if (stage === 'league' && (!A.team || !B.team)) throw new Error('League matches need both teams chosen');
    if (m && [A.from, B.from].some((f) => f && f.endsWith(`:${m.id}`))) throw new Error('A match cannot take a team from itself');
    const date = clean(data.date), time = clean(data.time);
    if (date && !DATE.test(date)) throw new Error('Date is not valid');
    if (time && !TIME.test(time)) throw new Error('Time is not valid');

    const target = m || newMatch(game, 1 + Math.max(0, ...matchesFor(s, game).map((k) => k.no || 0)), '', stage);
    Object.assign(target, {
      label: clean(data.label) || target.label || `Match ${target.no}`,
      stage, date, time, venue: clean(data.venue),
    });
    if (!locked) Object.assign(target, { a: A.team, b: B.team, aFrom: A.from, bFrom: B.from });
    if (!m) {
      s.matches = [...(s.matches || []), target];
      if (!s.formats?.[game]) s.formats = { ...(s.formats || {}), [game]: 'custom' };
    }
    return target;
  },

  start(s, id) {
    const m = getMatch(s, id);
    if (m.status === 'live') throw new Error(`${m.label} is already live`);
    if (m.status === 'done') throw new Error(`${m.label} already has a result`);
    const a = sideTeam(s, m, 'a'), b = sideTeam(s, m, 'b');
    if (!a || !b) throw new Error('Both teams must be known before the match starts');
    // fix the teams now, so later edits elsewhere can't swap them
    Object.assign(m, { a, b, status: 'live', startedAt: Date.now() });
  },

  unstart(s, id) {
    const m = getMatch(s, id);
    if (m.status !== 'live') throw new Error(`${m.label} is not live`);
    m.status = 'scheduled';
    if (m.aFrom) m.a = null;
    if (m.bFrom) m.b = null;
  },

  result(s, id, { scoreA, scoreB, winner, note } = {}) {
    const m = getMatch(s, id);
    const a = sideTeam(s, m, 'a'), b = sideTeam(s, m, 'b');
    if (!a || !b) throw new Error('Both teams must be known before entering a result');
    if (!['a', 'b', 'draw'].includes(winner)) throw new Error('Choose the winner');
    if (winner === 'draw' && m.stage !== 'league')
      throw new Error(`The ${m.label} needs a winner. Play a tie-break (super over, extra board…) and add a note.`);
    const fresh = m.status !== 'done' || m.winner !== winner;
    if (m.status === 'done' && m.winner !== winner) guardDependents(s, m);
    Object.assign(m, {
      a, b, scoreA: clean(scoreA), scoreB: clean(scoreB), winner, note: clean(note),
      status: 'done', doneAt: Date.now(),
    });
    if (fresh) m.resultId = uid();
    return m;
  },

  clearResult(s, id) {
    const m = getMatch(s, id);
    if (m.status !== 'done') throw new Error(`${m.label} has no result`);
    guardDependents(s, m);
    Object.assign(m, { status: 'scheduled', scoreA: '', scoreB: '', winner: null, note: '', resultId: null });
    if (m.aFrom) m.a = null;
    if (m.bFrom) m.b = null;
  },

  // Practice: two mixed sides (Mix A, Mix B) that may pick anyone. Never counts anywhere.
  addPractice(s, game) {
    if (!GAMES.includes(game)) throw new Error('Pick a game');
    const no = (s.matches || []).filter((m) => isPractice(m)).length + 1;
    const m = newMatch(game, no, `Practice ${no}`, 'practice', 'mixa', 'mixb');
    m.date = new Date().toISOString().slice(0, 10);
    s.matches = [...(s.matches || []), m];
    s.practiceOff = false;
    return m;
  },
  clearPractice(s) {
    s.matches = (s.matches || []).filter((m) => !isPractice(m));
  },
  setPractice(s, on) { s.practiceOff = !on; },

  deleteMatch(s, id) {
    const m = getMatch(s, id);
    guardDependents(s, m);
    s.matches.forEach((k) => {
      if ((k.aFrom || '').endsWith(`:${m.id}`)) k.aFrom = null;
      if ((k.bFrom || '').endsWith(`:${m.id}`)) k.bFrom = null;
    });
    s.matches = s.matches.filter((k) => k.id !== id);
  },

  clearGame(s, game) {
    s.matches = (s.matches || []).filter((m) => m.game !== game || isPractice(m));
    const formats = { ...(s.formats || {}) };
    delete formats[game];
    s.formats = formats;
  },

  clearAll(s) {
    s.matches = [];
    s.formats = {};
  },

  setLeaguePoints(s, win, draw) {
    const w = parseInt(win, 10), d = parseInt(draw, 10);
    if (!(w >= 0 && d >= 0)) throw new Error('Points must be 0 or more');
    if (d > w) throw new Error('A draw cannot be worth more than a win');
    const busy = (s.matches || []).find((m) => m.status !== 'scheduled' && [m.aFrom, m.bFrom].some((f) => (f || '').startsWith('R:')));
    if (busy) throw new Error(`The ${busy.game} ${busy.label} already used the league table. Clear it first.`);
    s.leaguePoints = { win: w, draw: d };
  },
};
