import assert from 'node:assert/strict';
import { defaultState, actions as A, teamStats, nextBid, checkBid, sellCheck, inAuction, offLadder, set1Active, mandatoryPick } from '../js/auction.js?v=20261216e';

const s = defaultState();
s.settings.retainPrice = 100; // retention is no longer in the rules; still works if set
assert.equal(s.settings.purse, 600);
assert.equal(s.settings.minSquad, 13);
assert.equal(s.settings.maxSquad, 13);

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
assert.equal(red.left, 500);
assert.equal(s.teams[0].captain, 'Hari');
// 10 places left to reach 13: keeps 9 × 20 for the rest
assert.equal(red.maxBid, 500 - 9 * 20);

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
Object.assign(t2.settings, { maxSquad: 6, minSquad: 6, maxFemale: 5, set1Female: 0 });
A.importPlayers(t2, Array.from({ length: 24 }, (_, i) => `F${i}, F`).concat(Array.from({ length: 8 }, (_, i) => `M${i}, M`)).join('\n'));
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
  assert.equal(teamStats(h).find((t) => t.id === 'red').left, 553);
  // Undo: Hari back on the block, points back to Red
  assert.equal(A.undoLast(h), 'Hari');
  assert.equal(h.auction.status, 'live'); assert.equal(h.auction.playerId, P('Hari').id);
  assert.equal(P('Hari').status, 'available'); assert.equal(teamStats(h).find((t) => t.id === 'red').left, 600);
  A.sellTo(h, 'blue', 50);
  // Unsold, then bring back
  A.bring(h, P('Ishan').id); A.unsold(h);
  A.bringBack(h); assert.equal(h.auction.status, 'live'); assert.equal(h.auction.playerId, P('Ishan').id);
  assert.throws(() => A.bringBack(h), /No unsold player/);
  // Undo while another player is on the block: the last result just goes back to the pool
  A.sellTo(h, 'red', 32);
  A.bring(h, P('Asha').id);
  A.undoLast(h);
  assert.equal(P('Ishan').status, 'available'); assert.equal(h.auction.playerId, P('Asha').id);
  assert.throws(() => A.undoLast(defaultState()), /Nothing to undo/);
}

// Only the prices the bidding can reach: 20, 23 … 50, 55 …
{
  const k = defaultState();
  assert.equal(offLadder(k, 20, 20), null); assert.equal(offLadder(k, 20, 47), null);
  assert.equal(offLadder(k, 20, 50), null); assert.equal(offLadder(k, 20, 65), null);
  assert.deepEqual(offLadder(k, 20, 30), [29, 32]); assert.deepEqual(offLadder(k, 20, 52), [50, 55]);
  A.importPlayers(k, 'Om, M');
  A.bring(k, k.players[0].id);
  assert.match(sellCheck(k, 'red', 30), /Not a valid bid: 29 or 32/);
}
// Squads of 13; only 2 teams may have 14
{
  const q = defaultState();
  Object.assign(q.settings, { minSquad: 3, maxSquad: 4, maxBigTeams: 2, minFemale: 0, set1Female: 0 });
  A.importPlayers(q, Array.from({ length: 16 }, (_, i) => `P${i}, M`).join('\n'));
  let n = 0;
  const sellTo = (team) => { A.bring(q, q.players[n++].id); A.sellTo(q, team, 20); };
  ['red', 'blue', 'purple', 'yellow'].forEach((t) => { sellTo(t); sellTo(t); sellTo(t); });
  let st = teamStats(q);
  assert.equal(st[0].need, 0); assert.equal(st[0].slots, 1);
  sellTo('red'); sellTo('blue');
  A.bring(q, q.players[n].id);
  assert.match(sellCheck(q, 'purple', 20), /Only 2 teams may have 4 players/);
  assert.match(sellCheck(q, 'red', 20), /Squad is full/);
  // max bid keeps base price only for the places needed to reach the minimum
  const r2 = defaultState();
  assert.equal(teamStats(r2)[0].maxBid, 600 - 12 * 20);
}
// Female supply: a team can't take an extra woman while others still need theirs
{
  const f = defaultState();
  Object.assign(f.settings, { set1Female: 0 });
  A.importPlayers(f, Array.from({ length: 16 }, (_, i) => `W${i}, F`).join('\n'));
  let n = 0;
  const sellTo = (team) => { A.bring(f, f.players[n++].id); A.sellTo(f, team, 20); };
  ['red', 'blue', 'purple', 'yellow'].forEach((t) => { for (let i = 0; i < 3; i++) sellTo(t); });
  sellTo('red'); // red now 4; 3 women left, others need 3
  A.bring(f, f.players[n].id);
  assert.match(sellCheck(f, 'red', 20), /Other teams still need 3 female players/);
  assert.equal(sellCheck(f, 'blue', 20), null);
}
// Set 1: 8 women + 12 men by chit; at most 3 women, only 2 teams with 3
{
  const g = defaultState();
  A.importPlayers(g, Array.from({ length: 14 }, (_, i) => `G${i}, F`).concat(Array.from({ length: 30 }, (_, i) => `B${i}, M`)).join('\n'));
  // like the real teams: a female captain and a female mentor already count
  A.assignPlayer(g, g.players.find((p) => p.name === 'G12').id, { team: 'purple', role: 'captain' });
  A.assignPlayer(g, g.players.find((p) => p.name === 'G13').id, { team: 'yellow', role: 'mentor' });
  const res = A.drawSet1(g);
  assert.deepEqual(res, { female: 8, male: 12 });
  assert.equal(g.players.filter((p) => p.set === 1).length, 20);
  assert.equal(set1Active(g), true);
  // Random picks Set 1 first
  for (let i = 0; i < 10; i++) { A.random(g); assert.equal(g.players.find((p) => p.id === g.auction.playerId).set, 1); A.clearStage(g); }
  const women = g.players.filter((p) => p.set === 1 && p.gender === 'F');
  const sellW = (i, team) => { A.bring(g, women[i].id); A.sellTo(g, team, 20); };
  sellW(0, 'red'); sellW(1, 'red');
  A.bring(g, women[2].id);
  assert.equal(sellCheck(g, 'red', 20), null, 'a 3rd woman is fine while others can still reach 2');
  A.sellTo(g, 'red', 20);
  A.bring(g, women[3].id);
  assert.match(sellCheck(g, 'red', 20), /max 3 in Set 1/);
  A.sellTo(g, 'blue', 20); sellW(4, 'blue'); sellW(5, 'blue');
  A.bring(g, women[6].id);
  assert.match(sellCheck(g, 'blue', 20), /max 3 in Set 1/);
  assert.equal(sellCheck(g, 'purple', 20), null);
  assert.throws(() => A.drawSet1(g), /block|started/);
  // Unsold Set-1 players move to Set 2
  A.unsold(g);
  assert.equal(women[6].set, 2);
}
// Releases: mandatory (team can't buy back) and optional; undo
{
  const r = defaultState();
  Object.assign(r.settings, { set1Female: 0, minFemale: 0 });
  A.importPlayers(r, 'Ravi, M\nSam, M');
  const P = (n) => r.players.find((p) => p.name === n);
  A.bring(r, P('Ravi').id); A.sellTo(r, 'red', 50);
  assert.equal(teamStats(r)[0].left, 550);
  assert.equal(A.release(r, P('Ravi').id, true), 'Ravi');
  assert.equal(P('Ravi').status, 'available'); assert.equal(teamStats(r)[0].left, 600);
  A.bring(r, P('Ravi').id);
  assert.match(sellCheck(r, 'red', 20), /mandatory release/);
  assert.equal(sellCheck(r, 'blue', 20), null);
  A.clearStage(r);
  assert.equal(A.undoLast(r), 'Ravi');
  assert.equal(P('Ravi').team, 'red'); assert.equal(P('Ravi').price, 50); assert.equal(P('Ravi').blockedTeam, undefined);
  A.release(r, P('Ravi').id, false);
  // optional release can be any player
  A.bring(r, P('Ravi').id);
  assert.equal(sellCheck(r, 'red', 20), null, 'optional release: the same team may bid again');
  A.sellTo(r, 'red', 20);
  assert.throws(() => A.release(r, P('Sam').id), /Only a player bought/);
}
// Restarting the auction keeps mentors and captains in their teams
{
  const z = defaultState();
  A.importPlayers(z, 'Cap, M\nPl, M');
  A.assignPlayer(z, z.players[0].id, { team: 'red', role: 'captain' });
  A.bring(z, z.players[1].id); A.sellTo(z, 'blue', 20);
  A.resetAuction(z);
  assert.equal(z.players[0].status, 'assigned'); assert.equal(z.players[0].team, 'red');
  assert.equal(z.players[1].status, 'available');
}
// Rule 12: mandatory release is the highest bid, or the top male if a woman can't go
{
  const m = defaultState();
  Object.assign(m.settings, { set1Female: 0, minFemale: 2 });
  A.importPlayers(m, 'Ann, F\nBea, F\nCal, M\nDev, M');
  const P = (n) => m.players.find((p) => p.name === n);
  const buy = (n, pts) => { A.bring(m, P(n).id); A.sellTo(m, 'red', pts); };
  buy('Ann', 80); buy('Bea', 26); buy('Cal', 50); buy('Dev', 41);
  assert.deepEqual(mandatoryPick(m, 'red').map((p) => p.name), ['Cal'], 'Ann is top but Red needs 2 women');
  assert.throws(() => A.release(m, P('Ann').id, true), /must be Cal/);
  m.settings.minFemale = 1;
  assert.deepEqual(mandatoryPick(m, 'red').map((p) => p.name), ['Ann']);
  A.release(m, P('Ann').id, true);
  assert.equal(P('Ann').blockedTeam, 'red');
}
// The ↑ key: raise along the ladder, with or without a team; ↓ takes a raise back
{
  const r = defaultState();
  A.importPlayers(r, ['Names, Gender', 'Uma, F', 'Vik, M', 'Wes, M'].join('\n'));
  const Q = (n) => r.players.find((p) => p.name === n);
  A.bring(r, Q('Vik').id);
  assert.throws(() => A.going(r), /No bids yet/);
  const ladder = [];
  for (let i = 0; i < 13; i++) ladder.push(A.raise(r, null));
  assert.deepEqual(ladder, [20, 23, 26, 29, 32, 35, 38, 41, 44, 47, 50, 55, 60]);
  assert.equal(r.auction.team, null);
  A.undoBid(r);
  assert.equal(r.auction.bid, 55);
  A.raise(r, 'red');
  assert.equal(r.auction.bid, 60);
  assert.equal(r.auction.team, 'red');
  assert.throws(() => A.raise(r, 'red'), /Red: Already the highest bidder/);
  A.raise(r, 'blue');
  assert.equal(r.auction.bid, 65);
  A.going(r); A.going(r);
  assert.equal(r.auction.call, 2);
  A.raise(r, 'red'); // a new bid stops "going"
  assert.equal(r.auction.call, 0);
  A.sellTo(r, 'red', r.auction.bid);
  assert.equal(Q('Vik').price, 70);
  // Rule not followed: back to the pool, points refunded, logged with the reason
  A.release(r, Q('Vik').id, false, 'rule');
  assert.equal(Q('Vik').status, 'available');
  assert.equal(Q('Vik').blockedTeam, undefined);
  assert.equal(r.log[0].reason, 'rule');
  assert.equal(teamStats(r).find((t) => t.id === 'red').left, 600);
  // After a mandatory release the team cannot raise for that player
  A.bring(r, Q('Wes').id); A.raise(r, 'blue'); A.sellTo(r, 'blue', 20);
  A.release(r, Q('Wes').id, true);
  A.bring(r, Q('Wes').id);
  assert.throws(() => A.raise(r, 'blue'), /cannot buy back/);
  A.raise(r, 'red');
  assert.equal(r.auction.bid, 20);
}
// ── Fixes 16 Dec: undo and release edge cases ──
{
  const u = defaultState();
  u.settings = { ...u.settings, maxSquad: 2, minSquad: 2, maxBigTeams: 0, minFemale: 0, set1Female: 0, set1Male: 0 };
  A.importPlayers(u, ['Names, Gender', ...['Aa', 'Bb', 'Cc', 'Dd', 'Ee', 'Ff', 'Gg', 'Hh', 'Ii'].map((n) => `${n}, M`)].join('\n'));
  const U = (n) => u.players.find((p) => p.name === n);
  const sellU = (n, team, pts = 20) => { A.bring(u, U(n).id); A.sellTo(u, team, pts); };
  // a sale can never go below the current bid
  A.bring(u, U('Aa').id); A.raise(u, 'red'); A.raise(u, 'blue'); A.raise(u, 'red');
  assert.ok(u.auction.bid > 20); assert.match(sellCheck(u, 'purple', 20) || '', /current bid is already/);
  A.sellTo(u, 'blue', u.auction.bid);
  // undo of a buy-back after a mandatory release keeps the block
  sellU('Bb', 'red', 32);
  A.release(u, U('Bb').id, true);
  sellU('Bb', 'purple', 20);
  A.undoLast(u);
  assert.equal(U('Bb').blockedTeam, 'red');
  assert.equal(u.auction.playerId, U('Bb').id);
  assert.ok(u.log.some((l) => l.type === 'released' && l.playerId === U('Bb').id), 'the release stays in the log');
  assert.match(sellCheck(u, 'red', 20) || '', /cannot buy back/);
  A.sellTo(u, 'purple', 20);
  // undoing an old release when the team has filled the place since is refused
  sellU('Cc', 'yellow'); sellU('Dd', 'yellow');
  const rel = A.release(u, U('Dd').id, false) && u.log[0].id;
  sellU('Ee', 'yellow');
  assert.throws(() => A.undoRelease(u, rel), /squad is full/);
  // a mandatory release is refused when no other team has room
  sellU('Ff', 'red'); sellU('Gg', 'red'); sellU('Hh', 'blue'); sellU('Ii', 'purple');
  assert.throws(() => A.release(u, U('Ee').id, true), /No other team has a free place/);
}
// undoing an Unsold in Set 1 keeps the player in Set 1
{
  const v = defaultState();
  A.importPlayers(v, 'Names, Gender\nZz, F');
  const z = v.players[0];
  z.set = 1;
  A.bring(v, z.id); A.unsold(v);
  assert.equal(z.set, 2);
  A.undoLast(v);
  assert.equal(z.set, 1);
  assert.equal(v.auction.status, 'live');
}
// the auctioneer may sell above max bid, but not above the points left
{
  const w = defaultState();
  A.importPlayers(w, 'Names, Gender\nOo, M');
  A.bring(w, w.players[0].id);
  const red = teamStats(w).find((t) => t.id === 'red');
  assert.match(sellCheck(w, 'red', red.maxBid + 5) || '', /Max possible/);
  const over = [...Array(400).keys()].map((k) => red.maxBid + 1 + k).find((n) => !offLadder(w, 20, n));
  assert.equal(sellCheck(w, 'red', over, { overMax: true }), null);
  assert.match(sellCheck(w, 'red', red.left + 50, { overMax: true }) || '', /pts left|valid bid/);
  A.sellTo(w, 'red', over, { overMax: true });
  assert.equal(w.players[0].price, over);
}
console.log('ALL TESTS PASSED');
