import assert from 'node:assert/strict';
import { defaultState, actions as A, teamStats, nextBid, checkBid, sellCheck, inAuction } from '../js/auction.js?v=20261209k';

const s = defaultState();
assert.equal(s.settings.purse, 700);
assert.equal(s.settings.maxSquad, 14);

// Import: M/F column, mentors kept out of the auction, notes
const r = A.importPlayers(s, [
  'Names, Gender',
  'Asha, F', 'Bina, F', 'Chitra, F', 'Deepa, F', 'Esha, F', 'Farah, F', 'Gita, F',
  'Hari, M', 'Ishan, M', 'Jay, M',
  'Mentor One, M, , , Mentor',
  'Kiran, Male, , , , To confirm',
].join('\n'));
assert.equal(r.added.length, 12);
const P = (n) => s.players.find((p) => p.name === n);
assert.equal(P('Asha').gender, 'F');
assert.equal(P('Asha').dept, '');
assert.equal(P('Kiran').gender, 'M');
assert.equal(P('Kiran').note, 'To confirm');
assert.equal(P('Mentor One').role, 'mentor');
assert.equal(inAuction(P('Mentor One')), false);
assert.throws(() => A.bring(s, P('Mentor One').id), /not auctioned/);
for (let i = 0; i < 30; i++) { A.random(s); assert.notEqual(s.auction.playerId, P('Mentor One').id); A.clearStage(s); }

// Assign mentor, captain, retained
A.assignPlayer(s, P('Mentor One').id, { team: 'red', role: 'mentor' });
A.assignPlayer(s, P('Hari').id, { team: 'red', role: 'captain' });
A.assignPlayer(s, P('Ishan').id, { team: 'red', role: 'retained', price: '100' });
assert.throws(() => A.assignPlayer(s, P('Jay').id, { team: 'red', role: 'retained' }), /already retained/);
let red = teamStats(s).find((t) => t.id === 'red');
assert.equal(red.squad.length, 3);
assert.equal(red.left, 600);
assert.equal(s.teams[0].captain, 'Hari');
// 11 places left: keeps 10 × 20 for the rest
assert.equal(red.maxBid, 600 - 10 * 20);

// Raises: +3 up to 50, then +5; no jump bids
A.bring(s, P('Jay').id);
assert.equal(nextBid(s), 20);
A.bid(s, 'blue');
const seen = [s.auction.bid];
const teams = ['red', 'blue'];
for (let i = 0; s.auction.bid < 65; i++) { A.bid(s, teams[i % 2]); seen.push(s.auction.bid); }
assert.deepEqual(seen, [20, 23, 26, 29, 32, 35, 38, 41, 44, 47, 50, 55, 60, 65]);
assert.match(checkBid(s, 'yellow', 80), /No jump bids: the next bid is 70/);
assert.equal(checkBid(s, 'yellow', 70), null);
A.sold(s);

// Removing a captain clears the team's captain; a mentor stays a mentor
A.revert(s, P('Hari').id);
assert.equal(s.teams[0].captain, '');
assert.equal(P('Hari').role, '');
A.revert(s, P('Mentor One').id);
assert.equal(P('Mentor One').role, 'mentor');
assert.equal(P('Mentor One').team, null);

// Female rules: min 4, max 5, only 1 team above 4
const t2 = defaultState();
t2.settings.maxSquad = 6;
A.importPlayers(t2, Array.from({ length: 12 }, (_, i) => `F${i}, F`).concat(Array.from({ length: 8 }, (_, i) => `M${i}, M`)).join('\n'));
const sell = (name, team) => { A.bring(t2, t2.players.find((p) => p.name === name).id); A.bid(t2, team); A.sold(t2); };
// Red: 2 M then must keep 4 places for women in a squad of 6
sell('M0', 'red'); sell('M1', 'red');
A.bring(t2, t2.players.find((p) => p.name === 'M2').id);
assert.match(checkBid(t2, 'red', 20), /Must keep 4 places for female players/);
assert.equal(checkBid(t2, 'blue', 20), null);
A.unsold(t2);
// Blue gets 5 women; Yellow can reach 4 but not 5
['F0', 'F1', 'F2', 'F3', 'F4'].forEach((n) => sell(n, 'blue'));
A.bring(t2, t2.players.find((p) => p.name === 'F5').id);
assert.match(checkBid(t2, 'blue', 20), /max 5/);
A.unsold(t2);
['F5', 'F6', 'F7', 'F8'].forEach((n) => sell(n, 'yellow'));
A.bring(t2, t2.players.find((p) => p.name === 'F9').id);
assert.match(checkBid(t2, 'yellow', 20), /Only 1 team may have more than 4/);
assert.equal(checkBid(t2, 'red', 20), null);

// Settings round-trip keeps the checkbox off when only the hidden field is sent
A.saveSettings(t2, { ...t2.settings, jumpBids: 'off' }, {});
assert.equal(t2.settings.jumpBids, false);
A.saveSettings(t2, { ...t2.settings, jumpBids: 'on' }, {});
assert.equal(t2.settings.jumpBids, true);
// Going once, going twice: needs a bid; a new bid or an undo stops it
{
  const g = structuredClone(t2);
  g.auction = { ...g.auction, status: 'idle', playerId: null, bids: [], team: null };
  Object.assign(g.settings, { minFemale: 0, maxFemale: 0 }); // this check is about the countdown only
  const pl = g.players.find((p) => !p.role && p.gender !== 'F' && (p.status === 'available' || p.status === 'unsold'));
  A.bring(g, pl.id);
  assert.throws(() => A.going(g), /No bids/);
  A.bid(g, 'red');
  A.going(g); assert.equal(g.auction.call, 1);
  A.going(g); assert.equal(g.auction.call, 2);
  assert.throws(() => A.going(g), /Already going twice/);
  A.bid(g, 'blue'); assert.equal(g.auction.call, 0, 'a new bid stops the countdown');
  A.going(g); A.undoBid(g); assert.equal(g.auction.call, 0, 'undo stops it too');
  A.going(g); A.stopGoing(g); assert.equal(g.auction.call, 0);
  A.going(g); A.going(g); A.sold(g); assert.equal(g.auction.status, 'sold');
}
// Selling at typed points to a team (no bid clicks), Undo and Bring back
{
  const h = defaultState();
  A.importPlayers(h, ['Asha, F', 'Bina, F', 'Hari, M', 'Ishan, M'].join('\n'));
  const P = (n) => h.players.find((p) => p.name === n);
  A.bring(h, P('Hari').id);
  assert.throws(() => A.sellTo(h, '', 40), /Choose the team/);
  assert.throws(() => A.sellTo(h, 'red', ''), /Type the points/);
  assert.throws(() => A.sellTo(h, 'red', 10), /base price/);
  assert.throws(() => A.sellTo(h, 'red', 999), /Max possible/);
  assert.equal(sellCheck(h, 'red', 47), null);
  A.sellTo(h, 'red', '47');
  assert.equal(P('Hari').status, 'sold'); assert.equal(P('Hari').price, 47); assert.equal(P('Hari').team, 'red');
  assert.equal(h.auction.status, 'sold'); assert.equal(h.auction.bid, 47);
  assert.equal(teamStats(h).find((t) => t.id === 'red').left, 653);
  // Undo: Hari back on the block, points back to Red
  assert.equal(A.undoLast(h), 'Hari');
  assert.equal(h.auction.status, 'live'); assert.equal(h.auction.playerId, P('Hari').id);
  assert.equal(P('Hari').status, 'available'); assert.equal(teamStats(h).find((t) => t.id === 'red').left, 700);
  A.sellTo(h, 'blue', 50);
  // Unsold, then bring back
  A.bring(h, P('Ishan').id); A.unsold(h);
  A.bringBack(h); assert.equal(h.auction.status, 'live'); assert.equal(h.auction.playerId, P('Ishan').id);
  assert.throws(() => A.bringBack(h), /No unsold player/);
  // Undo while another player is on the block: the last result just goes back to the pool
  A.sellTo(h, 'red', 30);
  A.bring(h, P('Asha').id);
  A.undoLast(h);
  assert.equal(P('Ishan').status, 'available'); assert.equal(h.auction.playerId, P('Asha').id);
  assert.throws(() => A.undoLast(defaultState()), /Nothing to undo/);
}
console.log('ALL TESTS PASSED');
