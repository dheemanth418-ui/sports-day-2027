import { defaultState } from '../js/auction.js?v=20261227a';
import { fixtureActions as F, matchesFor, standings, gameOutcome, sideTeam } from '../js/fixtures.js?v=20261227a';
import {
  scoreOp, cricket, rally, carrom, summary, playerStats, womenCheck, howOut, liveLine, oversText, cricketImpact, scoringActions,
} from '../js/scoring.js';
import assert from 'node:assert/strict';

// A state with 4 teams of 13 players (4 women each).
function setupState() {
  const s = defaultState();
  s.teams.forEach((t) => {
    for (let i = 0; i < 13; i++) {
      s.players.push({ id: `${t.id}${i}`, name: `${t.name} ${i}`, gender: i < 4 ? 'F' : 'M', team: t.id, status: 'sold', role: '' });
    }
  });
  return s;
}
const op = (s, body) => scoreOp(s, { admin: true, ...body });
const ev = (s, m, e) => op(s, { matchId: m.id, op: 'ev', n: m.sheet?.ev?.length || 0, ev: e });

// ── Formats ─────────────────────────────────────────
{
  const s = setupState();
  assert.equal(F.generate(s, 'Chess', 'chit_playoff', { shuffle: true, perTeam: 5, time: '18:00', date: '2027-01-06', gap: 25 }), 12);
  const ms = matchesFor(s, 'Chess');
  const league = ms.filter((m) => m.stage === 'league');
  assert.equal(league.length, 10);
  const deg = {};
  league.forEach((m) => { deg[m.a] = (deg[m.a] || 0) + 1; deg[m.b] = (deg[m.b] || 0) + 1; });
  assert.deepEqual(Object.values(deg), [5, 5, 5, 5]);
  // every pair meets at least once; in each round every team plays exactly once
  assert.equal(new Set(league.map((m) => [m.a, m.b].sort().join())).size, 6);
  const rounds = new Map();
  league.forEach((m) => rounds.set(m.round, [...(rounds.get(m.round) || []), m.a, m.b]));
  assert.equal(rounds.size, 5);
  rounds.forEach((teams) => assert.equal(new Set(teams).size, 4));
  // two games per round share a time slot
  assert.equal(league[0].time, '18:00');
  assert.equal(league[1].time, '18:00');
  assert.equal(league[2].time, '18:25');
  assert.equal(ms.find((m) => m.stage === 'third').aFrom, 'R:3');
  assert.equal(ms.find((m) => m.stage === 'final').bFrom, 'R:2');

  assert.equal(F.generate(s, 'Badminton', 'double_playoff', {}), 14);
  const bl = matchesFor(s, 'Badminton').filter((m) => m.stage === 'league');
  const pairs = {};
  bl.forEach((m) => { const k = [m.a, m.b].sort().join(); pairs[k] = (pairs[k] || 0) + 1; });
  assert.deepEqual(Object.values(pairs), [2, 2, 2, 2, 2, 2]);
  assert.equal(F.generate(s, 'Cricket', 'knockout', {}), 4);
}

// ── Chess: start, pick players, result, standings, playoff ──
{
  const s = setupState();
  F.generate(s, 'Chess', 'chit_playoff', { perTeam: 5 });
  const league = matchesFor(s, 'Chess').filter((m) => m.stage === 'league');
  const m = league[0];
  assert.throws(() => op(s, { matchId: m.id, op: 'setup', setup: {} }), /Start the match/);
  op(s, { matchId: m.id, op: 'start' });
  assert.equal(m.status, 'live');
  assert.throws(() => op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}1`], b: [`${m.b}0`] } }), /Pick 1 player/);
  assert.throws(() => op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.b}0`], b: [`${m.b}1`] } }), /own squad/);
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`], b: [`${m.b}5`] } });
  assert.throws(() => ev(s, m, { t: 'res', w: 'x' }), /Choose the result/);
  ev(s, m, { t: 'res', w: 'a' });
  assert.throws(() => ev(s, m, { t: 'res', w: 'b' }), /already has a result/);
  assert.throws(() => op(s, { matchId: m.id, op: 'ev', n: 0, ev: { t: 'res', w: 'b' } }), /Someone else/);
  op(s, { matchId: m.id, op: 'finish' });
  assert.equal(m.status, 'done');
  assert.equal(m.winner, 'a');
  assert.equal(m.scoreA, '1');
  assert.equal(m.scoreB, '0');
  // women: team a fielded a woman (id 0), team b did not
  const w = womenCheck(s, 'Chess');
  assert.deepEqual(w[m.a], [`${m.a}0`]);
  assert.deepEqual(w[m.b], []);
  // play the rest quickly: side a always wins
  const usedBy = { [m.a]: new Set([0]), [m.b]: new Set([5]) };
  const next = (t) => { usedBy[t] = usedBy[t] || new Set(); let n = 0; while (usedBy[t].has(n)) n++; usedBy[t].add(n); return `${t}${n}`; };
  league.slice(1).forEach((k, i) => {
    op(s, { matchId: k.id, op: 'start' });
    op(s, { matchId: k.id, op: 'setup', setup: { a: [next(k.a)], b: [next(k.b)] } });
    ev(s, k, { t: 'res', w: i === 2 ? 'd' : 'a' });
    op(s, { matchId: k.id, op: 'finish' });
  });
  const table = standings(s, 'Chess');
  assert.equal(table.reduce((n, r) => n + r.p, 0), 20);
  const final = matchesFor(s, 'Chess').find((k) => k.stage === 'final');
  const third = matchesFor(s, 'Chess').find((k) => k.stage === 'third');
  // league done: the scorer's screen works the R: teams out and sends them
  const A = sideTeam(s, final, 'a'), B = sideTeam(s, final, 'b');
  assert.ok(A && B);
  assert.throws(() => op(s, { matchId: final.id, op: 'start', a: 'nope', b: B }), /teams must be known/);
  op(s, { matchId: final.id, op: 'start', a: A, b: B });
  assert.equal(final.a, A);
  op(s, { matchId: final.id, op: 'setup', setup: { a: [`${A}1`], b: [`${B}1`] } });
  ev(s, final, { t: 'res', w: 'd' });
  assert.throws(() => op(s, { matchId: final.id, op: 'finish' }), /needs a winner/);
  op(s, { matchId: final.id, op: 'undo', n: 1 });
  ev(s, final, { t: 'res', w: 'b' });
  op(s, { matchId: final.id, op: 'finish' });
  op(s, { matchId: third.id, op: 'start', a: sideTeam(s, third, 'a'), b: sideTeam(s, third, 'b') });
  op(s, { matchId: third.id, op: 'setup', setup: { a: [`${third.a}2`], b: [`${third.b}2`] } });
  ev(s, third, { t: 'res', w: 'a' });
  op(s, { matchId: third.id, op: 'finish' });
  const o = gameOutcome(s, 'Chess');
  assert.equal(o.gold, B);
  assert.equal(o.silver, A);
  assert.ok(o.bronze && o.fourth);
  // a league result can't be reopened once the playoffs have used the table
  assert.throws(() => op(s, { matchId: league[0].id, op: 'reopen' }), /already started/);
  op(s, { matchId: final.id, op: 'reopen' });
  assert.equal(final.status, 'live');
  assert.equal(final.winner, null);
}

// ── Carrom ──────────────────────────────────────────
{
  const s = setupState();
  F.generate(s, 'Carrom', 'chit_playoff', {});
  const m = matchesFor(s, 'Carrom')[0];
  op(s, { matchId: m.id, op: 'start' });
  assert.throws(() => op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`], b: [`${m.b}0`, `${m.b}1`] } }), /Pick 2 players/);
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}5`], b: [`${m.b}6`, `${m.b}7`], to: 25 } });
  assert.throws(() => ev(s, m, { t: 'board', w: 'a', p: 0 }), /1 to 40/);
  ev(s, m, { t: 'board', w: 'a', p: 12, q: true });
  ev(s, m, { t: 'board', w: 'b', p: 9 });
  assert.match(liveLine(m, (x) => x), /12–9/);
  ev(s, m, { t: 'board', w: 'a', p: 14 });
  assert.equal(carrom(m).done, true);
  assert.throws(() => ev(s, m, { t: 'board', w: 'b', p: 3 }), /game is over/);
  op(s, { matchId: m.id, op: 'finish' });
  assert.equal(m.scoreA, '26');
  assert.equal(m.scoreB, '9');
  // time up in another game: the scorer chooses the winner, or a draw in the league
  const k = matchesFor(s, 'Carrom')[1];
  op(s, { matchId: k.id, op: 'start' });
  op(s, { matchId: k.id, op: 'setup', setup: { a: [`${k.a}0`, `${k.a}1`], b: [`${k.b}0`, `${k.b}1`] } });
  ev(s, k, { t: 'board', w: 'b', p: 7 });
  op(s, { matchId: k.id, op: 'finish', winner: 'draw', note: 'Time up' });
  assert.equal(k.winner, 'draw');
  assert.match(k.note, /Finished early · Time up/);
  const st = playerStats(s);
  assert.equal(st.players.get(`${m.a}0`).carrom.w, 1);
  assert.equal(st.pairs.Carrom.get([`${m.a}0`, `${m.a}5`].sort().join('+')).w, 1);
}

// ── Badminton: one game to 21, final best of 3 to 15 ──
{
  const s = setupState();
  F.generate(s, 'Badminton', 'double_playoff', {});
  const m = matchesFor(s, 'Badminton')[0];
  op(s, { matchId: m.id, op: 'start' });
  assert.throws(() => op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}1`], b: [`${m.b}0`] } }), /same number/);
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}4`], b: [`${m.b}1`, `${m.b}9`] } });
  assert.equal(m.sheet.setup.to, 21);
  assert.equal(m.sheet.setup.games, 1);
  for (let i = 0; i < 20; i++) { ev(s, m, { t: 'pt', w: 'a' }); ev(s, m, { t: 'pt', w: 'b' }); } // 20-20
  assert.equal(rally(m).done, false);
  ev(s, m, { t: 'pt', w: 'a' });
  assert.equal(rally(m).point.side, 'a');
  ev(s, m, { t: 'pt', w: 'b' }); // 21-21
  ev(s, m, { t: 'pt', w: 'b' });
  ev(s, m, { t: 'pt', w: 'b' }); // 21-23
  assert.equal(rally(m).done, true);
  assert.throws(() => ev(s, m, { t: 'pt', w: 'a' }), /over/);
  op(s, { matchId: m.id, op: 'finish' });
  assert.equal(m.winner, 'b');
  assert.equal(m.scoreA, '21');
  assert.equal(m.scoreB, '23');

  // cap at 30
  const c = matchesFor(s, 'Badminton')[1];
  op(s, { matchId: c.id, op: 'start' });
  op(s, { matchId: c.id, op: 'setup', setup: { a: [`${c.a}0`], b: [`${c.b}0`] } });
  for (let i = 0; i < 29; i++) { ev(s, c, { t: 'pt', w: 'a' }); ev(s, c, { t: 'pt', w: 'b' }); }
  ev(s, c, { t: 'pt', w: 'b' });
  assert.equal(rally(c).winner, 'b');

  // the final: best of three sets of 11 (the documents)
  const fin = matchesFor(s, 'Badminton').find((k) => k.stage === 'final');
  fin.aFrom = null; fin.bFrom = null; fin.a = 'red'; fin.b = 'blue'; // pretend the league is over
  op(s, { matchId: fin.id, op: 'start' });
  op(s, { matchId: fin.id, op: 'setup', setup: { a: ['red0', 'red5'], b: ['blue0', 'blue5'] } });
  assert.equal(fin.sheet.setup.to, 11);
  assert.equal(fin.sheet.setup.games, 3);
  const game = (w, l, lp) => { for (let i = 0; i < lp; i++) { ev(s, fin, { t: 'pt', w }); ev(s, fin, { t: 'pt', w: l }); } for (let i = lp; i < 11; i++) ev(s, fin, { t: 'pt', w }); };
  game('a', 'b', 7);
  game('b', 'a', 8);
  assert.equal(rally(fin).done, false);
  game('a', 'b', 5);
  assert.equal(rally(fin).winner, 'a');
  op(s, { matchId: fin.id, op: 'finish' });
  assert.equal(fin.scoreA, '2');
  assert.equal(fin.scoreB, '1');
  assert.equal(fin.note, 'Games 11-7, 8-11, 11-5');
}

// ── Cricket: ball by ball ───────────────────────────
{
  const s = setupState();
  F.generate(s, 'Cricket', 'knockout', { shuffle: false });
  const m = matchesFor(s, 'Cricket')[0]; // red v yellow
  op(s, { matchId: m.id, op: 'start' });
  const xi = (t) => Array.from({ length: 11 }, (_, i) => `${t}${i}`);
  assert.throws(() => op(s, { matchId: m.id, op: 'setup', setup: { a: xi(m.a), b: xi(m.b) } }), /toss/);
  op(s, { matchId: m.id, op: 'setup', setup: { a: xi(m.a), b: xi(m.b), toss: 'b', bat: 'a', overs: 2, maxPerBowler: 1 } });
  const A = m.a, B = m.b;
  assert.equal(cricket(m).need, 'batter');
  assert.throws(() => ev(s, m, { t: 'ball', r: 1 }), /new batter/);
  assert.throws(() => ev(s, m, { t: 'bat', id: `${B}0` }), /batting team/);
  ev(s, m, { t: 'bat', id: `${A}0` });
  ev(s, m, { t: 'bat', id: `${A}1` });
  assert.equal(cricket(m).need, 'bowler');
  assert.throws(() => ev(s, m, { t: 'bowl', id: `${A}5` }), /fielding team/);
  ev(s, m, { t: 'bowl', id: `${B}10` });
  // over 1: 4, 1, wd, 0, W(caught), 0, 6
  ev(s, m, { t: 'ball', r: 4 });
  ev(s, m, { t: 'ball', r: 1 }); // strike to A1
  ev(s, m, { t: 'ball', x: 'wd' });
  ev(s, m, { t: 'ball', r: 0 });
  assert.throws(() => ev(s, m, { t: 'ball', w: 'caught' }), /catch/);
  ev(s, m, { t: 'ball', w: 'caught', f: `${B}3` }); // A1 out
  let c = cricket(m);
  assert.equal(c.cur.runs, 6);
  assert.equal(c.cur.wkts, 1);
  assert.equal(c.need, 'batter');
  ev(s, m, { t: 'bat', id: `${A}2` }); // on strike
  ev(s, m, { t: 'ball', r: 0 });
  ev(s, m, { t: 'ball', r: 6 }); // 6th legal ball: over ends, strike swaps to A0
  c = cricket(m);
  assert.equal(c.cur.balls, 6);
  assert.equal(c.cur.runs, 12);
  assert.equal(c.cur.s, `${A}0`);
  assert.equal(c.need, 'bowler');
  assert.throws(() => ev(s, m, { t: 'bowl', id: `${B}10` }), /two overs in a row/);
  ev(s, m, { t: 'bowl', id: `${B}2` });
  // over 2: nb+4, 2lb, 1, run out of non-striker after 1 run, 0, 0, 0
  ev(s, m, { t: 'ball', x: 'nb', r: 4 });
  ev(s, m, { t: 'ball', x: 'lb', xr: 2 });
  ev(s, m, { t: 'ball', r: 1 }); // strike to A2
  ev(s, m, { t: 'ball', r: 1, w: 'runout', out: `${A}2`, f: `${B}1` }); // ran 1, crossed: A2 now non-striker end... out
  c = cricket(m);
  assert.equal(c.cur.wkts, 2);
  assert.equal(c.need, 'batter');
  ev(s, m, { t: 'bat', id: `${A}3` });
  ev(s, m, { t: 'ball', r: 0 });
  ev(s, m, { t: 'ball', r: 0 });
  assert.equal(cricket(m).cur.closed, false);
  ev(s, m, { t: 'ball', r: 0 }); // 12 legal balls: innings over
  c = cricket(m);
  assert.equal(c.inns[0].closed, true);
  assert.equal(c.inns[0].why, 'overs');
  // 12 + nb(1+4) + 2lb + 1 + 1 = 21
  assert.equal(c.inns[0].runs, 21);
  assert.equal(c.inns[0].ext.nb, 1);
  assert.equal(c.inns[0].ext.wd, 1);
  assert.equal(c.inns[0].ext.lb, 2);
  assert.equal(c.inns[1].target, 22);
  const name = (id) => id;
  const bat = (id) => c.inns[0].bat.find((b) => b.id === id);
  assert.equal(howOut(bat(`${A}1`), name), `c ${B}3 b ${B}10`);
  assert.equal(howOut(bat(`${A}2`), name), `run out (${B}1)`);
  assert.equal(bat(`${A}0`).r, 4 + 1 + 4 + 1); // four, single, four off a no-ball, single
  assert.equal(bat(`${A}0`).f4, 2);
  const b10 = c.inns[0].bowl.find((b) => b.id === `${B}10`);
  assert.equal(b10.r, 4 + 1 + 1 + 0 + 0 + 6); // wide charged
  assert.equal(b10.w, 1);
  assert.equal(b10.balls, 6);
  assert.equal(c.inns[0].fow.length, 2);
  assert.equal(summary(m).scoreA, '21/2 (2)');
  // second innings
  ev(s, m, { t: 'bat', id: `${B}0` });
  ev(s, m, { t: 'bat', id: `${B}1` });
  ev(s, m, { t: 'bowl', id: `${A}10` });
  ev(s, m, { t: 'ball', r: 6 });
  ev(s, m, { t: 'ball', r: 6 });
  assert.match(liveLine(m, (x) => x), /need 10 off 10/);
  ev(s, m, { t: 'ball', r: 4 });
  ev(s, m, { t: 'ball', r: 4 });
  ev(s, m, { t: 'ball', r: 2 }); // 22: target reached
  c = cricket(m);
  assert.equal(c.done, true);
  assert.equal(c.winner, 'b');
  assert.equal(c.note, 'won by 10 wickets (7 balls left)');
  assert.throws(() => ev(s, m, { t: 'ball', r: 1 }), /over/);
  assert.equal(oversText(5), '0.5');
  const imp = cricketImpact(m);
  assert.equal(imp.get(`${B}0`), 22);
  assert.equal(imp.get(`${B}10`), 20);
  op(s, { matchId: m.id, op: 'finish', mom: `${B}0` });
  assert.equal(m.winner, 'b');
  assert.equal(m.scoreB, '22/0 (0.5)');
  assert.equal(m.mom, `${B}0`);
  assert.throws(() => op(s, { matchId: m.id, op: 'mom', mom: 'blue12x' }), /must have played/);
  const st = playerStats(s);
  assert.equal(st.players.get(`${B}0`).cr.r, 22);
  assert.equal(st.players.get(`${B}0`).cr.mom, 1);
  assert.equal(st.players.get(`${B}3`).cr.ct, 1);
  assert.equal(st.players.get(`${B}10`).cr.wk, 1);
  assert.equal(st.players.get(`${B}10`).cr.best.w, 1);
  // MVP: 22 runs → 2.2, MoM 3
  assert.equal(st.players.get(`${B}0`).mvp, 5.2);

  // tie: needs a super-over winner
  const m2 = matchesFor(s, 'Cricket')[1];
  op(s, { matchId: m2.id, op: 'start' });
  op(s, { matchId: m2.id, op: 'setup', setup: { a: xi(m2.a).slice(0, 3), b: xi(m2.b).slice(0, 3), toss: 'a', bat: 'a', overs: 1, maxPerBowler: 0 } });
  ev(s, m2, { t: 'bat', id: `${m2.a}0` }); ev(s, m2, { t: 'bat', id: `${m2.a}1` }); ev(s, m2, { t: 'bowl', id: `${m2.b}0` });
  ev(s, m2, { t: 'ball', w: 'bowled' });
  ev(s, m2, { t: 'bat', id: `${m2.a}2` });
  ev(s, m2, { t: 'ball', r: 4 });
  ev(s, m2, { t: 'ball', w: 'lbw' }); // 2 wickets with 3 players: all out
  c = cricket(m2);
  assert.equal(c.inns[0].why, 'all out');
  ev(s, m2, { t: 'bat', id: `${m2.b}0` }); ev(s, m2, { t: 'bat', id: `${m2.b}1` }); ev(s, m2, { t: 'bowl', id: `${m2.a}0` });
  ev(s, m2, { t: 'ball', r: 4 });
  for (let i = 0; i < 5; i++) ev(s, m2, { t: 'ball', r: 0 });
  assert.equal(cricket(m2).tie, true);
  assert.throws(() => op(s, { matchId: m2.id, op: 'finish' }), /super over/);
  op(s, { matchId: m2.id, op: 'finish', winner: 'b' });
  assert.equal(m2.winner, 'b');
  assert.match(m2.note, /super over/);
  // undo works through the ball list
  const m3 = matchesFor(s, 'Cricket')[2];
  assert.equal(m3.stage, 'third');
}

// ── One match per player (Chess, Carrom, Badminton) ─
{
  const s = setupState();
  F.generate(s, 'Badminton', 'double_playoff', { time: '11:30', date: '2027-01-08', gap: 15 });
  const [m1, m2] = matchesFor(s, 'Badminton').filter((m) => m.stage === 'league');
  const scorer = (body) => scoreOp(s, body); // not the admin
  scorer({ matchId: m1.id, op: 'start' });
  scorer({ matchId: m1.id, op: 'setup', setup: { a: [`${m1.a}0`, `${m1.a}5`], b: [`${m1.b}0`, `${m1.b}5`] } });
  for (let i = 0; i < 21; i++) scorer({ matchId: m1.id, op: 'ev', n: m1.sheet.ev.length, ev: { t: 'pt', w: 'a' } });
  scorer({ matchId: m1.id, op: 'finish' });
  assert.equal(m1.note, 'won by 21 points');
  assert.deepEqual(m1.pts, { a: 21, b: 0 });
  const other = m2.a === m1.a ? 'a' : m2.b === m1.a ? 'b' : null;
  scorer({ matchId: m2.id, op: 'start' });
  if (other) {
    const fresh = other === 'a' ? 'b' : 'a';
    const setup = { [other]: [`${m1.a}0`, `${m1.a}6`], [fresh]: [`${m2[fresh]}7`, `${m2[fresh]}8`] };
    assert.throws(() => scorer({ matchId: m2.id, op: 'setup', setup }), /already played in .*admin can allow/);
    scoringActions.allowRepeat(s, { game: 'Badminton', player: `${m1.a}0` });
    scorer({ matchId: m2.id, op: 'setup', setup }); // allowed now
  }
  assert.equal(standings(s, 'Badminton').find((r) => r.id === m1.a).pd, 21);
}

// ── Carrom: points for both teams on each board ─────
{
  const s = setupState();
  F.generate(s, 'Carrom', 'chit_playoff', { perTeam: 5, time: '18:00', date: '2027-01-07', gap: 25 });
  const m = matchesFor(s, 'Carrom').find((k) => k.stage === 'league');
  op(s, { matchId: m.id, op: 'start' });
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}5`], b: [`${m.b}0`, `${m.b}5`] } });
  assert.throws(() => ev(s, m, { t: 'board', pa: 5, pb: 5 }), /same points/);
  assert.throws(() => ev(s, m, { t: 'board', pa: 0, pb: 0 }), /Enter the points/);
  ev(s, m, { t: 'board', pa: 9, pb: 4, q: 'a' });
  ev(s, m, { t: 'board', pa: 3, pb: 11 });
  const c = carrom(m);
  assert.deepEqual(c.tot, { a: 12, b: 15 });
  assert.equal(c.boards[0].w, 'a');
  assert.equal(c.boards[1].w, 'b');
  ev(s, m, { t: 'board', pa: 14, pb: 2 }); // 26-17: no target, so the match goes on until time is up
  assert.equal(carrom(m).done, false);
  op(s, { matchId: m.id, op: 'finish' });
  assert.equal(m.winner, 'a');
  assert.deepEqual(m.pts, { a: 26, b: 17 });
  assert.equal(standings(s, 'Carrom').find((r) => r.id === m.a).pd, 9);
}

// ── Carrom by time (the documents): no target, the higher score wins; a tie needs the tie-break ──
{
  const s = setupState();
  F.generate(s, 'Carrom', 'chit_playoff', {});
  const [m, k] = matchesFor(s, 'Carrom');
  op(s, { matchId: m.id, op: 'start' });
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}5`], b: [`${m.b}6`, `${m.b}7`] } });
  ev(s, m, { t: 'board', pa: 30, pb: 12 });
  assert.equal(carrom(m).done, false); // 30 points and still going: no target
  op(s, { matchId: m.id, op: 'finish' });
  assert.equal(m.winner, 'a');
  assert.equal(m.note, 'won by 18 points');
  op(s, { matchId: k.id, op: 'start' });
  op(s, { matchId: k.id, op: 'setup', setup: { a: [`${k.a}1`, `${k.a}2`], b: [`${k.b}1`, `${k.b}2`] } });
  ev(s, k, { t: 'board', pa: 10, pb: 8 });
  ev(s, k, { t: 'board', pa: 2, pb: 4 });
  assert.throws(() => op(s, { matchId: k.id, op: 'finish' }), /tie-break/);
  op(s, { matchId: k.id, op: 'finish', winner: 'b' });
  assert.equal(k.winner, 'b');
}

// ── Official fixtures (A Yellow, B Red, C Purple, D Blue) ──
{
  const s = setupState();
  F.generate(s, 'Badminton', 'double_playoff', { date: '2027-01-08', time: '07:30', gap: 20 });
  F.generate(s, 'Cricket', 'knockout', {});
  const r = F.applyOfficial(s);
  assert.deepEqual(r.done.sort(), ['Badminton', 'Carrom', 'Chess', 'Cricket']);
  const name = (id) => s.teams.find((t) => t.id === id).name;
  const chess = matchesFor(s, 'Chess');
  assert.equal(chess.length, 12);
  assert.equal(`${name(chess[0].a)} v ${name(chess[0].b)}`, 'Yellow v Red'); // A v B
  assert.equal(chess[0].time, chess[1].time); // two at a time
  assert.equal(chess[2].time, '18:25');
  const carromL = matchesFor(s, 'Carrom');
  assert.equal(`${name(carromL[0].a)} v ${name(carromL[0].b)}`, 'Yellow v Purple'); // A v C
  assert.equal(carromL[0].date, '2027-01-07');
  const bad = matchesFor(s, 'Badminton').filter((m) => m.stage === 'league').sort((a, b) => a.no - b.no);
  assert.equal(`${name(bad[1].a)} v ${name(bad[1].b)}`, 'Blue v Red'); // D v B
  assert.equal(bad[0].time, '07:30'); // times kept
  const semis = matchesFor(s, 'Cricket').filter((m) => m.stage === 'semi');
  assert.equal(`${name(semis[0].a)} v ${name(semis[0].b)}`, 'Yellow v Purple');
  assert.equal(`${name(semis[1].a)} v ${name(semis[1].b)}`, 'Red v Blue');
  // chess points: 1 for a win, ½ for a draw
  const m = chess[0];
  op(s, { matchId: m.id, op: 'start' });
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`], b: [`${m.b}0`] } });
  ev(s, m, { t: 'res', w: 'd' });
  op(s, { matchId: m.id, op: 'finish' });
  assert.equal(standings(s, 'Chess').find((x) => x.id === m.a).pts, 0.5);
  // nothing started can be changed again; a started game is left alone
  const again = F.applyOfficial(s);
  assert.ok(again.skipped.includes('Chess'));
}

// ── Rules audit: one league match, women (rule 17), badminton repeats, woman bowler ──
{
  // Chess: a player cannot play a second league game, even when the admin sets it up
  const s = setupState();
  F.generate(s, 'Chess', 'chit_playoff', { perTeam: 5, time: '18:00', date: '2027-01-06', gap: 25 });
  const lg = matchesFor(s, 'Chess').filter((k) => k.stage === 'league');
  const T = lg[0].a;
  const mine = lg.filter((k) => k.a === T || k.b === T);
  const sideOf = (k) => (k.a === T ? 'a' : 'b');
  const otherSide = (k) => (k.a === T ? 'b' : 'a');
  let o = 0;
  const play = (k, id) => {
    op(s, { matchId: k.id, op: 'start' });
    op(s, { matchId: k.id, op: 'setup', setup: { [sideOf(k)]: [id], [otherSide(k)]: [`${k[otherSide(k)]}${4 + (o++ % 9)}`] } });
    ev(s, k, { t: 'res', w: 'a' }); op(s, { matchId: k.id, op: 'finish' });
  };
  play(mine[0], `${T}5`);
  op(s, { matchId: mine[1].id, op: 'start' });
  assert.throws(() => op(s, { matchId: mine[1].id, op: 'setup', setup: { [sideOf(mine[1])]: [`${T}5`], [otherSide(mine[1])]: [`${mine[1][otherSide(mine[1])]}12`] } }), /already played in/);
  op(s, { matchId: mine[1].id, op: 'reset' });
  // four men in the first four games: the fifth (last) league game must be a woman
  [1, 2, 3].forEach((i) => play(mine[i], `${T}${5 + i}`));
  const last = mine[4];
  op(s, { matchId: last.id, op: 'start' });
  assert.throws(() => op(s, { matchId: last.id, op: 'setup', setup: { [sideOf(last)]: [`${T}10`], [otherSide(last)]: [`${last[otherSide(last)]}12`] } }), /Rule 17/);
  op(s, { matchId: last.id, op: 'setup', setup: { [sideOf(last)]: [`${T}1`], [otherSide(last)]: [`${last[otherSide(last)]}12`] } });
}
{
  // Badminton: a second league match only after every teammate has played, and one player per team
  const s = setupState();
  s.players = s.players.filter((p) => !(p.team === 'red' && Number(p.id.slice(3)) >= 6)); // red: 6 players (4 women)
  F.generate(s, 'Badminton', 'double_playoff', { time: '11:30', date: '2027-01-08', gap: 15 });
  const lg = matchesFor(s, 'Badminton').filter((k) => k.stage === 'league' && (k.a === 'red' || k.b === 'red'));
  const rs = (k) => (k.a === 'red' ? 'a' : 'b'), os = (k) => (k.a === 'red' ? 'b' : 'a');
  let o = 0;
  const opp = (k) => [`${k[os(k)]}${(o++ % 13)}`, `${k[os(k)]}${(o++ % 13)}`];
  const play = (k, pair) => {
    op(s, { matchId: k.id, op: 'start' });
    op(s, { matchId: k.id, op: 'setup', setup: { [rs(k)]: pair, [os(k)]: opp(k) } });
    for (let i = 0; i < 21; i++) ev(s, k, { t: 'pt', w: rs(k) });
    op(s, { matchId: k.id, op: 'finish' });
  };
  play(lg[0], ['red0', 'red1']);
  op(s, { matchId: lg[1].id, op: 'start' });
  assert.throws(() => op(s, { matchId: lg[1].id, op: 'setup', setup: { [rs(lg[1])]: ['red0', 'red2'], [os(lg[1])]: opp(lg[1]) } }), /teammates? ha(s|ve) not played/);
  op(s, { matchId: lg[1].id, op: 'reset' });
  play(lg[1], ['red2', 'red3']);
  // red4 and red5 still to play: red0 may play again only in the same match as them (then all have played)
  op(s, { matchId: lg[2].id, op: 'start' });
  assert.throws(() => op(s, { matchId: lg[2].id, op: 'setup', setup: { [rs(lg[2])]: ['red0', 'red4'], [os(lg[2])]: opp(lg[2]) } }), /teammate has not played/);
  op(s, { matchId: lg[2].id, op: 'reset' });
  play(lg[2], ['red4', 'red5']);
  op(s, { matchId: lg[3].id, op: 'start' });
  op(s, { matchId: lg[3].id, op: 'setup', setup: { [rs(lg[3])]: ['red0'], [os(lg[3])]: opp(lg[3]).slice(0, 1) } }); // everyone has played: red0 may play a second match
  for (let i = 0; i < 21; i++) ev(s, lg[3], { t: 'pt', w: rs(lg[3]) });
  op(s, { matchId: lg[3].id, op: 'finish' });
  op(s, { matchId: lg[4].id, op: 'start' });
  assert.throws(() => op(s, { matchId: lg[4].id, op: 'setup', setup: { [rs(lg[4])]: ['red1', 'red2'], [os(lg[4])]: opp(lg[4]) } }), /Only one player per team|already played a second match/);
  assert.throws(() => op(s, { matchId: lg[4].id, op: 'setup', setup: { [rs(lg[4])]: ['red0', 'red1'], [os(lg[4])]: opp(lg[4]) } }), /2 league matches|second match/);
}
{
  // Cricket: the last over must be bowled by a woman if none has bowled; a team must include a woman
  const s = setupState();
  F.generate(s, 'Cricket', 'knockout', {});
  const m = matchesFor(s, 'Cricket')[0];
  op(s, { matchId: m.id, op: 'start' });
  const men = (t) => Array.from({ length: 7 }, (_, i) => `${t}${4 + i}`);
  assert.throws(() => op(s, { matchId: m.id, op: 'setup', setup: { a: men(m.a), b: [`${m.b}0`, ...men(m.b)], toss: 'a', bat: 'a', overs: 2 } }), /Rule 17/);
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, ...men(m.a)], b: [`${m.b}0`, ...men(m.b)], toss: 'a', bat: 'a', overs: 2 } });
  ev(s, m, { t: 'bat', id: `${m.a}4` }); ev(s, m, { t: 'bat', id: `${m.a}5` });
  ev(s, m, { t: 'bowl', id: `${m.b}4` });
  for (let i = 0; i < 6; i++) ev(s, m, { t: 'ball', r: 1 });
  assert.throws(() => ev(s, m, { t: 'bowl', id: `${m.b}5` }), /woman/);
  assert.throws(() => ev(s, m, { t: 'bowl', id: `${m.b}4` }), /two overs in a row|at most 1 over/);
  ev(s, m, { t: 'bowl', id: `${m.b}0` });
}

{
  // Cricket: a baby over (3 balls each by 2 bowlers); each player bowls only once; at most 11 a side
  const s = setupState();
  F.generate(s, 'Cricket', 'knockout', {});
  const m = matchesFor(s, 'Cricket')[0];
  op(s, { matchId: m.id, op: 'start' });
  const xi = (t, n) => Array.from({ length: n }, (_, i) => `${t}${i}`);
  assert.throws(() => op(s, { matchId: m.id, op: 'setup', setup: { a: xi(m.a, 12), b: xi(m.b, 11), toss: 'a', bat: 'a', overs: 3 } }), /2 to 11|at most 11/);
  op(s, { matchId: m.id, op: 'setup', setup: { a: xi(m.a, 11), b: xi(m.b, 11), toss: 'a', bat: 'a', overs: 3 } });
  ev(s, m, { t: 'bat', id: `${m.a}4` }); ev(s, m, { t: 'bat', id: `${m.a}5` });
  ev(s, m, { t: 'bowl', id: `${m.b}4`, baby: true });
  ev(s, m, { t: 'ball', r: 1 }); ev(s, m, { t: 'ball', x: 'wd' }); ev(s, m, { t: 'ball', r: 0 }); ev(s, m, { t: 'ball', r: 2 });
  let c = cricket(m);
  assert.equal(c.need, 'bowler'); // 3 legal balls: the second bowler takes over
  assert.throws(() => ev(s, m, { t: 'ball', r: 1 }), /bowler/);
  assert.throws(() => ev(s, m, { t: 'bowl', id: `${m.b}4` }), /different bowler/);
  ev(s, m, { t: 'bowl', id: `${m.b}5` });
  for (let i = 0; i < 3; i++) ev(s, m, { t: 'ball', r: 1 });
  c = cricket(m);
  const inn = c.inns[0];
  assert.equal(inn.balls, 6);
  assert.deepEqual(inn.overs[0].baby, [`${m.b}4`, `${m.b}5`]);
  assert.equal(inn.bowl.find((b) => b.id === `${m.b}4`).balls, 3);
  assert.equal(inn.bowl.find((b) => b.id === `${m.b}5`).balls, 3);
  assert.equal(c.need, 'bowler');
  assert.throws(() => ev(s, m, { t: 'bowl', id: `${m.b}4` }), /only once/); // a baby-over bowler has had his turn
  ev(s, m, { t: 'bowl', id: `${m.b}6` });
  assert.equal(cricket(m).need, 'ball');
}

{
  // Practice matches: mixed sides, anyone can play, never counted
  const s = setupState();
  F.generate(s, 'Chess', 'chit_playoff', {});
  const before = matchesFor(s, 'Chess').length;
  const p = F.addPractice(s, 'Chess');
  assert.equal(matchesFor(s, 'Chess').length, before);
  op(s, { matchId: p.id, op: 'start' });
  assert.throws(() => op(s, { matchId: p.id, op: 'setup', setup: { a: ['red0'], b: ['red0'] } }), /both sides/);
  op(s, { matchId: p.id, op: 'setup', setup: { a: ['red0'], b: ['blue1'] } });
  ev(s, p, { t: 'res', w: 'a' }); op(s, { matchId: p.id, op: 'finish' });
  assert.equal(p.status === 'done' || p.status === 'live', true);
  assert.equal(playerStats(s).players.get('red0').chess.p, 0);
  // a real league match is still open to red0 (practice does not use up the one-match rule)
  const real = matchesFor(s, 'Chess').find((m) => m.a === 'red' || m.b === 'red');
  op(s, { matchId: real.id, op: 'start' });
  const side = real.a === 'red' ? 'a' : 'b';
  op(s, { matchId: real.id, op: 'setup', setup: { [side]: ['red0'], [side === 'a' ? 'b' : 'a']: [`${real[side === 'a' ? 'b' : 'a']}0`] } });
  F.clearPractice(s);
  assert.equal(s.matches.filter((m) => m.stage === 'practice').length, 0);
}

// ── Carrom coin by coin ──
{
  const s = setupState();
  F.generate(s, 'Carrom', 'chit_playoff', {});
  const m = matchesFor(s, 'Carrom')[0];
  op(s, { matchId: m.id, op: 'start' });
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}5`], b: [`${m.b}0`, `${m.b}5`] } });
  assert.throws(() => ev(s, m, { t: 'bend' }), /coins pocketed/);
  ev(s, m, { t: 'coin', s: 'a', c: 'w', p: `${m.a}0` });
  ev(s, m, { t: 'coin', s: 'a', c: 'q', p: `${m.a}5` });
  assert.throws(() => ev(s, m, { t: 'coin', s: 'b', c: 'q', p: `${m.b}0` }), /already covered/);
  ev(s, m, { t: 'coin', s: 'a', c: 'k', p: `${m.a}5` });
  ev(s, m, { t: 'coin', s: 'b', c: 'k', p: `${m.b}0` });
  let c = carrom(m);
  assert.deepEqual(c.tot, { a: 8, b: 1 });
  assert.equal(c.cur.pa, 8);
  assert.throws(() => ev(s, m, { t: 'board', pa: 3, pb: 1 }), /End the board/);
  ev(s, m, { t: 'bend' });
  c = carrom(m);
  assert.equal(c.cur, null);
  assert.equal(c.boards[0].w, 'a');
  assert.equal(c.boards[0].q, 'a');
  ev(s, m, { t: 'coin', s: 'b', c: 'w', p: `${m.b}5` });
  op(s, { matchId: m.id, op: 'finish' }); // time up with a board still open: its coins count
  assert.deepEqual(m.pts, { a: 8, b: 3 });
}

// ── Carrom striker fouls: from the 2nd foul on a board, a black goes back (or is owed) ──
{
  const s = setupState();
  F.generate(s, 'Carrom', 'chit_playoff', {});
  const m = matchesFor(s, 'Carrom')[0];
  op(s, { matchId: m.id, op: 'start' });
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}5`], b: [`${m.b}0`, `${m.b}5`] } });
  ev(s, m, { t: 'coin', s: 'a', c: 'k', p: `${m.a}0` });
  ev(s, m, { t: 'coin', s: 'a', c: 'w', p: `${m.a}0` });
  ev(s, m, { t: 'foul', s: 'a', p: `${m.a}5` }); // 1st: warning
  assert.equal(carrom(m).tot.a, 3);
  ev(s, m, { t: 'foul', s: 'a', p: `${m.a}5` }); // 2nd: the black goes back
  let c = carrom(m);
  assert.equal(c.tot.a, 2); assert.equal(c.cur.back.a, 1);
  ev(s, m, { t: 'foul', s: 'a', p: `${m.a}0` }); // 3rd: no black left, one is owed
  c = carrom(m);
  assert.equal(c.tot.a, 2); assert.equal(c.cur.due.a, 1);
  ev(s, m, { t: 'coin', s: 'a', c: 'k', p: `${m.a}0` }); // goes back, no point
  c = carrom(m);
  assert.equal(c.tot.a, 2); assert.equal(c.cur.due.a, 0);
  ev(s, m, { t: 'coin', s: 'a', c: 'k', p: `${m.a}0` }); // scores again
  assert.equal(carrom(m).tot.a, 3);
  ev(s, m, { t: 'bend' });
  ev(s, m, { t: 'foul', s: 'a', p: `${m.a}0` }); // new board: the count starts again
  assert.equal(carrom(m).tot.a, 3);
}

// ── Carrom queen must be covered by the same team's next coin, or it goes back ──
{
  const s = setupState();
  F.generate(s, 'Carrom', 'chit_playoff', {});
  const m = matchesFor(s, 'Carrom')[0];
  op(s, { matchId: m.id, op: 'start' });
  op(s, { matchId: m.id, op: 'setup', setup: { a: [`${m.a}0`, `${m.a}5`], b: [`${m.b}0`, `${m.b}5`] } });
  ev(s, m, { t: 'coin', s: 'a', c: 'q' });
  assert.equal(carrom(m).tot.a, 0); assert.equal(carrom(m).cur.qPend, 'a');
  ev(s, m, { t: 'coin', s: 'b', c: 'w' }); // other team scores: the queen goes back
  let c = carrom(m);
  assert.equal(c.cur.qPend, ''); assert.equal(c.cur.q, ''); assert.deepEqual(c.tot, { a: 0, b: 2 });
  ev(s, m, { t: 'coin', s: 'b', c: 'q' });
  assert.throws(() => ev(s, m, { t: 'coin', s: 'a', c: 'q' }), /already covered or waiting/);
  ev(s, m, { t: 'qback' }); // not covered
  assert.deepEqual(carrom(m).tot, { a: 0, b: 2 });
  ev(s, m, { t: 'coin', s: 'a', c: 'q' });
  ev(s, m, { t: 'coin', s: 'a', c: 'w' }); // covered: 5 + 2
  c = carrom(m);
  assert.equal(c.cur.q, 'a'); assert.deepEqual(c.tot, { a: 7, b: 2 });
  assert.throws(() => ev(s, m, { t: 'qback' }), /No queen/);
}

console.log('ALL TESTS PASSED');
