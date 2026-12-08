import { defaultState } from '../js/auction.js?v=20261208c';
import { fixtureActions as F, standings, gameOutcome, sideTeam, medalTable, matchesFor } from '../js/fixtures.js?v=20261208c';
import assert from 'node:assert/strict';

const s = defaultState();
// League + Final for Chess
assert.equal(F.generate(s, 'Chess', 'league_final', { shuffle: false, date: '2027-01-15', time: '10:00', gap: 30, venue: 'Hall' }), 7);
const chess = matchesFor(s, 'Chess');
assert.equal(chess[6].time, '13:00');
// every pair exactly once
const pairs = new Set(chess.filter((m) => m.stage === 'league').map((m) => [m.a, m.b].sort().join('-')));
assert.equal(pairs.size, 6);
const final = chess.find((m) => m.stage === 'final');
assert.equal(sideTeam(s, final, 'a'), null);
assert.throws(() => F.start(s, final.id), /Both teams/);
// red wins all, blue beats purple & yellow, purple beats yellow
const win = (x, y) => {
  const m = chess.find((k) => k.stage === 'league' && [k.a, k.b].includes(x) && [k.a, k.b].includes(y));
  F.result(s, m.id, { winner: m.a === x ? 'a' : 'b', scoreA: '1', scoreB: '0' });
};
assert.throws(() => F.result(s, final.id, { winner: 'a' }), /Both teams/);
win('red', 'blue'); win('red', 'purple'); win('red', 'yellow'); win('blue', 'purple'); win('blue', 'yellow');
assert.equal(gameOutcome(s, 'Chess').gold, null);
win('purple', 'yellow');
const t = standings(s, 'Chess');
assert.deepEqual(t.map((r) => r.id), ['red', 'blue', 'purple', 'yellow']);
assert.equal(sideTeam(s, final, 'a'), 'red');
assert.equal(sideTeam(s, final, 'b'), 'blue');
assert.throws(() => F.result(s, final.id, { winner: 'draw' }), /needs a winner/);
F.start(s, final.id);
// can't change a league result now the final is live
const rb = chess.find((k) => [k.a, k.b].includes('red') && [k.a, k.b].includes('blue') && k.stage === 'league');
assert.throws(() => F.result(s, rb.id, { winner: rb.a === 'red' ? 'b' : 'a' }), /already started/);
assert.throws(() => F.setLeaguePoints(s, 3, 1), /already used/);
F.result(s, final.id, { winner: 'b', scoreA: '1', scoreB: '2' });
let o = gameOutcome(s, 'Chess');
assert.deepEqual([o.gold, o.silver, o.bronze], ['blue', 'red', 'purple']);

// Knockout for Cricket
F.generate(s, 'Cricket', 'knockout', { shuffle: false });
const ck = matchesFor(s, 'Cricket');
const [sf1, sf2, third, fin] = ck;
assert.equal(fin.aFrom, `W:${sf1.id}`);
F.result(s, sf1.id, { winner: 'a' }); // red beats yellow
F.result(s, sf2.id, { winner: 'b' }); // purple beats blue
assert.equal(sideTeam(s, fin, 'a'), 'red');
assert.equal(sideTeam(s, fin, 'b'), 'purple');
assert.equal(sideTeam(s, third, 'a'), 'yellow');
F.result(s, third.id, { winner: 'b' });
F.result(s, fin.id, { winner: 'a' });
o = gameOutcome(s, 'Cricket');
assert.deepEqual([o.gold, o.silver, o.bronze], ['red', 'purple', 'blue']);
assert.throws(() => F.clearResult(s, sf1.id), /Clear Final first|Clear 3rd place first/);
assert.throws(() => F.generate(s, 'Cricket', 'league'), /Delete them first/);

// League only for Carrom with a draw
F.generate(s, 'Carrom', 'league', { shuffle: true });
matchesFor(s, 'Carrom').forEach((m) => F.result(s, m.id, { winner: 'draw' }));
assert.equal(standings(s, 'Carrom').every((r) => r.pts === 3 && r.tied), true);
assert.equal(gameOutcome(s, 'Carrom').gold, null); // level at the top → needs a play-off
const po = F.saveMatch(s, null, { game: 'Carrom', label: 'Final', stage: 'final', a: 't:yellow', b: 't:blue' });
F.result(s, po.id, { winner: 'a' });
assert.equal(gameOutcome(s, 'Carrom').gold, 'yellow');

// custom match editing
const m = F.saveMatch(s, null, { game: 'Badminton', label: 'Exhibition', stage: 'league', a: 't:red', b: 't:blue', date: '2027-01-16', time: '09:30', venue: 'Court 1' });
assert.equal(s.formats.Badminton, 'custom');
assert.throws(() => F.saveMatch(s, m.id, { stage: 'league', a: 't:red', b: 't:red' }), /itself/);
F.start(s, m.id);
assert.throws(() => F.saveMatch(s, m.id, { stage: 'league', a: 't:red', b: 't:purple' }), /locked|Clear it/);
F.saveMatch(s, m.id, { label: 'Exhibition', time: '10:00' }); // selects disabled → undefined teams = unchanged
assert.equal(m.time, '10:00');
assert.equal(m.b, 'blue');

const medals = medalTable(s);
console.log(medals.map((r) => `${r.id} ${r.gold}/${r.silver}/${r.bronze}`).join(' | '));
console.log('ALL TESTS PASSED');
