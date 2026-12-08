import assert from 'node:assert/strict';
import { defaultState } from '../js/auction.js?v=20261208c';
import { fixtureActions as F, matchesFor, gameOutcome } from '../js/fixtures.js?v=20261208c';
import { pointsTable, overallStatus, pointsActions as P, pointsSystem } from '../js/points.js?v=20261208c';

const s = defaultState();
// Defaults: 10/7/5/3 per game, no match points
assert.deepEqual(pointsSystem(s).places.Chess, [10, 7, 5, 3]);
assert.equal(overallStatus(s).champion, null);

// Knockout in every game; `order` = [champion, runner-up, third, fourth]
function play(game, [w1, w2, w3, w4]) {
  F.generate(s, game, 'knockout', { shuffle: false }); // SF1 red v yellow, SF2 blue v purple
  const [sf1, sf2, third, fin] = matchesFor(s, game);
  const winOf = (m, team) => F.result(s, m.id, { winner: m.a === team ? 'a' : 'b' });
  const sf1Winner = [w1, w2].find((t) => ['red', 'yellow'].includes(t));
  const sf2Winner = [w1, w2].find((t) => ['blue', 'purple'].includes(t));
  winOf(sf1, sf1Winner); winOf(sf2, sf2Winner);
  F.start(s, fin.id); winOf(fin, w1);
  F.start(s, third.id); winOf(third, w3);
  const o = gameOutcome(s, game);
  assert.deepEqual([o.gold, o.silver, o.bronze, o.fourth], [w1, w2, w3, w4], game);
}

play('Chess', ['red', 'blue', 'yellow', 'purple']);
let st = overallStatus(s);
assert.equal(st.complete, false);
assert.deepEqual(st.table.map((r) => [r.id, r.total]), [['red', 10], ['blue', 7], ['yellow', 5], ['purple', 3]]);

play('Carrom', ['blue', 'red', 'purple', 'yellow']);
play('Badminton', ['purple', 'yellow', 'red', 'blue']);
// red 10+7+5=22, blue 7+10+3=20, purple 3+5+10=18, yellow 5+3+7=15
play('Cricket', ['yellow', 'purple', 'blue', 'red']);
// red 25, blue 25, purple 25, yellow 25 → all level; medals: red 1/1/1, blue 1/1/1, purple 1/1/1, yellow 1/1/1
st = overallStatus(s);
assert.equal(st.complete, true);
assert.equal(st.level, true);
assert.equal(st.champion, null);

// A bonus breaks the tie
P.addAdjustment(s, { team: 'purple', points: '5', reason: 'Best March Past' });
st = overallStatus(s);
assert.equal(st.champion, 'purple');
assert.equal(st.table[0].total, 30);

// A penalty and a weighted game change it again
P.addAdjustment(s, { team: 'purple', points: '-6', reason: 'Late reporting' });
const data = { win: '1', draw: '0' };
['Chess', 'Carrom', 'Badminton', 'Cricket'].forEach((g) => [20, 14, 10, 6].forEach((n, i) => { data[`${g}_${i}`] = g === 'Cricket' ? n : [10, 7, 5, 3][i]; }));
P.saveSystem(s, data);
st = overallStatus(s);
// Cricket doubled: yellow +10 → 35, purple +7 (−1 net bonus) → 31... plus 1 per win
const totals = Object.fromEntries(st.table.map((r) => [r.id, r.total]));
assert.equal(st.champion, st.table[0].id);
assert.equal(st.table[0].id, 'yellow');
assert.ok(totals.yellow > totals.purple);

// Validation
assert.throws(() => P.addAdjustment(s, { team: 'red', points: '0', reason: 'x' }), /Enter the points/);
assert.throws(() => P.addAdjustment(s, { team: 'red', points: '3', reason: '' }), /reason/);
assert.throws(() => P.saveSystem(s, { ...data, Chess_0: '-1' }), /0 to 1000/);
P.deleteAdjustment(s, s.adjustments[0].id);
assert.equal(s.adjustments.length, 1);
console.log(st.table.map((r) => `${r.id} ${r.total}`).join(' | '));
console.log('ALL TESTS PASSED');
