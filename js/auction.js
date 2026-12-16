// Auction domain model: default state, derived numbers and every action the
// admin can take. Actions mutate a draft copy of the state and throw an Error
// with a friendly message when something is not allowed.

export const GAMES = ['Chess', 'Carrom', 'Badminton', 'Cricket'];
export const GAME_ICON = { Chess: '♞', Carrom: '◎', Badminton: '🏸', Cricket: '🏏' };

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

// House rules shown on the Rules page. The admin can edit these any time.
export const DEFAULT_RULES = [
  'Arun and Hemasundar will be the auctioneers.',
  'The order of players is decided at random, in 2 sets (see the next rule).',
  'The auction is held in 2 sets. Set 1 has 20 players: 8 female and 12 male, chosen by chit picking. Set 2 has the rest of the players plus the unsold players.',
  'By the end of Set 1, each team should have at least 2 female players (counting captains and mentors). Only 2 teams can have 3 female players at the end of Set 1.',
  'Each team must have at least 4 female players.',
  'By the end of the auction each team should have at least 13 players. At least 4 female players are compulsory in each team.',
  'The base value for all players is 20 points.',
  'Total purse: 600 points per team.',
  'Bids go up by 3 points until 50, and by 5 points after that.',
  'Jump bids are not allowed.',
  'No trade-offs between teams (subject to rules 12 and 13).',
  'Mandatory release (defaulting team): if a team\'s purse is exhausted and it does not have the required number of players, or in any situation it does not have the base value in its wallet to buy its remaining players (out of 13), its player with the highest bid automatically goes back into the bidding pool. The releasing team cannot bid for that player. The bid price paid for the released player is credited back to the releasing team. If the highest-bid player is female and releasing her would take the team below its female minimum, the team\'s highest-bid male player is released instead.',
  'Optional release: once all mandatory releases under rule 12 are done, the other teams may release a player of their choice to the pool and get back the bid price paid for that player. The release is not announced to the other teams; it is told to the auctioneer by secret chit. In an optional release, even the releasing team can bid for the released player.',
  'If at the end of the auction 2 or more teams have the same balance and any players are still unpicked, those players will be allotted by chit picking.',
  'Anyone who joins the firm after the auction is allotted to a team by chit draw, only when all teams have the same number of players. If more than one person joins after the auction, the first is allotted by chit draw among all teams; the team that gets them is left out of the next draw(s), and each next joiner is drawn only among the teams with fewer players, until all teams have the same number again. After that, any new joiner is drawn among all teams.',
  'Any player unsold in the auction will be re-auctioned at the end.',
  'Every sport must have female participation from each team.',
  'Unspent purse has no value after the auction, so teams should not hold back points.',
  'Any problem in the auction will be decided by CODE.',
  'To make sure everyone takes part, all captains and teams must see that the auction closes fairly and smoothly.',
];

export const ROLE_LABEL = { mentor: 'Mentor', captain: 'Captain', retained: 'Retained' };
export const GENDER_LABEL = { M: 'Male', F: 'Female' };
// Players who go under the hammer (mentors, captains and retained players don't).
export const inAuction = (p) => !p.role;
export const inTeam = (p) => p.team && (p.status === 'sold' || p.status === 'assigned');

// The raise from the current bid: e.g. +3 until 50, then +5.
export function stepAt(s, bid) {
  const st = s.settings;
  return st.incrementFrom > 0 && bid >= st.incrementFrom ? (st.increment2 || st.increment) : st.increment;
}
// Every price the bidding can stop at, starting from the base price:
// 20, 23, 26 … 50, 55, 60 … (no jump bids). Returns [below, above] when
// `amount` is not one of them, or null when it is.
export function offLadder(s, base, amount) {
  if (s.settings.jumpBids || amount <= base) return null;
  let v = base;
  for (let i = 0; i < 2000 && v < amount; i++) v += stepAt(s, v);
  if (v === amount) return null;
  let lo = base;
  for (let i = 0; i < 2000; i++) { const nx = lo + stepAt(s, lo); if (nx >= amount) break; lo = nx; }
  return [lo, v];
}

// Set 1 is on while any of its players is still waiting to be auctioned.
export const set1Active = (s) =>
  s.players.some((p) => inAuction(p) && p.set === 1 && p.status === 'available');

// Squad size: at least `minSquad`, and only `maxBigTeams` teams may go up to `maxSquad`.
export const squadMin = (st) => Math.min(st.minSquad || st.maxSquad, st.maxSquad);
export const squadText = (st) => (squadMin(st) < st.maxSquad ? `${squadMin(st)}–${st.maxSquad}` : `${st.maxSquad}`);

// The female-player limits that apply right now (Set 1 has its own).
export function femaleRule(s) {
  const st = s.settings;
  if (st.set1Female > 0 && set1Active(s))
    return { min: st.set1MinFemale || 0, max: st.set1MaxFemale || 0, maxTeams: st.set1MaxFemaleTeams || 1, set1: true };
  return { min: st.minFemale || 0, max: st.maxFemale || 0, maxTeams: st.maxFemaleTeams || 1, set1: false };
}

const raiseText = (st) => (st.incrementFrom > 0 && st.increment2 && st.increment2 !== st.increment
  ? `+${st.increment} up to ${st.incrementFrom} points, then +${st.increment2}`
  : `+${st.increment}`);
export { raiseText };

// Rules the software enforces automatically, worded from the current settings.
export function systemRules(s) {
  const st = s.settings;
  const lo = squadMin(st);
  const reserve = Math.max(0, lo - 1) * st.basePrice;
  const fem = st.minFemale > 0 || st.maxFemale > 0;
  return [
    `Each team has a purse of ${st.purse} points for the whole auction.${st.retainPrice ? ` A retained player costs ${st.retainPrice} points from it.` : ''}`,
    `Bidding for a player starts at the player's base price (${st.basePrice} points).`,
    st.jumpBids
      ? `Each raise must be at least ${raiseText(st).replace(/\+/g, '')} points above the current bid.`
      : `Each bid goes up by exactly ${raiseText(st)} points. Jump bids are not allowed, so a player can only be sold at ${st.basePrice}, ${st.basePrice + st.increment}, ${st.basePrice + 2 * st.increment} … points.`,
    'A team cannot raise its own bid. Another team must bid in between.',
    lo < st.maxSquad
      ? `A squad has at least ${lo} players, counting mentors, captains and retained players. Only ${st.maxBigTeams || 0} team${st.maxBigTeams === 1 ? '' : 's'} may have ${st.maxSquad}; the others stop at ${lo}.`
      : `A squad has ${st.maxSquad} players, counting the mentor, captain and retained player. A team with a full squad cannot bid.`,
    ...(fem ? [`Each team needs at least ${st.minFemale} female players${st.maxFemale ? `, and at most ${st.maxFemale}` : ''}${st.maxFemale > st.minFemale ? ` (only ${st.maxFemaleTeams || 1} team may go above ${st.minFemale}, first come first served)` : ''}. A team that still needs female players cannot fill those places with male players, and a team cannot take an extra female player while the other teams still need theirs.`] : []),
    ...(st.set1Female > 0 ? [`Set 1 has ${st.set1Female} female and ${st.set1Male} male players, drawn at random. During Set 1 each team must reach at least ${st.set1MinFemale} female players, and only ${st.set1MaxFemaleTeams} team${st.set1MaxFemaleTeams === 1 ? '' : 's'} may have ${st.set1MaxFemale}.`] : []),
    `A team must keep enough points to fill its remaining squad places at the base price. Its "max bid" is its purse left minus ${st.basePrice} points for every other empty place (at the start: ${st.purse} − ${reserve} = ${Math.max(0, st.purse - reserve)}).`,
    st.maxBidCap > 0
      ? `No single player can be bought for more than ${st.maxBidCap} points.`
      : 'There is no upper limit on a single player\'s price, other than the team\'s max bid.',
    'A player with no bids is marked UNSOLD and goes back into the pool for a later round.',
    'A released player goes back into the pool and the bid price is credited back to the team. After a mandatory release that team cannot buy the player again.',
    'The admin can undo a wrongly recorded bid or sale. Points are refunded to the team automatically.',
  ];
}

export const idleAuction = () => ({
  status: 'idle', // idle | live | sold | unsold
  playerId: null,
  bid: 0,
  team: null,
  bids: [],
  resultId: null,
  call: 0, // 1 = "going once", 2 = "going twice"
});

export function defaultState() {
  return {
    version: 1,
    settings: {
      eventName: 'Sports Day 2027',
      purse: 600,
      basePrice: 20,
      increment: 3, // raise below `incrementFrom`
      increment2: 5, // raise from `incrementFrom` upwards
      incrementFrom: 50,
      jumpBids: false, // false = every bid must be exactly the next raise
      maxSquad: 13,
      minSquad: 13, // every team needs this many…
      maxBigTeams: 0, // …and only this many teams may go up to maxSquad
      maxBidCap: 0, // 0 = no cap on a single player's price
      auctionStart: '2026-12-16T16:00', // India time; shown as a countdown before the auction ('' = none)
      retainPrice: 0,
      minFemale: 4,
      maxFemale: 0, // 0 = no maximum
      maxFemaleTeams: 1, // how many teams may go above minFemale
      // Set 1: drawn at random, with its own female-player limits.
      set1Female: 8,
      set1Male: 12,
      set1MinFemale: 2,
      set1MaxFemale: 3,
      set1MaxFemaleTeams: 2,
    },
    rules: DEFAULT_RULES.slice(),
    teams: [
      { id: 'red', name: 'Red', captain: '', color: '#E5484D' },
      { id: 'blue', name: 'Blue', captain: '', color: '#3B82F6' },
      { id: 'purple', name: 'Purple', captain: '', color: '#9B5DE5' },
      { id: 'yellow', name: 'Yellow', captain: '', color: '#F5C518' },
    ],
    players: [],
    auction: idleAuction(),
    log: [],
    // Phase 2: fixtures & results (see fixtures.js)
    matches: [],
    formats: {},
    leaguePoints: { win: 2, draw: 1 },
    // Phase 3: Overall Champions points (null = defaults, see points.js)
    pointsSystem: null,
    adjustments: [],
    updatedAt: Date.now(),
  };
}

// ── Derived numbers ─────────────────────────────────────────
export function teamStats(s) {
  const { purse, maxSquad, basePrice, maxBigTeams = 0 } = s.settings;
  const lo = squadMin(s.settings);
  const sizes = Object.fromEntries(s.teams.map((t) => [t.id, s.players.filter((p) => inTeam(p) && p.team === t.id).length]));
  return s.teams.map((t) => {
    const squad = s.players.filter((p) => inTeam(p) && p.team === t.id);
    const spent = squad.reduce((sum, p) => sum + (p.price || 0), 0);
    const left = purse - spent;
    // Only `maxBigTeams` teams may grow past the minimum squad.
    const big = s.teams.filter((o) => o.id !== t.id && sizes[o.id] > lo).length;
    const cap = lo < maxSquad && squad.length <= lo && big >= maxBigTeams ? lo : maxSquad;
    const slots = cap - squad.length;
    const need = Math.max(0, lo - squad.length); // places still needed to reach the minimum
    // A team must keep enough to buy the rest of its minimum squad at base price.
    const maxBid = slots <= 0 ? 0 : Math.max(0, left - Math.max(0, need - 1) * basePrice);
    const games = Object.fromEntries(
      GAMES.map((g) => [g, squad.filter((p) => (p.games || []).includes(g)).length]),
    );
    const female = squad.filter((p) => p.gender === 'F').length;
    return { ...t, squad, spent, left, slots, need, maxBid, games, female };
  });
}

// The next price on the ladder: the base price for the first bid, then +3 / +5.
export function nextBid(s) {
  const a = s.auction;
  return a.bids.length ? a.bid + stepAt(s, a.bid) : a.bid;
}

// Female-player limits: why `team` may not buy `player` (or null if it may).
export function genderCheck(s, stats, team, player) {
  const { minFemale = 0 } = s.settings;
  if (!player || !player.gender) return null;
  if (player.gender === 'F') {
    const { min, max, maxTeams, set1 } = femaleRule(s);
    const when = set1 ? ' in Set 1' : '';
    if (max > 0 && team.female >= max) return `Already has ${team.female} female players (max ${max}${when})`;
    if (max > min && min > 0 && team.female >= min) {
      const above = stats.filter((t) => t.id !== team.id && t.female > min).length;
      if (above >= maxTeams) return `Only ${maxTeams} team${maxTeams === 1 ? '' : 's'} may have more than ${min} female players${when}`;
    }
    // Leave enough female players for the other teams to reach their minimum.
    if (min > 0 && team.female >= min) {
      const pool = s.players.filter((p) => inAuction(p) && p.gender === 'F' && (set1
        ? p.set === 1 && p.status === 'available'
        : p.status === 'available' || p.status === 'unsold')).length;
      const others = stats.filter((t) => t.id !== team.id).reduce((n, t) => n + Math.max(0, min - t.female), 0);
      if (others > pool - 1) return `Other teams still need ${others} female player${others === 1 ? '' : 's'}${when}`;
    }
    return null;
  }
  const need = Math.max(0, minFemale - team.female);
  if (need > 0 && team.slots - 1 < need) return `Must keep ${need} place${need > 1 ? 's' : ''} for female players`;
  return null;
}

export function checkBid(s, teamId, amount) {
  const a = s.auction;
  if (a.status !== 'live') return 'No player is on the block';
  if (a.team === teamId) return 'Already the highest bidder';
  const stats = teamStats(s);
  const st = stats.find((t) => t.id === teamId);
  if (!st) return 'Unknown team';
  if (st.slots <= 0) return 'Squad is full';
  const p = s.players.find((x) => x.id === a.playerId);
  if (p?.blockedTeam === teamId) return 'Released by this team (mandatory release): cannot buy back';
  const g = genderCheck(s, stats, st, p);
  if (g) return g;
  const min = nextBid(s);
  if (!Number.isFinite(amount) || amount < min) return `Bid must be at least ${min}`;
  if (!s.settings.jumpBids && amount !== min) return `No jump bids: the next bid is ${min}`;
  if (amount > st.maxBid) return `Max possible bid is ${st.maxBid}`;
  if (s.settings.maxBidCap > 0 && amount > s.settings.maxBidCap) return `Player price cap is ${s.settings.maxBidCap}`;
  return null;
}

// Selling straight at a price (the bidding happens in the room): why `teamId`
// may not buy the player on the block for `amount`, or null if it may.
// overMax: the auctioneer may sell above a team's max bid (up to the points it has left);
// the team then releases a player later (rule 12) to fill its squad.
export function sellCheck(s, teamId, amount, { overMax = false } = {}) {
  const a = s.auction;
  if (a.status !== 'live') return 'No player is on the block';
  const stats = teamStats(s);
  const st = stats.find((t) => t.id === teamId);
  if (!st) return 'Choose the team';
  if (st.slots <= 0) return st.squad.length < s.settings.maxSquad ? `Only ${s.settings.maxBigTeams} teams may have ${s.settings.maxSquad} players` : 'Squad is full';
  const p = s.players.find((x) => x.id === a.playerId);
  if (p?.blockedTeam === teamId) return 'Released by this team (mandatory release): cannot buy back';
  const g = genderCheck(s, stats, st, p);
  if (g) return g;
  if (!Number.isInteger(amount)) return 'Type the points';
  if (p && amount < p.basePrice) return `At least the base price (${p.basePrice})`;
  if (a.bids?.length && amount < a.bid) return `The current bid is already ${a.bid}`;
  if (amount > (overMax ? st.left : st.maxBid)) return overMax ? `Only ${st.left} pts left` : `Max possible is ${st.maxBid}`;
  if (s.settings.maxBidCap > 0 && amount > s.settings.maxBidCap) return `Player price cap is ${s.settings.maxBidCap}`;
  const off = p ? offLadder(s, p.basePrice, amount) : null;
  if (off) return `Not a valid bid: ${off[0]} or ${off[1]}`;
  return null;
}

// Rule 12: the player a defaulting team must release: its highest-bid player,
// unless she is female and the team would drop below its female minimum, in
// which case its highest-bid male player. Returns every player tied at that price.
export function mandatoryPick(s, teamId) {
  const stats = teamStats(s).find((t) => t.id === teamId);
  const bought = s.players.filter((p) => p.team === teamId && p.status === 'sold');
  if (!bought.length || !stats) return [];
  const top = (list) => { const m = Math.max(...list.map((p) => p.price || 0)); return list.filter((p) => (p.price || 0) === m); };
  let due = top(bought);
  const keepWomen = stats.female - 1 < (s.settings.minFemale || 0);
  if (keepWomen) {
    const men = due.filter((p) => p.gender !== 'F');
    if (men.length) due = men;
    else {
      const allMen = bought.filter((p) => p.gender !== 'F');
      if (allMen.length) due = top(allMen);
    }
  }
  return due;
}

// ── Helpers ─────────────────────────────────────────────────
const getPlayer = (s, id) => {
  const p = s.players.find((x) => x.id === id);
  if (!p) throw new Error('Player not found');
  return p;
};
const toInt = (v, fallback) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const cleanGames = (games) => {
  const list = Array.isArray(games) ? games : String(games || '').split(/[;|/]+/);
  return GAMES.filter((g) => list.some((x) => String(x).trim().toLowerCase() === g.toLowerCase()));
};
const cleanGender = (v) => {
  const x = String(v || '').trim().toLowerCase();
  return x === 'f' || x === 'female' ? 'F' : x === 'm' || x === 'male' ? 'M' : '';
};

// ── Actions ────────────────────────────────────────────────
export const actions = {
  bring(s, playerId) {
    if (s.auction.status === 'live')
      throw new Error('Finish the current player first: mark Sold or Unsold.');
    const p = getPlayer(s, playerId);
    if (p.status === 'sold') throw new Error(`${p.name} is already sold`);
    if (!inAuction(p) || p.status === 'assigned') throw new Error(`${p.name} is a ${ROLE_LABEL[p.role] || 'team member'} and is not auctioned`);
    s.auction = { ...idleAuction(), status: 'live', playerId: p.id, bid: p.basePrice };
  },

  random(s) {
    let pool = s.players.filter((p) => inAuction(p) && p.status === 'available' && p.set === 1);
    if (!pool.length) pool = s.players.filter((p) => inAuction(p) && p.status === 'available');
    if (!pool.length) pool = s.players.filter((p) => inAuction(p) && p.status === 'unsold');
    if (!pool.length) throw new Error('No players left to auction');
    actions.bring(s, pool[Math.floor(Math.random() * pool.length)].id);
    // Every screen replays the draw from these names, so the room sees it is random.
    Object.assign(s.auction, { random: true, drawFrom: pool.map((p) => p.id), drawnAt: Date.now() });
  },

  bid(s, teamId, amount) {
    const value = amount ?? nextBid(s);
    const err = checkBid(s, teamId, value);
    if (err) throw new Error(err);
    s.auction.bids.push({ team: teamId, amount: value, t: Date.now() });
    s.auction.bid = value;
    s.auction.team = teamId;
    s.auction.call = 0; // a new bid stops "going once, going twice"
  },

  // The ↑ key: raise the price on the block to the next step of the ladder
  // (base price first, then +3 / +5). With a team it is that team's bid;
  // without one it just shows the new price to the room.
  raise(s, teamId) {
    const a = s.auction;
    if (a.status !== 'live') throw new Error('No player is on the block');
    const value = nextBid(s);
    if (teamId) {
      const err = checkBid(s, teamId, value);
      if (err) throw new Error(`${s.teams.find((t) => t.id === teamId)?.name || 'Team'}: ${err}`);
    } else if (s.settings.maxBidCap > 0 && value > s.settings.maxBidCap) {
      throw new Error(`Player price cap is ${s.settings.maxBidCap}`);
    }
    a.bids.push({ team: teamId || null, amount: value, t: Date.now() });
    a.bid = value;
    a.team = teamId || null;
    a.call = 0;
    return value;
  },

  undoBid(s) {
    const a = s.auction;
    if (a.status !== 'live' || !a.bids.length) throw new Error('No bid to undo');
    a.bids.pop();
    const last = a.bids[a.bids.length - 1];
    a.bid = last ? last.amount : getPlayer(s, a.playerId).basePrice;
    a.team = last ? last.team : null;
    a.call = 0;
  },
  // "Going once…", then "Going twice…"; after that the auctioneer sells.
  going(s) {
    const a = s.auction;
    if (a.status !== 'live') throw new Error('No player is on the block');
    if (!a.bids.length) throw new Error('No bids yet: press ↑ to raise the bid, or mark Unsold');
    if ((a.call || 0) >= 2) throw new Error('Already going twice: press SOLD');
    a.call = (a.call || 0) + 1;
  },
  stopGoing(s) {
    s.auction.call = 0;
  },

  sold(s) {
    const a = s.auction;
    if (a.status !== 'live') throw new Error('No player is on the block');
    if (!a.team) throw new Error('No bids yet: record a bid or mark Unsold');
    const p = getPlayer(s, a.playerId);
    const blocked = p.blockedTeam;
    Object.assign(p, { status: 'sold', team: a.team, price: a.bid });
    delete p.blockedTeam;
    a.status = 'sold';
    a.resultId = uid();
    s.log.unshift({ id: a.resultId, type: 'sold', playerId: p.id, team: a.team, price: a.bid, ...(blocked ? { blockedTeam: blocked } : {}), t: Date.now() });
  },

  // The auctioneer types the final points and the team: sold in one step.
  sellTo(s, teamId, points, opts = {}) {
    const amount = typeof points === 'number' ? points : parseInt(points, 10);
    const err = sellCheck(s, teamId, Number.isFinite(amount) ? amount : NaN, opts);
    if (err) throw new Error(err);
    Object.assign(s.auction, { bids: [{ team: teamId, amount, t: Date.now() }], bid: amount, team: teamId, call: 0 });
    actions.sold(s);
  },

  // Undo the latest Sold/Unsold: the player goes back on the block (or to the pool
  // if another player is on the block now) and any points go back to the team.
  undoLast(s) {
    const last = s.log[0];
    if (!last) throw new Error('Nothing to undo');
    if (last.type === 'released') return actions.undoRelease(s, last.id);
    const busy = s.auction.status === 'live' && s.auction.playerId !== last.playerId;
    actions.revert(s, last.playerId, last);
    if (!busy) actions.bring(s, last.playerId);
    return getPlayer(s, last.playerId).name;
  },

  // An unsold player on the stage goes straight back on the block.
  bringBack(s) {
    const a = s.auction;
    if (a.status !== 'unsold' || !a.playerId) throw new Error('No unsold player on the stage');
    actions.bring(s, a.playerId);
  },

  // Rules 12 & 13: a bought player goes back into the pool and the team gets
  // the price back. After a mandatory release the team cannot buy them again.
  // reason 'rule': the sale broke a rule, so it is taken back the same way.
  release(s, playerId, mandatory, reason = '') {
    const p = getPlayer(s, playerId);
    if (p.status !== 'sold') throw new Error('Only a player bought in the auction can be released');
    if (s.auction.status === 'live') throw new Error('Finish the player on the block first');
    const team = p.team, price = p.price, set = p.set;
    if (mandatory) {
      const due = mandatoryPick(s, team);
      if (due.length && !due.some((x) => x.id === p.id))
        throw new Error(`Mandatory release must be ${due.map((x) => x.name).join(' or ')} (rule 12)`);
      // Team cannot buy back: some other team must have room, or nobody could ever buy this player.
      if (!teamStats(s).some((t) => t.id !== team && t.slots > 0))
        throw new Error(`No other team has a free place, so nobody could buy ${p.name}. Use an optional release instead.`);
    }
    Object.assign(p, { status: 'available', team: null, price: null });
    if (mandatory) p.blockedTeam = team; else delete p.blockedTeam;
    if (p.set === 1) p.set = 2; // released players are auctioned with the rest
    s.log.unshift({ id: uid(), type: 'released', playerId: p.id, team, price, mandatory: !!mandatory, ...(set ? { set } : {}), ...(reason ? { reason } : {}), t: Date.now() });
    return p.name;
  },

  undoRelease(s, logId) {
    const l = s.log.find((x) => x.id === logId && x.type === 'released');
    if (!l) throw new Error('Release not found');
    const p = getPlayer(s, l.playerId);
    if (p.status !== 'available' || (s.auction.status === 'live' && s.auction.playerId === p.id))
      throw new Error(`${p.name} has been auctioned again since: undo that first`);
    const t = teamStats(s).find((x) => x.id === l.team);
    if (t && t.slots <= 0) throw new Error(`Team ${t.name} has filled that place since (squad is full): release someone first`);
    if (t && t.left < l.price) throw new Error(`Team ${t.name} has only ${t.left} pts left: cannot take back ${p.name} at ${l.price}`);
    Object.assign(p, { status: 'sold', team: l.team, price: l.price });
    delete p.blockedTeam;
    if (l.set) p.set = l.set;
    s.log = s.log.filter((x) => x !== l);
    return p.name;
  },

  // Rule 3: pick Set 1 by chit (random): set1Female female + set1Male male players.
  drawSet1(s) {
    if (s.auction.status === 'live') throw new Error('Finish the player on the block first');
    if (s.players.some((p) => inAuction(p) && p.status !== 'available'))
      throw new Error('The auction has started: Set 1 can only be drawn before the first sale');
    const { set1Female = 0, set1Male = 0 } = s.settings;
    const pool = s.players.filter((p) => inAuction(p) && p.status === 'available');
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const f = shuffle(pool.filter((p) => p.gender === 'F')).slice(0, set1Female);
    const m = shuffle(pool.filter((p) => p.gender !== 'F')).slice(0, set1Male);
    const pick = new Set([...f, ...m].map((p) => p.id));
    pool.forEach((p) => { p.set = pick.has(p.id) ? 1 : 2; });
    return { female: f.length, male: m.length };
  },

  clearSets(s) {
    s.players.forEach((p) => { delete p.set; });
  },

  unsold(s) {
    const a = s.auction;
    if (a.status !== 'live') throw new Error('No player is on the block');
    const p = getPlayer(s, a.playerId);
    const set = p.set;
    Object.assign(p, { status: 'unsold', team: null, price: null });
    if (p.set === 1) p.set = 2; // rule 3: unsold players go to Set 2
    a.status = 'unsold';
    a.team = null;
    a.resultId = uid();
    s.log.unshift({ id: a.resultId, type: 'unsold', playerId: p.id, ...(set ? { set } : {}), t: Date.now() });
  },

  clearStage(s) {
    if (s.auction.status === 'live' && s.auction.bids.length)
      throw new Error('Bids are in progress: mark Sold/Unsold or undo the bids first.');
    s.auction = idleAuction();
  },

  // entry: undo just this log entry (Undo button), restoring what it changed;
  // without it the player's whole history is cleared (Put back into the pool).
  revert(s, playerId, entry = null) {
    const p = getPlayer(s, playerId);
    if (p.status === 'assigned') {
      const t = s.teams.find((x) => x.id === p.team);
      if (t && p.role === 'captain' && t.captain === p.name) t.captain = '';
      if (p.role !== 'mentor') p.role = '';
    }
    Object.assign(p, { status: 'available', team: null, price: null });
    if (entry) {
      s.log = s.log.filter((l) => l !== entry);
      if (entry.blockedTeam) p.blockedTeam = entry.blockedTeam;
      if (entry.set) p.set = entry.set;
    } else s.log = s.log.filter((l) => l.playerId !== playerId);
    if (s.auction.playerId === playerId && s.auction.status !== 'live') s.auction = idleAuction();
  },

  addPlayer(s, data) {
    const name = String(data.name || '').trim();
    if (!name) throw new Error('Player name is required');
    if (s.players.some((p) => p.name.toLowerCase() === name.toLowerCase()))
      throw new Error(`${name} already exists`);
    s.players.push({
      id: uid(),
      name,
      dept: String(data.dept || '').trim(),
      gender: cleanGender(data.gender),
      role: data.role === 'mentor' ? 'mentor' : '',
      games: cleanGames(data.games),
      basePrice: toInt(data.basePrice, s.settings.basePrice),
      note: String(data.note || '').trim(),
      status: 'available',
      team: null,
      price: null,
    });
  },

  // Put a mentor, captain or retained player straight into a team (no auction).
  assignPlayer(s, id, data) {
    const p = getPlayer(s, id);
    const role = ['mentor', 'captain', 'retained'].includes(data.role) ? data.role : null;
    if (!role) throw new Error('Choose Mentor, Captain or Retained');
    const team = s.teams.find((t) => t.id === data.team);
    if (!team) throw new Error('Choose a team');
    if (s.auction.playerId === id && s.auction.status === 'live') throw new Error(`${p.name} is on the block right now`);
    if (p.status === 'sold') throw new Error(`${p.name} was bought in the auction. Put them back in the pool first.`);
    const price = role === 'retained' ? toInt(data.price, s.settings.retainPrice || 0) : 0;
    // Work out the team's numbers without this player (in case of a re-assignment).
    const stats = teamStats({ ...s, players: s.players.filter((x) => x.id !== id) }).find((t) => t.id === team.id);
    if (stats.slots <= 0) throw new Error(`Team ${team.name} already has ${s.settings.maxSquad} players`);
    if (price > stats.left) throw new Error(`Team ${team.name} has only ${stats.left} points left`);
    if (role === 'retained' && s.players.some((x) => x.id !== id && x.team === team.id && x.status === 'assigned' && x.role === 'retained'))
      throw new Error(`Team ${team.name} has already retained a player`);
    const old = s.teams.find((t) => t.id === p.team);
    if (old && old.captain === p.name && p.role === 'captain') old.captain = '';
    Object.assign(p, { role, status: 'assigned', team: team.id, price });
    if (role === 'captain') team.captain = p.name;
  },

  updatePlayer(s, id, data) {
    const p = getPlayer(s, id);
    const name = String(data.name || '').trim();
    if (!name) throw new Error('Player name is required');
    if (s.players.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()))
      throw new Error(`${name} already exists`);
    const team = s.teams.find((t) => t.id === p.team);
    if (team && p.role === 'captain' && team.captain === p.name) team.captain = name;
    if (p.status !== 'assigned' && 'role' in data) p.role = data.role === 'mentor' ? 'mentor' : '';
    Object.assign(p, {
      name,
      dept: String(data.dept || '').trim(),
      gender: 'gender' in data ? cleanGender(data.gender) : (p.gender || ''),
      games: cleanGames(data.games),
      basePrice: toInt(data.basePrice, p.basePrice),
      note: String(data.note || '').trim(),
    });
    if (s.auction.status === 'live' && s.auction.playerId === id && !s.auction.bids.length)
      s.auction.bid = p.basePrice;
  },

  deletePlayer(s, id) {
    if (s.auction.playerId === id && s.auction.status === 'live')
      throw new Error('This player is on the block right now');
    s.players = s.players.filter((p) => p.id !== id);
    s.log = s.log.filter((l) => l.playerId !== id);
    if (s.auction.playerId === id) s.auction = idleAuction();
  },

  importPlayers(s, text) {
    const added = [], skipped = [];
    text.split(/\r?\n/).forEach((line) => {
      if (!line.trim()) return;
      const [name, second, games, base, role, note] = line.split(/,|\t/).map((x) => (x || '').trim());
      if (/^names?$/i.test(name)) return; // header row
      // The 2nd column is either M/F (gender) or a department.
      const gender = cleanGender(second);
      try {
        actions.addPlayer(s, {
          name, dept: gender ? '' : second, gender, games, basePrice: base, note,
          role: /^mentor$/i.test(role || '') ? 'mentor' : '',
        });
        added.push(name);
      } catch (e) {
        skipped.push(`${name || '(blank)'}: ${e.message}`);
      }
    });
    if (!added.length) throw new Error(skipped[0] || 'Nothing to import');
    return { added, skipped };
  },

  saveSettings(s, settings, teams) {
    const cur = s.settings;
    const next = {
      eventName: String(settings.eventName || cur.eventName).trim(),
      purse: toInt(settings.purse, cur.purse),
      basePrice: toInt(settings.basePrice, cur.basePrice),
      increment: Math.max(1, toInt(settings.increment, cur.increment)),
      increment2: Math.max(1, toInt(settings.increment2, cur.increment2 || cur.increment)),
      incrementFrom: toInt(settings.incrementFrom, cur.incrementFrom || 0),
      jumpBids: 'jumpBids' in settings ? settings.jumpBids === true || settings.jumpBids === 'on' : !!cur.jumpBids,
      maxSquad: Math.max(1, toInt(settings.maxSquad, cur.maxSquad)),
      minSquad: Math.max(1, toInt(settings.minSquad, cur.minSquad || cur.maxSquad)),
      maxBigTeams: toInt(settings.maxBigTeams, cur.maxBigTeams ?? 0),
      maxBidCap: toInt(settings.maxBidCap, 0),
      auctionStart: 'auctionStart' in settings ? String(settings.auctionStart || '').trim() : (cur.auctionStart || ''),
      retainPrice: toInt(settings.retainPrice, cur.retainPrice || 0),
      minFemale: toInt(settings.minFemale, cur.minFemale || 0),
      maxFemale: toInt(settings.maxFemale, cur.maxFemale || 0),
      maxFemaleTeams: Math.max(1, toInt(settings.maxFemaleTeams, cur.maxFemaleTeams || 1)),
      set1Female: toInt(settings.set1Female, cur.set1Female || 0),
      set1Male: toInt(settings.set1Male, cur.set1Male || 0),
      set1MinFemale: toInt(settings.set1MinFemale, cur.set1MinFemale || 0),
      set1MaxFemale: toInt(settings.set1MaxFemale, cur.set1MaxFemale || 0),
      set1MaxFemaleTeams: Math.max(1, toInt(settings.set1MaxFemaleTeams, cur.set1MaxFemaleTeams || 1)),
    };
    if (next.minSquad > next.maxSquad) throw new Error('Minimum squad cannot be more than the maximum');
    if (next.maxFemale && next.maxFemale < next.minFemale)
      throw new Error('Max female players must be at least the minimum (or 0 for no limit)');
    if (next.maxBidCap && next.maxBidCap < next.basePrice)
      throw new Error('Price cap must be higher than the base price (or 0 for no cap)');
    if (typeof settings.rules === 'string')
      s.rules = settings.rules.split(/\r?\n/).map((r) => r.replace(/^\s*(\d+[.)]|[-•*])\s*/, '').trim()).filter(Boolean);
    const tmp = { ...s, settings: next };
    const over = teamStats(tmp).find((t) => t.left < 0);
    if (over) throw new Error(`${over.name} has already spent ${over.spent}. Purse can't be below that.`);
    s.settings = next;
    s.teams.forEach((t) => {
      const u = teams[t.id] || {};
      t.name = String(u.name || t.name).trim() || t.name;
      t.captain = String(u.captain ?? t.captain).trim();
    });
  },

  resetAuction(s) {
    s.players.forEach((p) => { if (p.status !== 'assigned') Object.assign(p, { status: 'available', team: null, price: null }); delete p.blockedTeam; delete p.set; });
    s.auction = idleAuction();
    s.log = [];
  },

  factoryReset(s) {
    Object.keys(s).forEach((k) => delete s[k]);
    Object.assign(s, defaultState());
  },

  restore(s, data) {
    if (!data || !Array.isArray(data.players) || !Array.isArray(data.teams))
      throw new Error('That file is not a Sports Day backup');
    const { _photos, _profiles, ...state } = data; // photos and form answers are stored apart
    Object.keys(s).forEach((k) => delete s[k]);
    Object.assign(s, defaultState(), state);
  },
};

export const SAMPLE_PLAYERS = `Name, Department, Games, Base price
Arjun Rao, Direct Taxes, Cricket;Badminton, 30
Meera Iyer, Audit & Assurance, Chess;Carrom, 20
Karthik S, Indirect Taxes, Cricket, 40
Priya Nair, Accounting & Outsourcing, Badminton;Carrom, 20
Rahul Menon, Corporate Compliance, Cricket;Chess, 30
Sneha Kulkarni, Direct Taxes, Badminton, 20
Vikram Shetty, Audit & Assurance, Cricket;Badminton, 40
Ananya Reddy, Consulting, Chess, 20
Rohit Gowda, Indirect Taxes, Carrom;Cricket, 20
Divya Prakash, Direct Taxes, Badminton;Chess, 30
Suresh Babu, Accounting & Outsourcing, Cricket, 30
Kavya Hegde, Corporate Compliance, Carrom, 20
Nikhil Jain, Consulting, Cricket;Badminton;Chess, 50
Pooja Bhat, Audit & Assurance, Badminton;Carrom, 20
Aditya Varma, Direct Taxes, Cricket;Carrom, 30
Lakshmi Narayan, Indirect Taxes, Chess;Badminton, 20`;
