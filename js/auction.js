// Auction domain model: default state, derived numbers and every action the
// admin can take. Actions mutate a draft copy of the state and throw an Error
// with a friendly message when something is not allowed.

export const GAMES = ['Chess', 'Carrom', 'Badminton', 'Cricket'];
export const GAME_ICON = { Chess: '♞', Carrom: '◎', Badminton: '🏸', Cricket: '🏏' };

export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

// House rules shown on the Rules page. The admin can edit these any time.
export const DEFAULT_RULES = [
  'Team captains are pre-assigned to their team and are not part of the auction.',
  'Every registered participant goes into the player pool. Players cannot choose their team.',
  'Only the team captain (or one nominated bidder per team) may bid.',
  'A bid is final once it is called out and recorded. It cannot be withdrawn.',
  'The auctioneer calls "Going once, going twice, SOLD". The highest bid at that moment wins.',
  'If no team bids at base price, the player is marked UNSOLD.',
  'Unsold players may be brought back in a later round at their base price.',
  'Points left in a purse after the auction have no other use and do not carry over.',
  'Players bought by a team must represent that team in every game they registered for.',
  "In any dispute, the Sports Committee's decision is final.",
];

// Rules the software enforces automatically, worded from the current settings.
export function systemRules(s) {
  const st = s.settings;
  const reserve = Math.max(0, st.maxSquad - 1) * st.basePrice;
  return [
    `Each team has a purse of ${st.purse} points for the whole auction.`,
    `Bidding for a player starts at the player's base price (default ${st.basePrice} points; star players may have a higher base price).`,
    `Each raise must be at least ${st.increment} points above the current bid.`,
    'A team cannot raise its own bid. Another team must bid in between.',
    `A squad can have at most ${st.maxSquad} players. A team with a full squad cannot bid.`,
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
});

export function defaultState() {
  return {
    version: 1,
    settings: {
      eventName: 'Sports Day 2027',
      purse: 1000,
      basePrice: 20,
      increment: 10,
      maxSquad: 12,
      maxBidCap: 0, // 0 = no cap on a single player's price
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
    const squad = s.players.filter((p) => p.status === 'sold' && p.team === t.id);
    const spent = squad.reduce((sum, p) => sum + (p.price || 0), 0);
    const left = purse - spent;
    const slots = maxSquad - squad.length;
    // A team must keep enough to buy the rest of its squad at base price.
    const maxBid = slots <= 0 ? 0 : Math.max(0, left - (slots - 1) * basePrice);
    const games = Object.fromEntries(
      GAMES.map((g) => [g, squad.filter((p) => (p.games || []).includes(g)).length]),
    );
    return { ...t, squad, spent, left, slots, maxBid, games };
  });
}

export function nextBid(s) {
  const a = s.auction;
  return a.team ? a.bid + s.settings.increment : a.bid;
}

export function checkBid(s, teamId, amount) {
  const a = s.auction;
  if (a.status !== 'live') return 'No player is on the block';
  if (a.team === teamId) return 'Already the highest bidder';
  const st = teamStats(s).find((t) => t.id === teamId);
  if (!st) return 'Unknown team';
  if (st.slots <= 0) return 'Squad is full';
  const min = a.team ? a.bid + s.settings.increment : a.bid;
  if (!Number.isFinite(amount) || amount < min) return `Bid must be at least ${min}`;
  if (amount > st.maxBid) return `Max possible bid is ${st.maxBid}`;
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

// ── Actions ────────────────────────────────────────────────
export const actions = {
  bring(s, playerId) {
    if (s.auction.status === 'live')
      throw new Error('Finish the current player first: mark Sold or Unsold.');
    const p = getPlayer(s, playerId);
    if (p.status === 'sold') throw new Error(`${p.name} is already sold`);
    s.auction = { ...idleAuction(), status: 'live', playerId: p.id, bid: p.basePrice };
  },

  random(s) {
    let pool = s.players.filter((p) => p.status === 'available');
    if (!pool.length) pool = s.players.filter((p) => p.status === 'unsold');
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
  },

  undoBid(s) {
    const a = s.auction;
    if (a.status !== 'live' || !a.bids.length) throw new Error('No bid to undo');
    a.bids.pop();
    const last = a.bids[a.bids.length - 1];
    a.bid = last ? last.amount : getPlayer(s, a.playerId).basePrice;
    a.team = last ? last.team : null;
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
      games: cleanGames(data.games),
      basePrice: toInt(data.basePrice, s.settings.basePrice),
      note: String(data.note || '').trim(),
      status: 'available',
      team: null,
      price: null,
    });
  },

  updatePlayer(s, id, data) {
    const p = getPlayer(s, id);
    const name = String(data.name || '').trim();
    if (!name) throw new Error('Player name is required');
    if (s.players.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase()))
      throw new Error(`${name} already exists`);
    Object.assign(p, {
      name,
      dept: String(data.dept || '').trim(),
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
      const [name, dept, games, base] = line.split(/,|\t/).map((x) => (x || '').trim());
      if (/^name$/i.test(name)) return; // header row
      try {
        actions.addPlayer(s, { name, dept, games, basePrice: base });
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
      maxSquad: Math.max(1, toInt(settings.maxSquad, cur.maxSquad)),
      maxBidCap: toInt(settings.maxBidCap, 0),
    };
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
