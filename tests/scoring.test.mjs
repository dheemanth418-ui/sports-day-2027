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
  league.slice(1).forEach((k, i) => {
    op(s, { matchId: k.id, op: 'start' });
    op(s, { matchId: k.id, op: 'setup', setup: { a: [`${k.a}${i % 13}`], b: [`${k.b}${(i + 3) % 13}`] } });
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
  ev(s, m, { t: 'bowl', id: `${B}9` });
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
    assert.throws(() => scorer({ matchId: m2.id, op: 'setup', setup }), /already played in .*Only the admin/);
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

console.log('ALL TESTS PASSED');
