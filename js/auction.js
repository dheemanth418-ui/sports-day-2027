// Auction domain model: default state, derived numbers and every action the
// admin can take. Actions mutate a draft copy of the state and throw an Error
// with a friendly message when something is not allowed.

export const GAMES = ['Chess', 'Carrom', 'Badminton', 'Cricket'];
export const GAME_ICON = { Chess: '♞', Carrom: '◎', Badminton: '🏸', Cricket: '🏏' };

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

// House rules shown on the Rules page. The admin can edit these any time.
export const DEFAULT_RULES = [
  'Mentors and captains are assigned to their teams before the auction and are not auctioned.',
  'A team can retain at most 1 player, for 100 points. The retained player may decline the retention.',
  'The order of players is decided by chit picking. The auction is held in 2 sets: Set 1 has 23 players (8 female and 15 male, by chit picking); Set 2 has the rest plus the unsold players.',
  'By the end of Set 1 each team should have at least 2 female players (counting retained players, captains and mentors). Only 1 team may have 3 female players at the end of Set 1.',
  'Each team must have at least 4 female players. Only 1 team may have 5 (first come, first served).',
  'Every team should end the auction with 14 players.',
  'If all teams have 12 players and only 1 player is left, the team with the highest wallet balance takes that player as its 13th, at its option (it must have at least the base value). If no team has the base value, the player goes by chit picking. Any other situation is decided by the captains.',
  'Jump bids are not allowed. No trade-offs between teams.',
  'Mandatory release: if a team runs out of purse, or cannot afford its remaining players at the base value, its highest-bid player goes back into the pool. The releasing team cannot bid for that player and gets that bid price back.',
  'Optional release: once all mandatory releases are done, a team may secretly tell the auctioneer to release one player of its choice and gets the bid price back. The releasing team may bid for that player again.',
  'If 2 or more teams have the same balance at the end and players are still unpicked, those players go by chit picking.',
  'Anyone who joins the firm after the auction is allotted by chit draw, only when all teams have the same number of players. Otherwise the draw is among the teams with fewer players until all are equal again.',
  'Any player unsold in the auction is re-auctioned at the end.',
  'If a team that picked 14 players loses a player to illness or any other unavoidable reason, it gets first choice of a new joinee as a replacement, ahead of a team that picked 13.',
  'Captains and teams must make sure the auction closes fairly and smoothly. Participation is mandatory.',
  'Any problem in the auction will be decided by CODE.',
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
const raiseText = (st) => (st.incrementFrom > 0 && st.increment2 && st.increment2 !== st.increment
  ? `+${st.increment} up to ${st.incrementFrom} points, then +${st.increment2}`
  : `+${st.increment}`);
export { raiseText };

// Rules the software enforces automatically, worded from the current settings.
export function systemRules(s) {
  const st = s.settings;
  const reserve = Math.max(0, st.maxSquad - 1) * st.basePrice;
  const fem = st.minFemale > 0 || st.maxFemale > 0;
  return [
    `Each team has a purse of ${st.purse} points for the whole auction.${st.retainPrice ? ` A retained player costs ${st.retainPrice} points from it.` : ''}`,
    `Bidding for a player starts at the player's base price (${st.basePrice} points).`,
    st.jumpBids
      ? `Each raise must be at least ${raiseText(st).replace(/\+/g, '')} points above the current bid.`
      : `Each bid goes up by exactly ${raiseText(st)} points. Jump bids are not allowed.`,
    'A team cannot raise its own bid. Another team must bid in between.',
    `A squad has ${st.maxSquad} players, counting the mentor, captain and retained player. A team with a full squad cannot bid.`,
    ...(fem ? [`Each team needs at least ${st.minFemale} female players${st.maxFemale ? `, and at most ${st.maxFemale}` : ''}${st.maxFemale > st.minFemale ? ` (only ${st.maxFemaleTeams || 1} team may go above ${st.minFemale}, first come first served)` : ''}. A team that still needs female players cannot fill those places with male players.`] : []),
    `A team must keep enough points to fill its remaining squad places at the base price. Its "max bid" is its purse left minus ${st.basePrice} points for every other empty place (at the start: ${st.purse} − ${reserve} = ${Math.max(0, st.purse - reserve)}).`,
    st.maxBidCap > 0
      ? `No single player can be bought for more than ${st.maxBidCap} points.`
      : 'There is no upper limit on a single player\'s price, other than the team\'s max bid.',
    'A player with no bids is marked UNSOLD and goes back into the pool for a later round.',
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
      purse: 700,
      basePrice: 20,
      increment: 3, // raise below `incrementFrom`
      increment2: 5, // raise from `incrementFrom` upwards
      incrementFrom: 50,
      jumpBids: false, // false = every bid must be exactly the next raise
      maxSquad: 14,
      maxBidCap: 0, // 0 = no cap on a single player's price
      retainPrice: 100,
      minFemale: 4,
      maxFemale: 5,
      maxFemaleTeams: 1, // how many teams may go above minFemale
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
  const { purse, maxSquad, basePrice } = s.settings;
  return s.teams.map((t) => {
    const squad = s.players.filter((p) => inTeam(p) && p.team === t.id);
    const spent = squad.reduce((sum, p) => sum + (p.price || 0), 0);
    const left = purse - spent;
    const slots = maxSquad - squad.length;
    // A team must keep enough to buy the rest of its squad at base price.
    const maxBid = slots <= 0 ? 0 : Math.max(0, left - (slots - 1) * basePrice);
    const games = Object.fromEntries(
      GAMES.map((g) => [g, squad.filter((p) => (p.games || []).includes(g)).length]),
    );
    const female = squad.filter((p) => p.gender === 'F').length;
    return { ...t, squad, spent, left, slots, maxBid, games, female };
  });
}

export function nextBid(s) {
  const a = s.auction;
  return a.team ? a.bid + stepAt(s, a.bid) : a.bid;
}

// Female-player limits: why `team` may not buy `player` (or null if it may).
export function genderCheck(s, stats, team, player) {
  const { minFemale = 0, maxFemale = 0, maxFemaleTeams = 1 } = s.settings;
  if (!player || !player.gender) return null;
  if (player.gender === 'F') {
    if (maxFemale > 0 && team.female >= maxFemale) return `Already has ${team.female} female players (max ${maxFemale})`;
    if (maxFemale > minFemale && minFemale > 0 && team.female >= minFemale) {
      const above = stats.filter((t) => t.id !== team.id && t.female > minFemale).length;
      if (above >= maxFemaleTeams) return `Only ${maxFemaleTeams} team may have more than ${minFemale} female players`;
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
  const g = genderCheck(s, stats, st, s.players.find((p) => p.id === a.playerId));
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
export function sellCheck(s, teamId, amount) {
  const a = s.auction;
  if (a.status !== 'live') return 'No player is on the block';
  const stats = teamStats(s);
  const st = stats.find((t) => t.id === teamId);
  if (!st) return 'Choose the team';
  if (st.slots <= 0) return 'Squad is full';
  const p = s.players.find((x) => x.id === a.playerId);
  const g = genderCheck(s, stats, st, p);
  if (g) return g;
  if (!Number.isInteger(amount)) return 'Type the points';
  if (p && amount < p.basePrice) return `At least the base price (${p.basePrice})`;
  if (amount > st.maxBid) return `Max possible is ${st.maxBid}`;
  if (s.settings.maxBidCap > 0 && amount > s.settings.maxBidCap) return `Player price cap is ${s.settings.maxBidCap}`;
  return null;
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
    let pool = s.players.filter((p) => inAuction(p) && p.status === 'available');
    if (!pool.length) pool = s.players.filter((p) => inAuction(p) && p.status === 'unsold');
    if (!pool.length) throw new Error('No players left to auction');
    actions.bring(s, pool[Math.floor(Math.random() * pool.length)].id);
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
    if (!a.team) throw new Error('No bids yet: record a bid or mark Unsold');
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
    Object.assign(p, { status: 'sold', team: a.team, price: a.bid });
    a.status = 'sold';
    a.resultId = uid();
    s.log.unshift({ id: a.resultId, type: 'sold', playerId: p.id, team: a.team, price: a.bid, t: Date.now() });
  },

  // The auctioneer types the final points and the team: sold in one step.
  sellTo(s, teamId, points) {
    const amount = typeof points === 'number' ? points : parseInt(points, 10);
    const err = sellCheck(s, teamId, Number.isFinite(amount) ? amount : NaN);
    if (err) throw new Error(err);
    Object.assign(s.auction, { bids: [{ team: teamId, amount, t: Date.now() }], bid: amount, team: teamId, call: 0 });
    actions.sold(s);
  },

  // Undo the latest Sold/Unsold: the player goes back on the block (or to the pool
  // if another player is on the block now) and any points go back to the team.
  undoLast(s) {
    const last = s.log[0];
    if (!last) throw new Error('Nothing to undo');
    const busy = s.auction.status === 'live' && s.auction.playerId !== last.playerId;
    actions.revert(s, last.playerId);
    if (!busy) actions.bring(s, last.playerId);
    return getPlayer(s, last.playerId).name;
  },

  // An unsold player on the stage goes straight back on the block.
  bringBack(s) {
    const a = s.auction;
    if (a.status !== 'unsold' || !a.playerId) throw new Error('No unsold player on the stage');
    actions.bring(s, a.playerId);
  },

  unsold(s) {
    const a = s.auction;
    if (a.status !== 'live') throw new Error('No player is on the block');
    const p = getPlayer(s, a.playerId);
    Object.assign(p, { status: 'unsold', team: null, price: null });
    a.status = 'unsold';
    a.team = null;
    a.resultId = uid();
    s.log.unshift({ id: a.resultId, type: 'unsold', playerId: p.id, t: Date.now() });
  },

  clearStage(s) {
    if (s.auction.status === 'live' && s.auction.bids.length)
      throw new Error('Bids are in progress: mark Sold/Unsold or undo the bids first.');
    s.auction = idleAuction();
  },

  revert(s, playerId) {
    const p = getPlayer(s, playerId);
    if (p.status === 'assigned') {
      const t = s.teams.find((x) => x.id === p.team);
      if (t && p.role === 'captain' && t.captain === p.name) t.captain = '';
      if (p.role !== 'mentor') p.role = '';
    }
    Object.assign(p, { status: 'available', team: null, price: null });
    s.log = s.log.filter((l) => l.playerId !== playerId);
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
      maxBidCap: toInt(settings.maxBidCap, 0),
      retainPrice: toInt(settings.retainPrice, cur.retainPrice || 0),
      minFemale: toInt(settings.minFemale, cur.minFemale || 0),
      maxFemale: toInt(settings.maxFemale, cur.maxFemale || 0),
      maxFemaleTeams: Math.max(1, toInt(settings.maxFemaleTeams, cur.maxFemaleTeams || 1)),
    };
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
    s.players.forEach((p) => Object.assign(p, { status: 'available', team: null, price: null }));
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
    Object.keys(s).forEach((k) => delete s[k]);
    Object.assign(s, defaultState(), data);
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
