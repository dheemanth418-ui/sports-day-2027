// Phase 3: the Overall Champions points table.
// Teams earn points for where they finish in each game (1st–4th, set per
// game), optionally for every match won or drawn, plus any bonus or penalty
// the Sports Committee awards. Every number is editable by the admin.

import { GAMES, uid } from './auction.js?v=20261216cy';
import { gameOutcome, matchesFor } from './fixtures.js?v=20261216cy';

export const PLACES = ['1st', '2nd', '3rd', '4th'];
export const PLACE_MEDAL = ['🥇', '🥈', '🥉', '4th'];
export const DEFAULT_PLACE_POINTS = [10, 7, 5, 3];

export function defaultPointsSystem() {
  return {
    places: Object.fromEntries(GAMES.map((g) => [g, DEFAULT_PLACE_POINTS.slice()])),
    win: 0, // extra points for every match won (0 = off)
    draw: 0, // extra points for every match drawn / tied
  };
}

export function pointsSystem(s) {
  const d = defaultPointsSystem();
  const p = s.pointsSystem || {};
  return {
    places: Object.fromEntries(GAMES.map((g) => [g, (p.places?.[g] || d.places[g]).map((n) => Number(n) || 0)])),
    win: Number(p.win) || 0,
    draw: Number(p.draw) || 0,
  };
}

// The full table, best first.
export function pointsTable(s) {
  const ps = pointsSystem(s);
  const rows = s.teams.map((t) => ({
    id: t.id, games: {}, placePts: 0, matchPts: 0, wins: 0, draws: 0, adj: 0, total: 0, medals: [0, 0, 0],
  }));
  const get = (id) => rows.find((r) => r.id === id);

  GAMES.forEach((g) => {
    const o = gameOutcome(s, g);
    [o.gold, o.silver, o.bronze, o.fourth].forEach((id, i) => {
      const r = id && get(id);
      if (!r) return;
      r.games[g] = { place: i, pts: ps.places[g][i] };
      r.placePts += ps.places[g][i];
      if (i < 3) r.medals[i]++;
    });
  });

  matchesFor(s).filter((m) => m.status === 'done').forEach((m) => {
    if (m.winner === 'draw') [m.a, m.b].forEach((id) => { const r = id && get(id); if (r) { r.draws++; r.matchPts += ps.draw; } });
    else { const r = get(m[m.winner]); if (r) { r.wins++; r.matchPts += ps.win; } }
  });

  (s.adjustments || []).forEach((a) => { const r = get(a.team); if (r) r.adj += Number(a.points) || 0; });

  rows.forEach((r) => { r.total = r.placePts + r.matchPts + r.adj; });
  const order = s.teams.map((t) => t.id);
  // Tie-break: more golds, then silvers, then bronzes.
  const cmp = (x, y) => y.total - x.total || y.medals[0] - x.medals[0] || y.medals[1] - x.medals[1] || y.medals[2] - x.medals[2];
  rows.sort((x, y) => cmp(x, y) || order.indexOf(x.id) - order.indexOf(y.id));
  rows.forEach((r, i) => {
    r.tied = [rows[i - 1], rows[i + 1]].some((o) => o && cmp(r, o) === 0);
    r.rank = i > 0 && cmp(rows[i - 1], r) === 0 ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

// Overall Champions are declared once every game has its champions,
// unless the top two are still level on points and medals.
export function overallStatus(s) {
  const decided = GAMES.filter((g) => gameOutcome(s, g).gold);
  const table = pointsTable(s);
  const complete = decided.length === GAMES.length;
  const level = complete && table[0]?.tied;
  return {
    decided, complete, level, table,
    champion: complete && !level ? table[0].id : null,
    started: table.some((r) => r.total !== 0) || decided.length > 0,
  };
}

// ── Actions ─────────────────────────────────────────
const toPts = (v) => {
  const n = Number(String(v ?? '').trim());
  if (!Number.isFinite(n) || n < 0 || n > 1000) throw new Error('Points must be a number from 0 to 1000');
  return Math.round(n * 2) / 2; // allow half points
};

export const pointsActions = {
  saveSystem(s, data) {
    const places = Object.fromEntries(GAMES.map((g) => [g, PLACES.map((_, i) => toPts(data[`${g}_${i}`]))]));
    s.pointsSystem = { places, win: toPts(data.win), draw: toPts(data.draw) };
  },

  resetSystem(s) {
    s.pointsSystem = defaultPointsSystem();
  },

  addAdjustment(s, { team, points, reason }) {
    if (!s.teams.some((t) => t.id === team)) throw new Error('Choose a team');
    const n = Number(String(points ?? '').trim());
    if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 1000) throw new Error('Enter the points, e.g. 5 for a bonus or -3 for a penalty');
    const why = String(reason || '').trim();
    if (!why) throw new Error('Give a reason, e.g. Best March Past');
    s.adjustments = [...(s.adjustments || []), { id: uid(), team, points: Math.round(n * 2) / 2, reason: why, t: Date.now() }];
  },

  deleteAdjustment(s, id) {
    s.adjustments = (s.adjustments || []).filter((a) => a.id !== id);
  },
};
