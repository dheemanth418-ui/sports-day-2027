import { createStore } from './store.js?v=20261216cz';
import { sfx } from './sfx.js?v=20261216cz';
import { readPicture } from './picture.js?v=20261216cz';
import {
  GAMES, GAME_ICON, SAMPLE_PLAYERS, actions, teamStats, sellCheck, systemRules,
  ROLE_LABEL, GENDER_LABEL, inAuction, raiseText, squadText, squadMin, set1Active,
} from './auction.js?v=20261216cz';
import {
  FORMATS, STAGES, SCORE_HINT, MATCH_MINUTES, slug, gameFromSlug, matchesFor, byTime, sideTeam, sourceLabel,
  leagueMatches, leagueComplete, standings, gameOutcome, medalTable, fixtureActions,
} from './fixtures.js?v=20261216cz';
import {
  PLACES, PLACE_MEDAL, pointsSystem, overallStatus, pointsActions,
} from './points.js?v=20261216cz';

// ── Utilities ───────────────────────────────────────
const view = document.getElementById('view');
const modalRoot = document.getElementById('modal-root');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
// The player's own form answers: level in each sport, favourite, achievements.
const LEVEL_MARK = { Beginner: '●○○', Intermediate: '●●○', Pro: '●●●' };
const profileOf = (p) => store?.profiles?.[p?.id] || null;
const favsOf = (pr) => pr?.favourites || (pr?.favourite ? [pr.favourite] : []);
const favText = (pr) => favsOf(pr).map((g) => `${GAME_ICON[g] || ''} ${esc(g)}`).join(' · ');
const levelChips = (pr, big = false) => pr?.levels
  ? `<div class="chips levels${big ? ' big' : ''}">${Object.entries(pr.levels).map(([g, l]) => { const f = favsOf(pr).includes(g); return `<span class="chip lvl-${l.toLowerCase()}${f ? ' fav' : ''}" title="${esc(g)}: ${esc(l)}${f ? ' (favourite)' : ''}">${GAME_ICON[g] || ''} ${esc(g)} <b>${esc(l)}</b>${f ? ' ⭐' : ''}</span>`; }).join('')}</div>`
  : '';

// Countdown to the auction. The start time is India time, so every screen
// counts down to the same moment whatever its own clock's time zone.
const startsAt = (v) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v || '') ? Date.parse(`${v}:00+05:30`) : 0);
const shortLeft = (ms) => {
  const m = Math.max(0, Math.ceil(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m % 60} min`;
};
const cdParts = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
};
function countdown(v) {
  const at = startsAt(v);
  if (!at || at - Date.now() < -3600e3) return ''; // no time set, or long past
  const when = new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  const p = cdParts(at - Date.now());
  return `<div class="countdown${at <= Date.now() ? ' done' : ''}" data-countdown="${at}">
    <div class="cd-boxes">${['Days', 'Hours', 'Minutes', 'Seconds'].map((l, i) => `<div class="cd-box"><b>${String(p[i]).padStart(2, '0')}</b><span>${l}</span></div>`).join('')}</div>
    <div class="cd-now">🔨 Starting now!</div>
    <div class="cd-when">${esc(when)}</div>
  </div>`;
}
// Tick every countdown on the page in place (no full re-render).
setInterval(() => {
  document.querySelectorAll('[data-countdown]').forEach((el) => {
    const left = Number(el.dataset.countdown) - Date.now();
    el.classList.toggle('done', left <= 0);
    cdParts(left).forEach((n, i) => { const b = el.querySelectorAll('.cd-box b')[i]; if (b) b.textContent = String(n).padStart(2, '0'); });
  });
  document.querySelectorAll('[data-countdown-short]').forEach((el) => {
    const left = Number(el.dataset.countdownShort) - Date.now();
    el.textContent = left > 0 ? shortLeft(left) : 'a moment';
  });
}, 1000);

// Player photo if there is one, otherwise their initials.
const avatar = (p, cls = '') => {
  const src = store?.photos?.[p?.id];
  return src
    ? `<span class="avatar photo ${cls}"><img src="${src}" alt="" loading="lazy"></span>`
    : `<span class="avatar ${cls}">${esc(initials(p?.name))}</span>`;
};
const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const onColor = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#1a1a1a' : '#ffffff';
};
const teamVars = (t) => `--c:${t.color};--on:${onColor(t.color)}`;
const teamBadge = (t) => (t ? `<span class="team-badge" style="${teamVars(t)}">${esc(t.name)}</span>` : '');
const gameChips = (games = []) => games.length
  ? `<div class="chips">${games.map((g) => `<span class="chip">${GAME_ICON[g] || ''} ${esc(g)}</span>`).join('')}</div>`
  : '<span class="muted">No games selected</span>';
// Gender is kept only for the female-player rules; it is not shown next to names.
const pMeta = (p) => p.dept || '';
const roleTag = (p) => (p.role ? `<span class="role-tag">${ROLE_LABEL[p.role]}</span>` : '');
const statusText = (p) => (p.status === 'assigned' ? ROLE_LABEL[p.role] || 'In team'
  : p.role === 'mentor' ? 'Mentor · team TBA' : statusLabel[p.status]);
const statusClass = (p) => (p.status === 'assigned' || p.role === 'mentor' ? 'assigned' : p.status);

let store;
let S; // current state
let lastResult; // last sold/unsold result id seen (for confetti)
let lastBidKey = '';
const ui = {
  search: '', status: 'all', game: 'all', team: 'all', adminSearch: '', sellTeam: '',
  formsShow: 'all', formsMentors: 'show', // Player forms filter: all | pending | done | nodob; show | hide
  adminSection: 'auction', // auction | fixtures | data
  adminTab: 'auction', // inside Auction: auction | players | teams
  fxGame: GAMES[0], // inside Fixtures
};

const teamById = (id) => S.teams.find((t) => t.id === id);
const playerById = (id) => S.players.find((p) => p.id === id);
const matchById = (id) => (S.matches || []).find((m) => m.id === id);

// Routes: #/<section>/<sub>, e.g. #/auction/teams, #/fixtures/cricket.
// The old one-level links (#/live, #/teams…) still work.
const LEGACY = { live: 'auction/live', teams: 'auction/teams', players: 'auction/players', rules: 'auction/rules' };
const SECTIONS = ['home', 'auction', 'sports', 'fixtures', 'results', 'points', 'admin'];
function where() {
  let h = location.hash.replace(/^#\/?/, '').split('?')[0];
  h = LEGACY[h] || h;
  const [section = 'home', sub = ''] = h.split('/');
  return SECTIONS.includes(section) ? { section, sub } : { section: 'home', sub: '' };
}
const route = () => where().section;

// The site has two areas: Auction, and Sports (fixtures, results, points).
// The top menu shows only the pages of the area you are in.
const AREA_OF = { home: 'home', auction: 'auction', sports: 'sports', fixtures: 'sports', results: 'sports', points: 'sports', admin: 'admin' };
const AREA_NAV = {
  auction: [['auction/live', '🔨 Live auction'], ['auction/teams', '🛡️ Teams'], ['auction/players', '👥 Players'], ['auction/rules', '📋 Rules']],
  sports: [['sports', '🏟️ Overview'], ['fixtures', '📅 Fixtures'], ['results', '🏆 Results'], ['points', '🏅 Points']],
};
const AREA_LABEL = { auction: '🔨 Auction', sports: '🏅 Sports' };
function renderNav(r, sub) {
  const area = AREA_OF[r] || 'home';
  const here = area === 'auction' ? `auction/${AUCTION_TABS.some(([id]) => id === sub) ? sub : 'live'}` : r;
  const links = (AREA_NAV[area] || []).map(([href, label]) =>
    `<a href="#/${href}" class="${href === here ? 'active' : ''}"${href === here ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  document.getElementById('nav').innerHTML = `
    ${area === 'home' ? '' : '<a href="#/" class="nav-home" title="Back to the home screen">🏠<span> Home</span></a>'}
    ${links}
    <a href="#/admin" class="nav-admin ${area === 'admin' ? 'active' : ''}" data-area="${area}">Admin</a>`;
  const tag = document.getElementById('area');
  tag.hidden = !AREA_LABEL[area];
  tag.textContent = AREA_LABEL[area] || '';
  tag.href = area === 'sports' ? '#/sports' : '#/auction/live';
  document.body.dataset.area = area;
  const on = document.querySelector('#nav a.active'); // on phones the menu scrolls: keep this page's link in view
  if (on) on.parentElement.scrollLeft = on.offsetLeft - 60;
  document.title = `${SCREEN_NAME ? SCREEN_NAME + ' · ' : ''}${{ auction: 'Auction · ', sports: 'Sports · ', admin: 'Admin · ' }[area] || ''}Sports Day 2027 · MCA`;
}
// ?projector in the link opens a screen straight in projector layout (no full-screen prompt), for OBS or a second laptop;
// ?screen=Name puts a name in the window title so OBS can tell two screens apart.
const QS = new URLSearchParams(location.search);
const SCREEN_NAME = (QS.get('screen') || '').replace(/[^\w -]/g, '').slice(0, 30);
if (QS.has('projector')) document.body.classList.add('projector');

function subnav(base, items, active) {
  return `<nav class="subnav" aria-label="Section">${items.map(([id, label]) =>
    `<a href="#/${base}/${id}" class="${id === active ? 'active' : ''}">${label}</a>`).join('')}</nav>`;
}

function toast(msg, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  document.getElementById('toast-root').append(el);
  setTimeout(() => el.remove(), kind === 'error' ? 4200 : 2600);
}

async function run(mutator, okMsg) {
  try {
    const result = await store.update(mutator);
    if (okMsg) toast(typeof okMsg === 'function' ? okMsg(result) : okMsg);
    return result ?? true;
  } catch (e) {
    toast(e.message || String(e), 'error');
    if (route() === 'admin') sfx.play('error');
    return false;
  }
}

// ── Live auction view ───────────────────────────────
function liveView(dock = '') {
  const a = S.auction;
  const p = playerById(a.playerId);
  const stats = teamStats(S);
  const leader = a.team ? teamById(a.team) : null;
  const auctionPool = S.players.filter(inAuction);
  const sold = auctionPool.filter((x) => x.status === 'sold').length;
  const left = auctionPool.length - sold;
  let stage;

  if ((!p || a.status === 'idle') && auctionOver()) {
    stage = `
      <div class="stage card idle over">
        <div class="kicker">${esc(S.settings.eventName)} · Player Auction</div>
        <h1>Auction<br><span>complete! 🏆</span></h1>
        <div class="counts">
          <div class="count"><b>${sold}</b><span>Players sold</span></div>
          <div class="count"><b>${fmt(auctionPool.filter((x) => x.status === 'sold').reduce((t, x) => t + (x.price || 0), 0))}</b><span>Points spent</span></div>
        </div>
        ${dock ? '' : '<button class="btn ghost sm" data-act="projector">⛶ Projector mode</button>'}
      </div>`;
  } else if (!p || a.status === 'idle') {
    stage = `
      <div class="stage card idle">
        <div class="kicker">${esc(S.settings.eventName)} · Player Auction</div>
        <h1>The auction floor<br><span>opens soon</span></h1>
        ${!sold ? countdown(S.settings.auctionStart) : ''}
        <p class="muted" style="font-size:18px;margin:0">Four teams. Four games. One overall champion.</p>
        <div class="counts">
          <div class="count"><b>${auctionPool.length}</b><span>Players</span></div>
          <div class="count"><b>${sold}</b><span>Sold</span></div>
          <div class="count"><b>${left}</b><span>Remaining</span></div>
          <div class="count"><b>${fmt(S.settings.purse)}</b><span>Purse / team</span></div>
        </div>
        ${dock ? '' : '<button class="btn ghost sm" data-act="projector">⛶ Projector mode</button>'}
        ${randomButton(dock)}
      </div>`;
  } else {
    const stamp = a.status === 'sold' && leader
      ? `<div class="stamp" style="--c:${leader.color}">SOLD<span>to ${esc(leader.name)}</span></div>`
      : a.status === 'unsold' ? '<div class="stamp unsold">UNSOLD</div>' : '';
    const setTag = '';
    const label = a.status === 'live'
      ? `<span class="pulse"></span> On the block${setTag}`
      : a.status === 'sold' ? `Sold${setTag}` : 'Unsold: may return later';
    stage = `
      <div class="stage card ${a.status}${a.status === 'live' && a.call ? ` going-${a.call}` : ''}" style="--lead:${leader?.color || 'var(--gold)'}">
        ${stamp}
        ${a.status === 'live' && a.call ? `<div class="going-banner" aria-live="assertive">${a.call === 1 ? 'Going once…' : 'Going twice…'}</div>` : ''}
        <div class="kicker">${label}</div>
        <div class="player-hero">
          ${avatar(p, 'xl')}
          <div>
            <h1><button type="button" class="hero-name" data-act="player-info" data-id="${p.id}">${esc(p.name)}</button></h1>
            ${p.dept ? `<div class="meta">${esc(p.dept)}</div>` : ''}
            ${profileOf(p)?.jerseyName ? `<div class="meta">👕 ${esc(profileOf(p).jerseyName)} · #${esc(profileOf(p).jerseyNumber)}</div>` : ''}
            ${profileOf(p) ? levelChips(profileOf(p), true) : p.games?.length ? gameChips(p.games) : ''}
            ${profileOf(p)?.achievements && !/^(none|nil|na|n\/a|-)\b/i.test(profileOf(p).achievements) ? `<div class="achieve">🏆 ${esc(profileOf(p).achievements)}</div>` : ''}
            <div class="base">Base price ${fmt(p.basePrice)} pts${p.note ? ` · ${esc(p.note)}` : ''}</div>
          </div>
        </div>
        <div class="bidbox">
          <div>
            <div class="label">${a.status === 'sold' ? 'Final price' : a.status === 'live' && a.bids.length ? 'Current bid' : 'Base price'}</div>
            <div class="bid" id="bid-amount">${fmt(a.bid)}<small>pts</small></div>
          </div>
          <div class="leader">
            ${leader && a.status === 'sold' ? `${teamBadge(leader)} wins` : leader && a.status === 'live' ? `${teamBadge(leader)} leads` : `<span class="muted">${a.status === 'unsold' ? 'No bids' : 'Bidding open…'}</span>`}
          </div>
        </div>
        ${dock ? '' : '<button class="btn ghost sm" data-act="projector" style="align-self:flex-start">⛶ Projector mode</button>'}
        ${a.status === 'live' ? '' : randomButton(dock)}
      </div>`;
  }

  const purseCards = stats.map((t) => `
    <div class="purse card" style="${teamVars(t)}">
      <div class="top"><span class="name">${esc(t.name)}</span><span class="left">${fmt(t.left)} <small>pts left</small></span></div>
      <div class="sub"><b>${t.squad.length}/${squadText(S.settings)} players</b>${slotText(t)}</div>
      <div class="sub">spent ${fmt(t.spent)}</div>
      <div class="bar"><i style="width:${Math.max(0, (t.left / S.settings.purse) * 100)}%"></i></div>
      ${roster(t)}
    </div>`);

  const recent = S.log.slice(0, 12).map((l) => {
    const pl = playerById(l.playerId);
    const t = teamById(l.team);
    return l.type === 'sold'
      ? `<div class="tick" style="--c:${t?.color}" data-act="player-info" data-id="${l.playerId}"><b>${esc(pl?.name)}</b><span>${esc(t?.name)} · ${fmt(l.price)} pts</span></div>`
      : l.type === 'released'
        ? `<div class="tick" style="--c:${t?.color}" data-act="player-info" data-id="${l.playerId}"><b>${esc(pl?.name)}</b><span>Released by ${esc(t?.name)}${l.reason === 'rule' ? ' (rule not followed)' : ''} · +${fmt(l.price)} pts</span></div>`
        : `<div class="tick" data-act="player-info" data-id="${l.playerId}"><b>${esc(pl?.name)}</b><span>Unsold</span></div>`;
  }).join('');

  return `
    ${auctionOver() && a.status !== 'live' ? factsPanel() : ''}
    <div class="live-grid three">
      ${stage}
      <aside class="purses all" aria-label="Team purses">${purseCards.join('')}</aside>
    </div>
    ${dock}
    <section class="recent card">
      <h2>Latest results</h2>
      ${recent ? `<div class="ticker">${recent}</div>` : '<p class="muted" style="margin:0">Results appear here as players are sold.</p>'}
    </section>`;
}

// A team's players on the purse card, male and female apart, with what each cost.
const BY_PRICE = (x, y) => (y.price || 0) - (x.price || 0) || x.name.localeCompare(y.name);
// Places in a squad: female players needed (min–max) and what is left for male players.
function genderSlots() {
  const st = S.settings;
  const lo = st.minFemale || 0;
  const hi = Math.max(lo, st.maxFemale || lo);
  const range = (a, b) => (a === b ? `${a}` : `${a}–${b}`);
  return lo ? { f: range(lo, hi), m: range(Math.max(0, squadMin(st) - hi), Math.max(0, st.maxSquad - lo)) } : { f: '', m: '' };
}
const maleCount = (t) => t.squad.filter((p) => p.gender !== 'F').length;
const slotText = (t) => {
  const g = genderSlots();
  return g.f ? ` · Male ${maleCount(t)}/${g.m} · Female ${t.female}/${g.f}` : ` · Male ${maleCount(t)} · Female ${t.female}`;
};
function roster(t) {
  const item = (p) => `<li><button type="button" class="rp" data-act="player-info" data-id="${p.id}" title="${esc(p.name)}"><span>${esc(p.name)}</span><b>${p.price ? fmt(p.price) : esc(ROLE_LABEL[p.role] || '')}</b></button></li>`;
  const group = (label, list, max) => `<div class="rg"><h4>${label} <span>${list.length}${max ? `/${max}` : ''}</span></h4>${list.length ? `<ul>${list.sort(BY_PRICE).map(item).join('')}</ul>` : '<p>—</p>'}</div>`;
  return `<div class="roster">${group('Male', t.squad.filter((p) => p.gender !== 'F'), genderSlots().m)}${group('Female', t.squad.filter((p) => p.gender === 'F'), genderSlots().f)}</div>`;
}

// ── Player info (click any player) ─────────────────
function playerInfoModal(p) {
  if (!p) return;
  const pr = profileOf(p);
  const t = teamById(p.team);
  const where = p.status === 'sold' ? `Sold to ${teamBadge(t)} for <b>${fmt(p.price)} pts</b>`
    : p.status === 'assigned' ? `${esc(ROLE_LABEL[p.role] || 'In team')} · ${teamBadge(t)}${p.price ? ` · <b>${fmt(p.price)} pts</b>` : ''}`
      : p.role === 'mentor' ? 'Mentor · team to be announced'
        : p.status === 'unsold' ? 'Unsold: may return later' : 'Yet to be auctioned';
  const ach = pr?.achievements && !/^(none|nil|na|n\/a|-)\b/i.test(pr.achievements) ? pr.achievements : '';
  openModal(`
    <div class="pinfo">
      ${avatar(p, 'xl')}
      <div>
        <h2>${esc(p.name)}</h2>
        <div class="muted">${[GENDER_LABEL[p.gender], p.dept].filter(Boolean).map(esc).join(' · ')}</div>
        <div class="pinfo-where">${where}</div>
      </div>
    </div>
    ${pr ? levelChips(pr) : p.games?.length ? gameChips(p.games) : '<p class="muted" style="margin:0">The player form is not filled in yet.</p>'}
    ${favsOf(pr).length ? `<div><div class="muted small">Favourite sport${favsOf(pr).length > 1 ? 's' : ''}</div><b>${favText(pr)}</b></div>` : ''}
    ${ach ? `<div><div class="muted small">Previous achievements</div><div style="white-space:pre-wrap">🏆 ${esc(ach)}</div></div>` : ''}
    ${inAuction(p) ? `<div class="muted small">Base price ${fmt(p.basePrice)} pts${p.note ? ` · ${esc(p.note)}` : ''}</div>` : ''}
    <div class="foot"><button type="button" class="btn" data-close>Close</button></div>`, () => true);
}

// ── Teams view ──────────────────────────────────────
const ROLE_ORDER = (p) => ({ mentor: 0, captain: 1, retained: 2 }[p.status === 'assigned' ? p.role : ''] ?? 3);
function teamsView() {
  const cards = teamStats(S).map((t) => `
    <article class="team-card card" style="${teamVars(t)}">
      <div class="head">
        <h2>Team ${esc(t.name)}</h2>
        <p>${t.captain ? `Captain: ${esc(t.captain)}` : 'Captain to be announced'}</p>
      </div>
      <div class="nums">
        <div><b>${fmt(t.left)}</b><span>Purse left</span></div>
        <div><b>${t.squad.length}<small class="muted">/${squadText(S.settings)}</small></b><span>Players</span></div>
        <div><b>${fmt(t.spent)}</b><span>Spent</span></div>
      </div>
      ${t.squad.length ? `<ul class="squad">${[...t.squad].sort((x, y) => ROLE_ORDER(x) - ROLE_ORDER(y) || y.price - x.price).map((p) => `
        <li class="clickable" data-act="player-info" data-id="${p.id}">
          ${avatar(p)}
          <span class="grow"><b>${esc(p.name)} ${roleTag(p)}</b><span>${(p.games || []).map((g) => GAME_ICON[g]).join(' ')} ${esc(pMeta(p))}</span></span>
          <span class="price">${p.status === 'assigned' && !p.price ? '' : fmt(p.price)}</span>
        </li>`).join('')}</ul>` : '<div class="empty">No players yet</div>'}
    </article>`).join('');
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>Teams &amp; squads</h1></div>
      <div class="row"><span class="muted">Purse ${fmt(S.settings.purse)} pts per team · squad of ${squadText(S.settings)}</span>
        <button class="btn ghost sm" data-act="projector">⛶ Projector mode</button></div>
    </div>
    <div class="teams-grid">${cards}</div>`;
}

// ── Players view ────────────────────────────────────
function filteredPlayers(search, status = 'all', game = 'all', team = 'all') {
  const q = search.trim().toLowerCase();
  return S.players.filter((p) =>
    (!q || p.name.toLowerCase().includes(q) || pMeta(p).toLowerCase().includes(q))
    && (status === 'all' || (status === 'mentor' ? p.role === 'mentor' : status === 'assigned' ? p.status === 'assigned' : p.status === status && inAuction(p)))
    && (game === 'all' || (p.games || []).includes(game))
    && (team === 'all' || p.team === team));
}

const statusLabel = { available: 'Yet to auction', sold: 'Sold', unsold: 'Unsold', assigned: 'In team' };

function playersView() {
  const list = filteredPlayers(ui.search, ui.status, ui.game, ui.team);
  const card = (p) => {
    const t = teamById(p.team);
    return `
      <article class="pcard card clickable" data-act="player-info" data-id="${p.id}">
        <div class="top">
          ${avatar(p)}
          <span class="grow"><b>${esc(p.name)}</b><span>${esc(pMeta(p))}</span></span>
          <span class="status ${statusClass(p)}">${statusText(p)}</span>
        </div>
        ${profileOf(p) ? levelChips(profileOf(p)) : p.games?.length ? gameChips(p.games) : ''}
        <div class="bottom">
          <span class="muted">${inAuction(p) ? `Base ${fmt(p.basePrice)}` : p.note ? esc(p.note) : ''}</span>
          ${p.status === 'sold' || p.status === 'assigned' ? `<span>${teamBadge(t)}${p.price ? ` <b>${fmt(p.price)}</b>` : ''}</span>` : ''}
        </div>
      </article>`;
  };
  const mentors = list.filter((p) => p.role === 'mentor');
  const cards = list.filter((p) => p.role !== 'mentor').map(card).join('');
  const mentorCards = mentors.map(card).join('');
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>Player pool</h1></div>
      <span class="muted">${S.players.filter(inAuction).length} in the auction${S.players.some((p) => p.role === 'mentor') ? ` · ${S.players.filter((p) => p.role === 'mentor').length} mentors` : ''}</span>
    </div>
    <div class="filters">
      <input class="input search" id="f-search" data-keep placeholder="Search name or department…" value="${esc(ui.search)}">
      <select class="input" id="f-status">
        ${[['all', 'All statuses'], ['available', 'Yet to auction'], ['sold', 'Sold'], ['unsold', 'Unsold'], ['assigned', 'Captains & retained'], ['mentor', 'Mentors']].map(([v, l]) => `<option value="${v}" ${ui.status === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <select class="input" id="f-game">
        <option value="all">All games</option>
        ${GAMES.map((g) => `<option ${ui.game === g ? 'selected' : ''}>${g}</option>`).join('')}
      </select>
      <select class="input" id="f-team">
        <option value="all">All teams</option>
        ${S.teams.map((t) => `<option value="${t.id}" ${ui.team === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}
      </select>
    </div>
    ${cards ? `<div class="player-grid">${cards}</div>` : mentorCards ? '' : `<div class="card empty">${S.players.length ? 'No players match these filters.' : 'The player list will be published soon.'}</div>`}
    ${mentorCards ? `<h2 class="section-title">🧭 Mentors <span class="muted small">not auctioned · assigned to teams separately</span></h2><div class="player-grid">${mentorCards}</div>` : ''}`;
}

// ── Rules view ──────────────────────────────────────
function rulesView() {
  const st = S.settings;
  const facts = [
    ['Purse per team', `${fmt(st.purse)} pts`],
    ['Base price', `${fmt(st.basePrice)} pts`],
    ['Bid raise', raiseText(st)],
    ['Squad size', squadMin(st) < st.maxSquad ? `${squadMin(st)} players (${st.maxSquad} for ${st.maxBigTeams} teams)` : `${st.maxSquad} players`],
    ...(st.retainPrice ? [['Retained player', `${fmt(st.retainPrice)} pts`]] : []),
    ...(st.minFemale ? [['Female players', st.maxFemale > st.minFemale ? `${st.minFemale}–${st.maxFemale} per team` : `At least ${st.minFemale} per team`]] : []),

    ['Price cap per player', st.maxBidCap ? `${fmt(st.maxBidCap)} pts` : 'No cap'],
  ];
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(st.eventName)}</div><h1>Auction rules</h1></div>
      <span class="muted">Teams: ${S.teams.map((t) => esc(t.name)).join(' · ')}</span>
    </div>
    <div class="counts" style="margin-bottom:22px">
      ${facts.map(([l, v]) => `<div class="count card" style="box-shadow:none"><b>${v}</b><span>${l}</span></div>`).join('')}
    </div>
    <div class="rules-grid">
      <section class="panel card">
        <h2>⚖️ Bidding rules <span class="chip" title="The software enforces these automatically">Enforced by the system</span></h2>
        <ol class="rules">${systemRules(S).map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
      </section>
      <section class="panel card">
        <h2>📋 House rules</h2>
        ${S.rules?.length ? `<ol class="rules">${S.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>` : '<p class="muted">No house rules published yet.</p>'}
      </section>
    </div>
    <section class="panel card" style="margin-top:18px">
      <h2>🏟️ Teams &amp; captains</h2>
      <div class="chips">${S.teams.map((t) => `<span class="team-badge" style="${teamVars(t)}">${esc(t.name)} · ${t.captain ? esc(t.captain) : 'Captain TBA'}</span>`).join('')}</div>
      <p class="muted" style="margin:12px 0 0">Games: ${GAMES.map((g) => `${GAME_ICON[g]} ${g}`).join(' · ')}. Overall Champions points are on the <a href="#/points/system">🏅 Points</a> page.</p>
    </section>`;
}

// ── Auction section: Live · Teams · Players · Rules ──
const AUCTION_TABS = [['live', '🔨 Live auction'], ['teams', '🛡️ Teams'], ['players', '👥 Players'], ['rules', '📋 Rules']];
function auctionView(sub) {
  const tab = AUCTION_TABS.some(([id]) => id === sub) ? sub : 'live';
  return { live: () => liveView(), teams: teamsView, players: playersView, rules: rulesView }[tab]();
}

// ── Home: two doors, Auction and Sports ─────────────
function homeView() {
  const a = S.auction;
  const pool = S.players.filter(inAuction);
  const sold = pool.filter((x) => x.status === 'sold').length;
  const onBlock = a.status === 'live' || a.status === 'sold' ? playerById(a.playerId) : null;
  const ms = matchesFor(S);
  const liveMatches = ms.filter((m) => m.status === 'live');
  const played = ms.filter((m) => m.status === 'done').length;
  const st = overallStatus(S);
  const champ = st.champion && teamById(st.champion);
  const leader = !champ && st.started ? teamById(st.table[0]?.id) : null;

  const auctionStatus = a.status === 'live' && onBlock
    ? `<span class="door-live"><span class="pulse"></span> Live now: ${esc(onBlock.name)}</span>`
    : pool.length && sold === pool.length ? '✓ Every player has a team'
      : sold ? `${sold} of ${pool.length} players sold`
        : startsAt(S.settings.auctionStart) > Date.now() ? `Starts in <span data-countdown-short="${startsAt(S.settings.auctionStart)}">${shortLeft(startsAt(S.settings.auctionStart) - Date.now())}</span>`
          : `${pool.length} player${pool.length === 1 ? '' : 's'} · opens soon`;
  const sportsStatus = champ ? `🏆 Overall Champions: Team ${esc(champ.name)}`
    : liveMatches.length ? `<span class="door-live"><span class="pulse"></span> ${liveMatches.length} match${liveMatches.length === 1 ? '' : 'es'} live now</span>`
      : leader ? `Leading: Team ${esc(leader.name)} · ${fmtPts(st.table[0].total)} pts`
        : ms.length ? `${played} of ${ms.length} matches played` : 'Fixtures coming soon';

  return `
    <section class="home">
      <div class="home-hero">
        <svg class="mca-logo" viewBox="0 0 390 200" role="img" aria-label="MCA Consulting"><g fill="none" stroke="currentColor" stroke-width="7"><path d="M22 132V30l55 82 55-82v102"/><path d="M251 48A52 52 0 1 0 251 114"/><path class="apex" d="M302 74L321 30L340 74"/><path d="M297 86L278 132M345 86L364 132"/></g><text x="22" y="186" fill="currentColor" font-family="Montserrat, Urbanist, sans-serif" font-size="33" font-weight="500" textLength="342" lengthAdjust="spacing">CONSULTING</text></svg>
        <h1>${esc(S.settings.eventName || 'Sports Day 2027')}</h1>
        <p>Four teams. Four games. One overall champion. Where would you like to go?</p>
        <div class="home-teams">${S.teams.map((t) => `<span class="team-badge" style="${teamVars(t)}">${esc(t.name)}</span>`).join('')}</div>
      </div>
      <div class="doors">
        <a class="door door-auction card" href="#/auction/live">
          <span class="door-icon" aria-hidden="true">🔨</span>
          <span class="door-title">Auction</span>
          <span class="door-desc">Watch the players go under the hammer, see every team's squad and purse.</span>
          <span class="door-pages">Live auction · Teams · Players · Rules</span>
          <span class="door-status">${auctionStatus}</span>
          <span class="door-go">Enter the Auction <b aria-hidden="true">→</b></span>
        </a>
        <a class="door door-sports card" href="#/sports">
          <span class="door-icon" aria-hidden="true">🏅</span>
          <span class="door-title">Sports</span>
          <span class="door-desc">Match schedule, live scores, results and the race for Overall Champions.</span>
          <span class="door-pages">${GAMES.map((g) => `${GAME_ICON[g]} ${g}`).join(' · ')}</span>
          <span class="door-status">${sportsStatus}</span>
          <span class="door-go">Enter Sports <b aria-hidden="true">→</b></span>
        </a>
      </div>
    </section>`;
}

// ── Sports overview: what's on, each game, the points race ──
function sportsView() {
  const ms = matchesFor(S).slice().sort(byTime);
  const live = ms.filter((m) => m.status === 'live');
  const next = ms.filter((m) => m.status === 'scheduled').slice(0, 4);
  const st = overallStatus(S);
  const games = GAMES.map((g) => {
    const o = gameOutcome(S, g);
    const champ = o.gold && teamById(o.gold);
    const pct = o.total ? Math.round((o.played / o.total) * 100) : 0;
    return `
      <div class="game-card card ${champ ? 'won' : ''}" style="${champ ? teamVars(champ) : ''}">
        <div class="gc-top"><span class="gc-icon">${GAME_ICON[g]}</span><b>${g}</b></div>
        ${champ ? `<div class="gc-champ">🥇 Team ${esc(champ.name)}</div><div class="muted small">Champions</div>`
          : o.total ? `<div class="gc-progress"><i style="width:${pct}%"></i></div><div class="muted small">${o.played} of ${o.total} matches played</div>`
            : '<div class="muted small">Fixtures coming soon</div>'}
        <div class="gc-links"><a class="btn sm ghost" href="#/fixtures/${slug(g)}">📅 Fixtures</a><a class="btn sm ghost" href="#/results/${slug(g)}">🏆 Results</a></div>
      </div>`;
  }).join('');
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>Sports</h1></div>
      <span class="muted">${ms.length ? `${ms.filter((m) => m.status === 'done').length} of ${ms.length} matches played` : 'The fixtures will be published soon'}</span>
    </div>
    ${overallBanner(st)}
    ${live.length ? `<section class="live-now"><h2 class="section-title"><span class="pulse"></span> Live now</h2><div class="match-list">${live.map((m) => matchCard(m)).join('')}</div></section>` : ''}
    <div class="game-grid">${games}</div>
    <div class="sports-split">
      <section class="panel card">
        <h2>⏭️ Coming up</h2>
        ${next.length ? `<ul class="next-list">${next.map((m) => {
          const side = (s) => { const id = sideTeam(S, m, s); const t = id && teamById(id); return t ? teamBadge(t) : `<span class="muted">${esc(sourceLabel(S, m[`${s}From`]))}</span>`; };
          return `<li><span class="nx-game">${GAME_ICON[m.game]} ${esc(m.game)} <small>${esc(matchTitle(m))}</small></span>
            <span class="nx-teams">${side('a')}<span class="vs">vs</span>${side('b')}</span>
            <span class="nx-when muted small">${m.date ? esc(fmtDate(m.date)) : 'Date to be announced'}${m.time ? ` · ${fmtTime(m.time)}` : ''}${m.venue ? ` · 📍 ${esc(m.venue)}` : ''}</span></li>`;
        }).join('')}</ul>
          <p class="small" style="margin-bottom:0"><a class="btn sm teal" href="#/fixtures">All fixtures →</a></p>`
          : `<p class="muted" style="margin:0">${ms.length ? 'No more matches to play.' : 'The match schedule will appear here.'}</p>`}
      </section>
      <section class="panel card">
        <h2>🏅 Overall Champions race</h2>
        <ol class="race">${st.table.map((r) => {
          const t = teamById(r.id);
          return `<li style="${teamVars(t)}"><span class="race-rank">${st.champion === r.id ? '🏆' : st.started ? r.rank : '–'}</span><span class="swatch"></span><b>${esc(t.name)}</b><span class="race-pts">${fmtPts(r.total)} pts</span></li>`;
        }).join('')}</ol>
        <p class="small" style="margin-bottom:0"><a class="btn sm teal" href="#/points">Full points table →</a></p>
      </section>
    </div>`;
}

// ── Fixtures & results: shared pieces ───────────────
const fmtDate = (d) => (d
  ? new Date(`${d}T00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  : 'Date to be announced');
const fmtTime = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
const GAME_TABS = (first) => [first, ...GAMES.map((g) => [slug(g), `${GAME_ICON[g]} ${g}`])];
const matchTitle = (m) => `${m.stage === 'league' ? 'League · ' : ''}${m.label}`;

function sideHtml(m, side) {
  const id = sideTeam(S, m, side);
  const t = id && teamById(id);
  const done = m.status === 'done';
  const won = done && m.winner === side;
  const lost = done && ['a', 'b'].includes(m.winner) && !won;
  const score = side === 'a' ? m.scoreA : m.scoreB;
  return `<div class="side ${won ? 'won' : ''} ${lost ? 'lost' : ''} ${t ? '' : 'open'}" style="${t ? teamVars(t) : ''}">
      ${t ? `<span class="swatch"></span><b>${esc(t.name)}</b>` : `<span class="tbd">${esc(sourceLabel(S, m[`${side}From`]))}</span>`}
      ${won ? '<span class="won-mark" title="Winner">🏆</span>' : ''}
      ${done && score ? `<span class="score">${esc(score)}</span>` : ''}
    </div>`;
}

function resultLine(m) {
  if (m.status !== 'done') return '';
  const w = teamById(sideTeam(S, m, m.winner));
  const head = m.winner === 'draw' ? 'Match drawn / tied' : `${esc(w?.name)} won`;
  return `<div class="mresult">${head}${m.note ? ` · <span>${esc(m.note)}</span>` : ''}</div>`;
}

function matchCard(m, admin = false) {
  const status = m.status === 'live' ? '<span class="mstatus live"><span class="pulse"></span> Live</span>'
    : m.status === 'done' ? '<span class="mstatus done">✓ Result</span>'
      : '<span class="mstatus">Upcoming</span>';
  return `
    <article class="match card ${m.status} ${m.stage}">
      <div class="mmeta">
        <span class="mgame">${GAME_ICON[m.game]} ${esc(m.game)}</span>
        <span class="mlabel">${esc(matchTitle(m))}</span>
        <span>${m.date ? esc(fmtDate(m.date)) : ''}${m.time ? ` · ${fmtTime(m.time)}` : ''}</span>
        ${m.venue ? `<span>📍 ${esc(m.venue)}</span>` : ''}
      </div>
      <div class="mteams">${sideHtml(m, 'a')}<span class="vs">vs</span>${sideHtml(m, 'b')}</div>
      ${status}
      ${resultLine(m)}
      ${admin ? adminMatchButtons(m) : ''}
    </article>`;
}

function groupByDate(list) {
  const groups = new Map();
  list.forEach((m) => { const k = m.date || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); });
  return [...groups.entries()].map(([d, ms]) => `<h3 class="day-head">${esc(fmtDate(d))}</h3><div class="match-list">${ms.map((m) => matchCard(m)).join('')}</div>`).join('');
}

function standingsTable(game, compact = false) {
  const rows = standings(S, game);
  if (!rows.length) return '';
  const hasFinal = matchesFor(S, game).some((m) => m.stage === 'final' && (m.aFrom || '').startsWith('R:'));
  const done = leagueComplete(S, game);
  const pts = S.leaguePoints || { win: 2, draw: 1 };
  return `
    <div class="table-wrap"><table class="tbl standings">
      <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>Pts</th></tr></thead>
      <tbody>${rows.map((r, i) => {
        const t = teamById(r.id);
        return `<tr class="${hasFinal && i < 2 ? 'qualify' : ''}">
          <td>${i + 1}</td><td>${teamBadge(t)}${r.tied && done ? ' <span class="muted" title="Level on points and wins">=</span>' : ''}</td>
          <td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td><b>${r.pts}</b></td></tr>`;
      }).join('')}</tbody>
    </table></div>
    ${compact ? '' : `<p class="muted small">Win ${pts.win} pts · Draw/tie ${pts.draw} · Loss 0. Teams level on points are split by wins, then by their head-to-head result.${hasFinal ? ' The top two (highlighted) play the Final.' : ''}</p>`}
    ${done && rows.some((r) => r.tied) && !compact ? `<p class="notice small"><b>=</b> These teams finished level. ${hasFinal ? 'The Sports Committee decides who goes through; the admin can set the Final teams by editing the Final.' : 'If the top two are level, a play-off decides the champion: the admin adds it as a Final.'}</p>` : ''}`;
}

function podium(o) {
  const step = (id, medal, label) => {
    const t = id && teamById(id);
    return `<div class="medal ${t ? '' : 'open'}" style="${t ? teamVars(t) : ''}"><span class="m">${medal}</span><b>${t ? esc(t.name) : 'To be decided'}</b><span>${label}</span></div>`;
  };
  return `<div class="podium">${step(o.silver, '🥈', 'Runners-up')}${step(o.gold, '🥇', 'Champions')}${step(o.bronze, '🥉', 'Third place')}</div>`;
}

// ── Fixtures page ───────────────────────────────────
function fixturesView(sub) {
  const game = gameFromSlug(sub);
  const list = matchesFor(S, game).slice().sort(byTime);
  const live = list.filter((m) => m.status === 'live');
  const upcoming = list.filter((m) => m.status === 'scheduled');
  const played = list.filter((m) => m.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  return `
    ${subnav('fixtures', GAME_TABS(['all', 'All games']), game ? slug(game) : 'all')}
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>${game ? `${GAME_ICON[game]} ${game} fixtures` : 'Fixtures'}</h1></div>
      <div class="row"><span class="muted">${list.length} match${list.length === 1 ? '' : 'es'} · ${played.length} played</span>
        <button class="btn ghost sm" data-act="projector">⛶ Projector mode</button></div>
    </div>
    ${list.length ? '' : `<div class="card empty">${game ? `The ${game} fixtures` : 'Fixtures'} will be published soon.</div>`}
    ${live.length ? `<section class="live-now"><h2 class="section-title"><span class="pulse"></span> Live now</h2><div class="match-list">${live.map((m) => matchCard(m)).join('')}</div></section>` : ''}
    ${upcoming.length ? `<section><h2 class="section-title">Upcoming</h2>${groupByDate(upcoming)}</section>` : ''}
    ${played.length ? `<section><h2 class="section-title">Played <a class="btn sm ghost" href="#/results/${game ? slug(game) : 'overview'}">Results &amp; tables →</a></h2><div class="match-list">${played.map((m) => matchCard(m)).join('')}</div></section>` : ''}`;
}

// ── Results page ────────────────────────────────────
function resultsView(sub) {
  const game = gameFromSlug(sub);
  const nav = subnav('results', GAME_TABS(['overview', '🏆 Overview']), game ? slug(game) : 'overview');
  return nav + (game ? gameResults(game) : resultsOverview());
}

function resultsOverview() {
  const medals = medalTable(S);
  const anyMedal = medals.some((r) => r.gold + r.silver + r.bronze);
  const cards = GAMES.map((g) => {
    const o = gameOutcome(S, g);
    const champ = o.gold && teamById(o.gold);
    const pct = o.total ? Math.round((o.played / o.total) * 100) : 0;
    return `
      <a class="game-card card ${champ ? 'won' : ''}" href="#/results/${slug(g)}" style="${champ ? teamVars(champ) : ''}">
        <div class="gc-top"><span class="gc-icon">${GAME_ICON[g]}</span><b>${g}</b></div>
        ${champ ? `<div class="gc-champ">🥇 Team ${esc(champ.name)}</div><div class="muted small">Champions</div>`
          : o.total ? `<div class="gc-progress"><i style="width:${pct}%"></i></div><div class="muted small">${o.played} of ${o.total} matches played</div>`
            : '<div class="muted small">Fixtures coming soon</div>'}
      </a>`;
  }).join('');
  const recent = matchesFor(S).filter((m) => m.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 6);
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>Results</h1></div>
      <button class="btn ghost sm" data-act="projector">⛶ Projector mode</button>
    </div>
    <div class="game-grid">${cards}</div>
    <section class="panel card" style="margin-top:18px">
      <h2>🏅 Medal table</h2>
      ${anyMedal ? `<div class="table-wrap"><table class="tbl standings">
        <thead><tr><th>Team</th><th>🥇</th><th>🥈</th><th>🥉</th><th>Titles</th></tr></thead>
        <tbody>${medals.map((r) => `<tr><td>${teamBadge(teamById(r.id))}</td><td><b>${r.gold}</b></td><td>${r.silver}</td><td>${r.bronze}</td>
          <td class="muted">${r.titles.map((g) => `${GAME_ICON[g]} ${g}`).join(' · ') || '—'}</td></tr>`).join('')}</tbody>
      </table></div>` : '<p class="muted" style="margin:0">Medals appear here as each game finishes.</p>'}
      <p class="small" style="margin-bottom:0"><a class="btn sm teal" href="#/points">🏅 Overall Champions points table →</a></p>
    </section>
    <section style="margin-top:18px">
      <h2 class="section-title">Latest results</h2>
      ${recent.length ? `<div class="match-list">${recent.map((m) => matchCard(m)).join('')}</div>` : '<div class="card empty">No results yet.</div>'}
    </section>`;
}

function gameResults(game) {
  const ms = matchesFor(S, game);
  const o = gameOutcome(S, game);
  const knockouts = ms.filter((m) => m.stage !== 'league').sort((a, b) => ['semi', 'third', 'final'].indexOf(a.stage) - ['semi', 'third', 'final'].indexOf(b.stage) || a.no - b.no);
  const leagueDone = leagueMatches(S, game).filter((m) => m.status === 'done').sort((a, b) => a.no - b.no);
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)} · ${FORMATS[S.formats?.[game]]?.label || 'Results'}</div><h1>${GAME_ICON[game]} ${game} results</h1></div>
      <div class="row"><span class="muted">${o.played} of ${o.total} played</span><button class="btn ghost sm" data-act="projector">⛶ Projector mode</button></div>
    </div>
    ${ms.length ? '' : `<div class="card empty">The ${game} fixtures will be published soon.</div>`}
    ${ms.length ? podium(o) : ''}
    ${leagueMatches(S, game).length ? `<section class="panel card" style="margin-top:18px"><h2>League table</h2>${standingsTable(game)}</section>` : ''}
    ${knockouts.length ? `<section style="margin-top:18px"><h2 class="section-title">${leagueMatches(S, game).length ? 'Final' : 'Knockout'}</h2><div class="match-list">${knockouts.map((m) => matchCard(m)).join('')}</div></section>` : ''}
    ${leagueDone.length ? `<section style="margin-top:18px"><h2 class="section-title">League results</h2><div class="match-list">${leagueDone.map((m) => matchCard(m)).join('')}</div></section>` : ''}`;
}

// ── Points section: Overall Champions ──────────────
const POINTS_TABS = [['table', '🏅 Points table'], ['system', '📋 How points work']];
const fmtPts = (n) => (Number.isInteger(n) ? fmt(n) : String(n));
const medalText = (m) => [['🥇', m[0]], ['🥈', m[1]], ['🥉', m[2]]].filter(([, n]) => n).map(([e, n]) => `${e}×${n}`).join(' ');

function pointsView(sub) {
  const tab = sub === 'system' ? 'system' : 'table';
  return subnav('points', POINTS_TABS, tab) + (tab === 'system' ? pointsSystemView() : pointsTableView());
}

function overallBanner(st) {
  const champ = st.champion && teamById(st.champion);
  if (champ) {
    const r = st.table[0];
    return `
      <section class="overall-banner" style="${teamVars(champ)}">
        <div class="ob-trophy" aria-hidden="true">🏆</div>
        <div class="ob-text">
          <div class="ob-kicker">${esc(S.settings.eventName)} · Overall Champions</div>
          <h2>Team ${esc(champ.name)}</h2>
          <p>${fmtPts(r.total)} points${medalText(r.medals) ? ` · ${medalText(r.medals)}` : ''}</p>
        </div>
      </section>`;
  }
  if (st.level) {
    const top = st.table.filter((r) => r.rank === 1).map((r) => `Team ${esc(teamById(r.id)?.name)}`).join(' and ');
    return `<div class="notice"><b>Level at the top.</b> ${top} finished level on points and medals. The Sports Committee decides the Overall Champions.</div>`;
  }
  return '';
}

function pointsTableHtml(st, compact = false) {
  const ps = pointsSystem(S);
  const showMatch = ps.win > 0 || ps.draw > 0;
  const showAdj = (S.adjustments || []).length > 0;
  const max = Math.max(1, ...st.table.map((r) => r.total));
  return `
    <div class="table-wrap"><table class="tbl points-table ${compact ? 'compact' : ''}">
      <thead><tr><th>#</th><th>Team</th>${GAMES.map((g) => `<th title="${g}">${GAME_ICON[g]} ${compact ? '' : g}</th>`).join('')}
        ${showMatch ? '<th title="Points for matches won or drawn">Matches</th>' : ''}${showAdj ? '<th>Bonus / penalty</th>' : ''}<th>Total</th></tr></thead>
      <tbody>${st.table.map((r) => {
        const t = teamById(r.id);
        const champ = st.champion === r.id;
        return `<tr class="${champ ? 'champ' : ''}" style="${teamVars(t)}">
          <td class="pt-rank">${champ ? '🏆' : r.rank}</td>
          <td class="pt-team"><span class="pt-name"><span class="swatch"></span><b>${esc(t.name)}</b>${r.tied && st.complete ? ' <span class="muted" title="Level on points and medals">=</span>' : ''}</span>
            ${compact ? '' : `<span class="pt-bar"><i style="width:${Math.max(0, (r.total / max) * 100)}%"></i></span>`}</td>
          ${GAMES.map((g) => {
            const x = r.games[g];
            return `<td class="pt-cell">${x ? `<span class="pt-place">${PLACE_MEDAL[x.place]}</span> ${fmtPts(x.pts)}` : '<span class="muted">—</span>'}</td>`;
          }).join('')}
          ${showMatch ? `<td class="pt-cell" title="${r.wins} won · ${r.draws} drawn">${fmtPts(r.matchPts)}</td>` : ''}
          ${showAdj ? `<td class="pt-cell ${r.adj < 0 ? 'neg' : ''}">${r.adj > 0 ? '+' : ''}${fmtPts(r.adj)}</td>` : ''}
          <td class="pt-total">${fmtPts(r.total)}</td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`;
}

function pointsTableView() {
  const st = overallStatus(S);
  const waiting = GAMES.filter((g) => !st.decided.includes(g));
  const adj = (S.adjustments || []).slice().sort((a, b) => b.t - a.t);
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>Overall Champions</h1></div>
      <div class="row">
        <span class="status-chip ${st.complete ? 'final' : ''}">${st.complete ? '✓ Final standings' : `Provisional · ${st.decided.length} of ${GAMES.length} games decided`}</span>
        <button class="btn ghost sm" data-act="projector">⛶ Projector mode</button>
      </div>
    </div>
    ${overallBanner(st)}
    <section class="card points-card">${pointsTableHtml(st)}</section>
    <p class="muted small">${waiting.length ? `Still to be decided: ${waiting.map((g) => `${GAME_ICON[g]} ${g}`).join(' · ')}. ` : ''}Points for a game are added when that game's final standings are known. <a href="#/points/system">How points work →</a></p>
    ${adj.length ? `
      <section class="panel card" style="margin-top:18px">
        <h2>Bonus &amp; penalty points</h2>
        <ul class="adj-list">${adj.map((a) => `<li>${teamBadge(teamById(a.team))}<span class="grow">${esc(a.reason)}</span><b class="${a.points < 0 ? 'neg' : 'pos'}">${a.points > 0 ? '+' : ''}${fmtPts(a.points)}</b></li>`).join('')}</ul>
      </section>` : ''}`;
}

function pointsSystemView() {
  const ps = pointsSystem(S);
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>How points work</h1></div>
    </div>
    <div class="rules-grid">
      <section class="panel card">
        <h2>🏅 Points for finishing position</h2>
        <div class="table-wrap"><table class="tbl standings">
          <thead><tr><th>Game</th>${PLACES.map((p, i) => `<th>${i < 3 ? PLACE_MEDAL[i] : ''} ${p}</th>`).join('')}</tr></thead>
          <tbody>${GAMES.map((g) => `<tr><td><b>${GAME_ICON[g]} ${g}</b></td>${ps.places[g].map((n) => `<td>${fmtPts(n)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>
        ${ps.win || ps.draw ? `<p style="margin-bottom:0">Plus <b>${fmtPts(ps.win)}</b> for every match won and <b>${fmtPts(ps.draw)}</b> for every match drawn or tied, in any game.</p>` : ''}
      </section>
      <section class="panel card">
        <h2>📋 Rules</h2>
        <ol class="rules">
          <li>Each game's 1st to 4th places come from its Final, 3rd-place match or league table (see Results).</li>
          <li>A game's points are added once that game's final standings are known.</li>
          <li>The Sports Committee may award bonus points (e.g. March Past, Spirit of the Game) or penalty points. Every one is listed with its reason on the Points table.</li>
          <li>The team with the most points after all ${GAMES.length} games are the <b>Overall Champions</b>.</li>
          <li>Teams level on points are separated by more 🥇 golds, then 🥈 silvers, then 🥉 bronzes.</li>
          <li>If teams are still level, the Sports Committee's decision is final.</li>
        </ol>
      </section>
    </div>`;
}

// ── Admin: login ───────────────────────────────────
function loginView() {
  if (store.needsSetup()) {
    return `
      <form class="login card" data-form="setup">
        <div class="kicker">First-time setup</div>
        <h1>Create the admin password</h1>
        <p class="muted" style="margin:0">Only the admin can run the auction and enter results. Everyone else can watch the Auction, Fixtures and Results pages.</p>
        <label class="field">New password<input class="input" type="password" name="pw" minlength="6" required autocomplete="new-password"></label>
        <label class="field">Confirm password<input class="input" type="password" name="pw2" minlength="6" required autocomplete="new-password"></label>
        <button class="btn gold lg">Create &amp; continue</button>
      </form>`;
  }
  const live = store.mode === 'live';
  return `
    <form class="login card" data-form="login">
      <div class="kicker">Admin only</div>
      <h1>Admin sign in</h1>
      ${live ? '<label class="field">E-mail<input class="input" type="email" name="email" required autocomplete="username"></label>' : ''}
      <label class="field">Password<input class="input" type="password" name="pw" required autocomplete="current-password"></label>
      <button class="btn gold lg">Sign in</button>
      <a href="#/" class="muted" style="text-align:center">← Back to the site</a>
    </form>`;
}

// ── Admin: console ─────────────────────────────────
function adminView() {
  if (!store.isAdmin()) return loginView();
  const sections = [['auction', '🔨 Auction'], ['fixtures', '📅 Fixtures & results'], ['points', '🏅 Points'], ['data', '💾 Data & sound']];
  let body;
  if (ui.adminSection === 'fixtures') body = adminFixtures();
  else if (ui.adminSection === 'points') body = adminPoints();
  else if (ui.adminSection === 'data') body = adminData();
  else {
    const tabs = [['auction', '🎙️ Auctioneer'], ['players', '👥 Players'], ['forms', '📨 Player forms'], ['teams', '⚖️ Teams & rules']];
    body = `<div class="tabs sub" role="tablist">${tabs.map(([id, l]) => `<button role="tab" data-ui="adminTab:${id}" class="${ui.adminTab === id ? 'active' : ''}">${l}</button>`).join('')}</div>
      ${{ auction: adminAuction, players: adminPlayers, forms: adminForms, teams: adminTeams }[ui.adminTab]()}`;
  }
  const screen = { auction: '#/auction/live', fixtures: `#/fixtures/${slug(ui.fxGame)}`, points: '#/points', data: '#/results' }[ui.adminSection];
  return `
    <div class="page-head">
      <div><div class="kicker">Admin console</div><h1>${esc(S.settings.eventName)}</h1></div>
      <div class="row"><a class="btn sm" href="${screen}" target="_blank" title="Audience-only screen, for a second display">Audience screen ↗</a><button class="btn sm ghost" data-act="logout">Sign out</button></div>
    </div>
    ${store.fallbackReason ? `<div class="notice"><b>Warning:</b> ${esc(store.fallbackReason)}</div>` : ''}
    <div class="tabs main" role="tablist">${sections.map(([id, l]) => `<button role="tab" data-ui="adminSection:${id}" class="${ui.adminSection === id ? 'active' : ''}">${l}</button>`).join('')}</div>
    ${body}`;
}

// ── Admin: fixtures & results ──────────────────────
// ── Admin: points system, bonus & penalty points ───
function adminPoints() {
  const ps = pointsSystem(S);
  const st = overallStatus(S);
  const adj = (S.adjustments || []).slice().sort((a, b) => b.t - a.t);
  const num = (name, v) => `<input class="input pts-in" type="number" min="0" max="1000" step="0.5" name="${name}" value="${v}" required>`;
  return `
    <section class="panel card">
      <div class="row" style="justify-content:space-between;margin-bottom:12px">
        <h2 style="margin:0">Live points table <span class="muted small">${st.complete ? 'final' : `provisional · ${st.decided.length} of ${GAMES.length} games decided`}</span></h2>
        <a class="btn sm" href="#/points" target="_blank">Open on the projector ↗</a>
      </div>
      ${overallBanner(st)}
      ${pointsTableHtml(st, true)}
    </section>

    <form class="panel card" data-form="pts-system">
      <h2>Points system</h2>
      <p class="muted small" style="margin-top:0">Points each team gets for where it finishes in each game. Use the same numbers for every game, or give a game more weight.</p>
      <div class="table-wrap"><table class="tbl standings pts-grid">
        <thead><tr><th>Game</th>${PLACES.map((p, i) => `<th>${i < 3 ? PLACE_MEDAL[i] : ''} ${p}</th>`).join('')}</tr></thead>
        <tbody>${GAMES.map((g) => `<tr><td><b>${GAME_ICON[g]} ${g}</b></td>${ps.places[g].map((n, i) => `<td>${num(`${g}_${i}`, n)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      <div class="row" style="margin-top:14px">
        <label class="field">Extra for every match won<input class="input pts-in" type="number" min="0" max="1000" step="0.5" name="win" value="${ps.win}"></label>
        <label class="field">Extra for every match drawn / tied<input class="input pts-in" type="number" min="0" max="1000" step="0.5" name="draw" value="${ps.draw}"></label>
      </div>
      <p class="muted small">Leave the extras at 0 to score on finishing positions only. Half points (e.g. 2.5) are allowed.</p>
      <div class="row"><button class="btn gold">Save points system</button><button type="button" class="btn ghost" data-act="pts-reset">Reset to 10 · 7 · 5 · 3</button></div>
    </form>

    <form class="panel card" data-form="pts-adjust">
      <h2>Bonus &amp; penalty points</h2>
      <p class="muted small" style="margin-top:0">For anything outside the four games: March Past, cheering, fair play, or a penalty for misconduct. Shown publicly with the reason.</p>
      <div class="grid-adj">
        <label class="field">Team<select class="input" name="team" required><option value="">Choose…</option>${S.teams.map((t) => `<option value="${t.id}">Team ${esc(t.name)}</option>`).join('')}</select></label>
        <label class="field">Points (use − for a penalty)<input class="input" type="number" step="0.5" name="points" placeholder="e.g. 5 or -3" required></label>
        <label class="field">Reason<input class="input" name="reason" placeholder="e.g. Best March Past" required></label>
        <button class="btn gold" style="align-self:flex-end">Add</button>
      </div>
      ${adj.length ? `<ul class="adj-list" style="margin-top:14px">${adj.map((a) => `<li>${teamBadge(teamById(a.team))}<span class="grow">${esc(a.reason)}</span><b class="${a.points < 0 ? 'neg' : 'pos'}">${a.points > 0 ? '+' : ''}${fmtPts(a.points)}</b>
        <button type="button" class="btn sm danger" data-act="pts-del-adj" data-id="${a.id}">Remove</button></li>`).join('')}</ul>` : ''}
    </form>`;
}

function adminFixtures() {
  const game = ui.fxGame;
  const list = matchesFor(S, game).slice().sort(byTime);
  const tabs = GAMES.map((g) => {
    const n = matchesFor(S, g);
    const live = n.some((m) => m.status === 'live');
    return `<button role="tab" data-ui="fxGame:${g}" class="${g === game ? 'active' : ''}">${GAME_ICON[g]} ${g}${n.length ? ` <span class="n">${n.filter((m) => m.status === 'done').length}/${n.length}</span>` : ''}${live ? ' <span class="pulse"></span>' : ''}</button>`;
  }).join('');
  const pts = S.leaguePoints || { win: 2, draw: 1 };
  let body;
  if (!list.length) {
    body = `
      <form class="panel card" data-form="fx-generate">
        <h2>Create the ${GAME_ICON[game]} ${game} fixtures</h2>
        <div class="format-pick">${Object.entries(FORMATS).map(([id, f], i) => `
          <label><input type="radio" name="format" value="${id}" ${i === 0 ? 'checked' : ''}><span><b>${f.label}</b>${f.help}</span></label>`).join('')}
        </div>
        <label class="check" style="margin-top:14px"><input type="checkbox" name="shuffle" checked> 🎲 Random draw (shuffle which teams meet)</label>
        <h3 class="mini-head">Schedule (optional: you can change each match later)</h3>
        <div class="grid-4">
          <label class="field">Date<input class="input" type="date" name="date"></label>
          <label class="field">First match at<input class="input" type="time" name="time"></label>
          <label class="field">Minutes per match<input class="input" type="number" min="0" name="gap" value="${MATCH_MINUTES[game]}"></label>
          <label class="field">Venue<input class="input" name="venue" placeholder="e.g. Office terrace"></label>
        </div>
        <div class="row" style="margin-top:16px"><button class="btn gold">Create fixtures</button></div>
      </form>`;
  } else {
    const played = list.filter((m) => m.status === 'done').length;
    const started = list.some((m) => m.status !== 'scheduled');
    body = `
      <section class="panel card">
        <div class="row" style="justify-content:space-between;margin-bottom:14px">
          <h2 style="margin:0">${GAME_ICON[game]} ${game} · ${FORMATS[S.formats?.[game]]?.label || 'Custom'} <span class="muted small">${played} of ${list.length} played</span></h2>
          <div class="row">
            <button class="btn gold" data-act="fx-add">+ Add match</button>
            ${started ? '' : '<button class="btn" data-act="fx-redo" title="Delete these fixtures and create them again">↻ Redo draw</button>'}
            <button class="btn danger" data-act="fx-delete-game">Delete all</button>
          </div>
        </div>
        <p class="muted small" style="margin-top:0">▶ <b>Start</b> shows the match as <b>Live</b> on the Fixtures screen. <b>Enter result</b> records the score and winner; the next round fills in automatically.</p>
        <div class="match-list">${list.map((m) => matchCard(m, true)).join('')}</div>
      </section>
      ${leagueMatches(S, game).length ? `<section class="panel card"><h2>League table</h2>${standingsTable(game)}</section>` : ''}`;
  }
  return `
    <div class="tabs sub" role="tablist">${tabs}</div>
    ${body}
    <form class="panel card" data-form="fx-points">
      <h2>League points (all games)</h2>
      <div class="row">
        <label class="field">Win<input class="input" type="number" min="0" name="win" value="${pts.win}" style="width:110px"></label>
        <label class="field">Draw / tie<input class="input" type="number" min="0" name="draw" value="${pts.draw}" style="width:110px"></label>
        <button class="btn" style="align-self:flex-end">Save</button>
      </div>
      <p class="muted small" style="margin-bottom:0">Used only to rank teams in the league tables. The Overall Champions points system comes later.</p>
    </form>`;
}

function adminMatchButtons(m) {
  const ready = sideTeam(S, m, 'a') && sideTeam(S, m, 'b');
  const b = (act, label, cls = '', dis = false) => `<button class="btn sm ${cls}" data-act="${act}" data-id="${m.id}" ${dis ? 'disabled' : ''}>${label}</button>`;
  const btns = {
    scheduled: [b('fx-start', '▶ Start', 'teal', !ready), b('fx-result', 'Enter result', 'gold', !ready), b('fx-edit', 'Edit'), b('fx-delete', 'Delete', 'danger')],
    live: [b('fx-result', '🏁 Enter result', 'gold'), b('fx-unstart', 'Back to upcoming', 'ghost'), b('fx-edit', 'Edit')],
    done: [b('fx-result', 'Edit result'), b('fx-clear', 'Clear result', 'ghost'), b('fx-edit', 'Edit')],
  }[m.status];
  return `<div class="madmin">${!ready && m.status === 'scheduled' ? '<span class="muted small">Waiting for the teams</span>' : ''}${btns.join('')}</div>`;
}

// Keyboard keys for each team (team ids are fixed even if names change).
const TEAM_KEY = { red: 'R', blue: 'B', purple: 'P', yellow: 'Y' };
const KEY_TEAM = { r: 'red', b: 'blue', p: 'purple', y: 'yellow' };

// The auctioneer's screen: the same big stage the audience sees, with a
// control bar underneath. This is what goes on the projector.
function adminAuction() {
  return `<div class="auctioneer">${liveView(auctioneerDock())}</div>`;
}

function auctioneerDock() {
  const a = S.auction;
  const live = a.status === 'live';
  const leader = a.team ? teamById(a.team) : null;
  const pool = S.players.filter((x) => inAuction(x) && x.status === 'available');
  const unsold = S.players.filter((x) => inAuction(x) && x.status === 'unsold');
  const set1 = pool.filter((x) => x.set === 1);
  const rest = pool.filter((x) => x.set !== 1);
  const gTag = (x) => (x.gender ? ` · ${x.gender}` : '');
  const option = (x) => `<option value="${x.id}">${esc(x.name)}${gTag(x)} · base ${x.basePrice}${x.blockedTeam ? ` · not ${esc(teamById(x.blockedTeam)?.name || '')}` : ''}</option>`;
  const started = S.players.some((x) => inAuction(x) && x.status !== 'available');
  const hasSets = S.players.some((x) => x.set);
  const st0 = S.settings;
  const soldList = S.players.filter((x) => inAuction(x) && x.status === 'sold');

  const log = S.log.slice(0, 40).map((l) => {
    const pl = playerById(l.playerId);
    const t = teamById(l.team);
    if (l.type === 'released') return `<li>${teamBadge(t)}
      <span class="grow"><b>${esc(pl?.name || '?')}</b> released${l.mandatory ? ' (mandatory)' : l.reason === 'rule' ? ' (rule not followed)' : ''} · +${fmt(l.price)}</span>
      <button class="btn sm ghost" data-act="undo-release" data-id="${l.id}" title="Give the player back to the team">Undo</button></li>`;
    return `<li>${l.type === 'sold' ? teamBadge(t) : '<span class="status unsold">Unsold</span>'}
      <span class="grow"><b>${esc(pl?.name || '?')}</b>${l.type === 'sold' ? ` · ${fmt(l.price)}` : ''}</span>
      <button class="btn sm ghost" data-act="revert" data-id="${l.playerId}" title="Put back into the pool">Undo</button></li>`;
  }).join('');

  const stats = teamStats(S);
  const shown = a.playerId ? playerById(a.playerId) : null;
  return `
    <section class="dock card" aria-label="Auctioneer controls">
      <div class="dock-row">
        <span class="dock-step">1</span>
        <select class="input" id="pick" data-keep ${live ? 'disabled' : ''}>
          <option value="">${pool.length + unsold.length ? 'Choose the next player…' : 'All players are sold'}</option>
          ${pool.length ? `<optgroup label="Yet to auction (${pool.length})">${pool.slice().sort((x, y) => x.name.localeCompare(y.name)).map(option).join('')}</optgroup>` : ''}
          ${unsold.length ? `<optgroup label="Unsold, bring back (${unsold.length})">${unsold.map(option).join('')}</optgroup>` : ''}
        </select>
        <button class="btn teal" data-act="bring" ${live ? 'disabled' : ''}>Bring up</button>

        <span class="grow"></span>
        <button class="btn ghost sm" data-act="projector">⛶ Projector</button>
      </div>
      <div class="dock-bid">
        <span class="dock-step">2</span>
        <label class="pts-field">Sold for (points)
          <input id="pts" data-keep type="number" inputmode="numeric" min="0" step="1"
            placeholder="${live && shown ? shown.basePrice : '—'}" ${live ? '' : 'disabled'} autocomplete="off">
        </label>
        <div class="bid-buttons" aria-label="Sold to team: click the team">
          ${stats.map((t) => `
            <button type="button" class="team-bid" style="${teamVars(t)}" data-act="sell-team" data-team="${t.id}" ${live ? '' : 'disabled'}>
              <span class="t">${esc(t.name)} <kbd>${TEAM_KEY[t.id] || ''}</kbd></span>
              <span class="a">${fmt(t.left)} <small>left</small></span>
              <span class="r"></span>
            </button>`).join('')}
        </div>
      </div>
      <div class="dock-row">
        <span class="dock-step">3</span>
        <button class="btn danger lg" data-act="unsold" ${live ? '' : 'disabled'}>Unsold <kbd>U</kbd></button>
        <button class="btn teal" data-act="bring-back" ${a.status === 'unsold' ? '' : 'disabled'} title="Put the unsold player on the stage back on the block">↺ Bring back</button>
        <button class="btn ghost" data-act="undo-last" ${S.log.length ? '' : 'disabled'} title="Undo the latest Sold or Unsold">↶ Undo <kbd>Z</kbd></button>
        <button class="btn ghost sm" data-act="clear" ${a.status === 'idle' ? 'disabled' : ''}>Clear stage</button>
      </div>
      <div class="dock-row release-row">
        <span class="dock-step" title="Rules 12 and 13">↩</span>
        <select class="input" id="rel-pick" data-keep ${live || !soldList.length ? 'disabled' : ''}>
          <option value="">${soldList.length ? 'Release a player back to the pool…' : 'No players to release yet'}</option>
          ${S.teams.map((t) => { const l = soldList.filter((x) => x.team === t.id).sort((x, y) => y.price - x.price); return l.length ? `<optgroup label="Team ${esc(t.name)}">${l.map((x) => `<option value="${x.id}">${esc(x.name)} · ${fmt(x.price)}</option>`).join('')}</optgroup>` : ''; }).join('')}
        </select>
        <button class="btn ghost" data-act="release" data-mode="mandatory" ${live || !soldList.length ? 'disabled' : ''} title="Rule 12: the team gets the points back and cannot buy this player again">Mandatory release</button>
        <button class="btn ghost" data-act="release" data-mode="optional" ${live || !soldList.length ? 'disabled' : ''} title="Rule 13: the team gets the points back and may bid again">Optional release</button>
        <button class="btn ghost" data-act="release" data-mode="rule" ${live || !soldList.length ? 'disabled' : ''} title="The sale broke a rule: the player goes back into the pool and the team gets the points back">⚠ Rule not followed</button>
      </div>
      <div class="kbd-help">Bidding happens in the room. When it ends, type the final points, then click the team that bought the player (or press <kbd>R</kbd> Red · <kbd>B</kbd> Blue · <kbd>P</kbd> Purple · <kbd>Y</kbd> Yellow) and confirm with <kbd>Enter</kbd>. <kbd>N</kbd> picks a random player; every screen shows the draw.</div>
      <details class="dock-log">
        <summary>Results log &amp; undo (${S.log.length})</summary>
        ${log ? `<ul class="loglist">${log}</ul>` : '<p class="muted" style="margin:8px 0 0">Nothing sold yet.</p>'}
      </details>
    </section>`;
}

// Check the typed points against each team and show what SOLD will do.
function updateBidPreview() {
  const input = document.getElementById('pts');
  if (!input) return;
  const live = S.auction.status === 'live';
  const typed = parseInt(input.value, 10);
  document.querySelectorAll('.dock .team-bid').forEach((btn) => {
    const err = live && Number.isFinite(typed) ? sellCheck(S, btn.dataset.team, typed, { overMax: true }) : null; // never reveals the max bid
    btn.classList.toggle('cannot', !!err);
    btn.title = err || '';
    const t = teamStats(S).find((x) => x.id === btn.dataset.team);
    btn.querySelector('.r').textContent = err || '';
  });
  const what = document.getElementById('sell-what');
  const team = teamById(ui.sellTeam);
  if (what) what.textContent = live && team ? `to ${team.name}${Number.isFinite(typed) ? ` · ${fmt(typed)}` : ''}` : '';
}

// Clicking a team (or its key) sells the player to it for the typed points, after one confirm.
function chooseTeam(teamId) {
  if (S.auction.status !== 'live') return;
  const ptsEl = document.getElementById('pts');
  const typed = parseInt(ptsEl?.value, 10);
  if (!Number.isFinite(typed)) { toast('Type the points first', 'error'); ptsEl?.focus(); return; }
  const err = sellCheck(S, teamId, typed, { overMax: true });
  const t = teamById(teamId);
  if (err) { toast(`${t?.name}: ${err}`, 'error'); sfx.play('error'); return; }
  const p = playerById(S.auction.playerId);
  const st = teamStats(S).find((x) => x.id === teamId);
  const over = typed > st.maxBid;
  openModal(`
    <h2>🔨 Sold to Team ${esc(t?.name)}?</h2>
    <p style="margin:0;font-size:18px"><b>${esc(p?.name)}</b> for <b>${fmt(typed)} pts</b></p>
    ${over ? `<p class="notice" style="margin:12px 0 0">⚠ This is above Team ${esc(t?.name)}'s max bid: they may not have enough points left to fill the squad. If so, release a player afterwards (Mandatory release, rule 12).</p>` : ''}
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold lg" id="sold-ok">🔨 SOLD <kbd>Enter</kbd></button></div>`,
  async () => {
    const ok = await run((s) => actions.sellTo(s, teamId, typed, { overMax: true }));
    if (ok) { ui.sellTeam = ''; const el = document.getElementById('pts'); if (el) el.value = ''; }
  });
  document.getElementById('sold-ok')?.focus();
}

// Over when every team has a full squad, or nobody is left to auction.
function auctionOver() {
  const pool = S.players.filter(inAuction);
  if (!pool.some((x) => x.status === 'sold')) return false;
  const full = teamStats(S).every((t) => t.squad.length >= S.settings.maxSquad);
  return full || !pool.some((x) => ['available', 'unsold'].includes(x.status));
}

// After the auction: the headline facts.
function factsPanel() {
  const sold = S.players.filter((x) => inAuction(x) && x.status === 'sold').sort((x, y) => (y.price || 0) - (x.price || 0));
  if (!sold.length) return '';
  const top = sold[0];
  const tt = teamById(top.team);
  const stats = teamStats(S);
  const priciest = (tid) => sold.find((x) => x.team === tid);
  return `
    <section class="facts card">
      <h2>🏆 Auction facts</h2>
      <div class="facts-grid">
        <div class="fact-top" style="${tt ? teamVars(tt) : ''}">
          <div class="kicker">Highest sold player</div>
          <div class="fact-hero">${avatar(top, 'xl')}<div><b>${esc(top.name)}</b><span>${teamBadge(tt)}</span><strong>${fmt(top.price)} <small>pts</small></strong></div></div>
        </div>
        <div>
          <div class="kicker">Top 5 picks</div>
          <ol class="top5">${sold.slice(0, 5).map((x, i) => `<li style="${teamVars(teamById(x.team))}"><span class="rk">${i + 1}</span>${avatar(x)}<b>${esc(x.name)}</b>${teamBadge(teamById(x.team))}<span class="pr">${fmt(x.price)} pts</span></li>`).join('')}</ol>
        </div>
      </div>
      <div class="table-wrap"><table class="tbl standings">
        <thead><tr><th>Team</th><th>Players</th><th>Spent</th><th>Left</th><th>Biggest buy</th></tr></thead>
        <tbody>${stats.map((t) => { const b = priciest(t.id); return `<tr><td>${teamBadge(teamById(t.id))}</td><td>${t.squad.length}</td><td>${fmt(t.spent)}</td><td>${fmt(t.left)}</td><td>${b ? `${esc(b.name)} · ${fmt(b.price)}` : '—'}</td></tr>`; }).join('')}</tbody>
      </table></div>
    </section>`;
}

// ── Squad complete: 30 seconds of celebration on every screen ──
let prevSquads = null;
function squadParty() {
  const counts = Object.fromEntries(teamStats(S).map((t) => [t.id, t.squad.length]));
  const before = prevSquads;
  prevSquads = counts;
  if (!before) return;
  const max = S.settings.maxSquad;
  const done = Object.keys(counts).filter((id) => counts[id] >= max && (before[id] ?? 0) < max);
  if (done.length) setTimeout(() => celebrate(done[0]), document.querySelector('#sold-flash') ? 2800 : 400);
}
function celebrate(teamId) {
  const t = teamById(teamId);
  if (!t) return;
  document.getElementById('party')?.remove();
  const squad = teamStats(S).find((x) => x.id === teamId)?.squad || [];
  const el = document.createElement('div');
  el.id = 'party';
  el.style.setProperty('--c', t.color);
  el.style.setProperty('--on', onColor(t.color));
  el.innerHTML = `<div class="party-card">
    <div class="party-kicker">🎉 Squad complete 🎉</div>
    <h1>Team ${esc(t.name)}</h1>
    <div class="party-sub">${squad.length} players · balle balle!</div>
    <div class="party-names">${squad.map((x) => `<span>${avatar(x)}${esc(x.name)}</span>`).join('')}</div>
    <div class="party-hint">Click to close</div></div>`;
  document.body.append(el);
  const colors = [t.color, '#C29537', '#ffffff', '#E0B55A', t.color];
  const end = Date.now() + 30000;
  const burst = () => { if (!el.isConnected || Date.now() > end) return; confetti(colors); setTimeout(burst, 1600); };
  burst();
  sfx.play('party', 30);
  sfx.say(`Balle balle! Team ${t.name} have completed their squad! What a team!`, { delay: 1500, interrupt: true });
  const close = () => el.remove();
  el.addEventListener('click', close);
  setTimeout(close, 30000);
}

// The signed-in admin's own audience/projector screen gets the random-pick button too.
function randomButton(dock) {
  if (true || dock || !store?.isAdmin?.()) return ''; // chits are picked by hand in the room
  const left = S.players.some((x) => inAuction(x) && ['available', 'unsold'].includes(x.status));
  return left ? '<button class="btn gold lg random-stage" data-act="random">🎲 Pick a random player</button>' : '';
}

// ── Random draw, shown on every screen ──
let reelFor = null;
function showReel(a) {
  if (!a.random || !a.drawFrom?.length || reelFor === a.drawnAt || Date.now() - (a.drawnAt || 0) > 20000) return;
  reelFor = a.drawnAt;
  const names = a.drawFrom.map((id) => playerById(id)?.name).filter(Boolean);
  const chosen = playerById(a.playerId);
  if (!chosen || !names.length) return;
  document.getElementById('reel')?.remove();
  const el = document.createElement('div');
  el.id = 'reel';
  const set = chosen.set ? ` · Set ${chosen.set}` : '';
  el.innerHTML = `<div class="reel-card"><div class="reel-kicker">🎲 Random draw${set} · ${names.length} player${names.length === 1 ? '' : 's'} in the draw</div>
    <div class="reel-name"></div><div class="reel-hint">Picked by the computer at random</div></div>`;
  document.body.append(el);
  el.addEventListener('click', () => el.remove());
  const box = el.querySelector('.reel-name');
  const order = names.slice().sort(() => Math.random() - 0.5);
  let i = 0, delay = 60;
  const spin = () => {
    if (!el.isConnected) return;
    if (delay > 420) {
      box.innerHTML = `${avatar(chosen, 'xl')}<b>${esc(chosen.name)}</b>`;
      el.classList.add('landed');
      sfx.play('spotlight');
      setTimeout(() => el.remove(), 2200);
      return;
    }
    box.innerHTML = `<b>${esc(order[i++ % order.length])}</b>`;
    delay *= 1.12;
    setTimeout(spin, delay);
  };
  spin();
}

// ↑ / ▲: raise the bid to the next step; ↓ / ▼: take the last raise back.
async function stepBid(up) {
  if (S.auction.status !== 'live') return;
  const team = ui.sellTeam || null;
  const ok = await run((s) => (up ? actions.raise(s, team) : actions.undoBid(s)));
  const el = document.getElementById('pts');
  if (ok && el) { el.value = S.auction.bids.length ? S.auction.bid : ''; updateBidPreview(); }
}

async function sellNow() {
  if (S.auction.status !== 'live') return toast('No player is on the block', 'error');
  const ptsEl = document.getElementById('pts');
  if (ptsEl && !ptsEl.value && S.auction.bids.length) ptsEl.value = S.auction.bid; // sell at the price on the screen
  if (!ui.sellTeam && S.auction.team) ui.sellTeam = S.auction.team; // the leading team
  const typed = parseInt(document.getElementById('pts')?.value, 10);
  if (!Number.isFinite(typed)) { toast('Type the points first', 'error'); document.getElementById('pts')?.focus(); return; }
  if (!ui.sellTeam) return toast('Choose the team', 'error');
  const ok = await run((s) => actions.sellTo(s, ui.sellTeam, typed));
  if (ok) {
    ui.sellTeam = '';
    const el = document.getElementById('pts');
    if (el) el.value = '';
  }
}

// ── Player forms: one private link per player, sent by Outlook ──
let formsData = null; // { links, emails, profiles } from the server (admin only)
let formsBusy = false;
const formUrl = (token) => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}form.html#${token}`;
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'there';
const MAIL_SUBJECT = 'Sports Day 2027: please fill in your player form';
const mailBody = (p, token) => `Hi ${firstName(p.name)},\n\nSports Day 2027 is coming! Before the player auction, please fill in your player form. It takes about 2 minutes:\n\n${formUrl(token)}\n\nTo open it, enter your date of birth (DD-MM-YYYY) as the password. Then please add:\n- a clear photo of your face (it will be shown on the big screen)\n- your name\n- your level in Chess, Carrom, Badminton and Cricket (Beginner, Intermediate or Pro)\n- your favourite sports (one or more)\n- your previous achievements in sports (optional)\n\nEverything except achievements is required. This link is only for you, so please do not forward it.\n\nThank you,\nSports Day 2027 team`;
const commonFormUrl = () => formUrl('').slice(0, -1);
const dobText = (iso) => (iso ? iso.split('-').reverse().join('-') : ''); // 'YYYY-MM-DD' → 'DD-MM-YYYY'
const commonMessage = () => `Hi everyone,\n\nSports Day 2027 is coming! Before the player auction, please fill in your player form. It takes about 2 minutes:\n\n${commonFormUrl()}\n\nFind your name and enter your date of birth (DD-MM-YYYY) as the password, then add:\n- a clear photo of your face (it will be shown on the big screen)\n- your name\n- your level in Chess, Carrom, Badminton and Cricket (Beginner, Intermediate or Pro)\n- your favourite sports (one or more)\n- your previous achievements in sports (optional)\n\nEverything except achievements is required.\n\nThank you,\nSports Day 2027 team`;
const outlookHref = (p, token, email) => `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(MAIL_SUBJECT)}&body=${encodeURIComponent(mailBody(p, token).replace(/\n/g, '\r\n'))}`;

async function loadForms() {
  if (formsBusy || !store.forms) return;
  formsBusy = true;
  try {
    formsData = await store.forms();
    const missing = S.players.filter((p) => !formsData.links[p.id]).map((p) => p.id);
    if (missing.length) formsData = await store.forms({ ensure: missing });
  } catch (e) { toast(e.message, 'error'); formsData = formsData || { error: e.message }; }
  formsBusy = false;
  render();
}

// Player forms filter: who has / has not sent the form, optionally without mentors.
const FORM_FILTERS = [['all', 'All'], ['pending', '⏳ Not filled'], ['done', '✓ Filled'], ['nodob', '🎂 No date of birth']];
function formsMatch(p, show) {
  const sent = !!store.profiles?.[p.id];
  return show === 'pending' ? !sent : show === 'done' ? sent : show === 'nodob' ? !formsData?.dobs?.[p.id] : true;
}
const formsBase = () => S.players.filter((p) => ui.formsMentors !== 'hide' || p.role !== 'mentor');
const formsList = () => filteredPlayers(ui.adminSearch).filter((p) => (ui.formsMentors !== 'hide' || p.role !== 'mentor') && formsMatch(p, ui.formsShow));

function adminForms() {
  if (!store.forms) return '<section class="panel card"><p class="muted">Player forms need the Vercel server.</p></section>';
  if (!formsData) { loadForms(); return '<section class="panel card"><div class="loading"><span class="spinner"></span> Loading the player forms…</div></section>'; }
  if (formsData.error) return `<section class="panel card"><div class="notice">${esc(formsData.error)}</div><button class="btn" data-act="forms-reload">Try again</button></section>`;
  const profiles = store.profiles || {};
  const list = formsList();
  const base = formsBase();
  const done = S.players.filter((p) => profiles[p.id]).length;
  const filterBar = `<div class="row forms-filter" style="gap:8px;margin-bottom:12px;flex-wrap:wrap;align-items:center">
        <div class="tabs sub" role="tablist" style="margin:0">${FORM_FILTERS.map(([id, l]) => `<button role="tab" data-ui="formsShow:${id}" class="${ui.formsShow === id ? 'active' : ''}">${l} <b>${base.filter((p) => formsMatch(p, id)).length}</b></button>`).join('')}</div>
        <button class="btn sm ${ui.formsMentors === 'hide' ? 'teal' : 'ghost'}" data-ui="formsMentors:${ui.formsMentors === 'hide' ? 'show' : 'hide'}" aria-pressed="${ui.formsMentors === 'hide'}" title="Mentors do not need to fill the form">${ui.formsMentors === 'hide' ? '✓ Mentors hidden' : 'Hide mentors'}</button>
        ${list.length ? `<button class="btn sm" data-act="forms-copy-names" title="Copy these names, e.g. to send a reminder on WhatsApp">📋 Copy these ${list.length} names</button>` : ''}
      </div>`;
  const withEmail = S.players.filter((p) => formsData.emails[p.id]).length;
  const dobs = formsData.dobs || {};
  const withDob = S.players.filter((p) => dobs[p.id]).length;
  const rows = list.map((p) => {
    const token = formsData.links[p.id];
    const email = formsData.emails[p.id] || '';
    const pr = profiles[p.id];
    return `<tr>
      <td><div class="row clickable" style="gap:10px;flex-wrap:nowrap" data-act="player-info" data-id="${p.id}" title="Player info">${avatar(p, 'sm')}<div><b>${esc(p.name)}</b> ${roleTag(p)}${pr && pr.name !== p.name ? `<div class="muted small">Form says: ${esc(pr.name)}</div>` : ''}</div></div></td>
      <td><input class="input sm form-dob" type="text" inputmode="numeric" maxlength="10" id="fd-${p.id}" data-id="${p.id}" value="${esc(dobText(dobs[p.id]))}" placeholder="DD-MM-YYYY" aria-label="Date of birth for ${esc(p.name)}" style="min-width:118px"></td>
      <td><input class="input sm form-email" type="email" id="fe-${p.id}" data-id="${p.id}" value="${esc(email)}" placeholder="name@mca.co.in" aria-label="E-mail for ${esc(p.name)}"></td>
      <td>${pr ? `<span class="status sold">✓ Received</span><div class="muted small">${new Date(pr.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>` : '<span class="status available">Waiting</span>'}</td>
      <td class="actions">
        ${token ? `<a class="btn sm teal" href="${outlookHref(p, token, email)}" title="Opens a ready-to-send e-mail in Outlook">✉️ Outlook</a>
        <button class="btn sm" data-act="form-copy" data-id="${p.id}">Copy link</button>` : ''}
        ${pr ? `<button class="btn sm ghost" data-act="form-view" data-id="${p.id}">Answers</button>` : ''}
      </td></tr>`;
  }).join('');
  return `
    <section class="panel card">
      <div class="row" style="justify-content:space-between;margin-bottom:6px">
        <h2 style="margin:0">Player forms <span class="muted small">${done} of ${S.players.length} received · ${withDob} date${withDob === 1 ? '' : 's'} of birth ·${withEmail} e-mail addresses</span></h2>
        <div class="row">
          <button class="btn sm" data-act="forms-dobs">🎂 Paste DOB list</button>
          <button class="btn sm" data-act="forms-emails">📋 Paste e-mail list</button>
          <button class="btn sm" data-act="forms-csv">⬇ Mail merge file</button>
          <button class="btn sm ghost" data-act="forms-reload">↻ Refresh</button>
          ${done ? '<button class="btn sm ghost" data-act="forms-clear">🗑 Clear all answers</button>' : ''}
        </div>
      </div>
      ${withDob < S.players.length ? `<div class="notice" style="margin-bottom:12px">🔒 Each player's <b>date of birth is the password</b> for their form. ${S.players.length - withDob} player${S.players.length - withDob === 1 ? ' has' : 's have'} no date of birth yet, so they cannot open their form. Type it in the table or use <b>🎂 Paste DOB list</b>.</div>` : ''}
      <div class="common-link">
        <div><b>🔗 One link for everyone</b>
          <div class="muted small">Send this single link to all players (WhatsApp, Teams, e-mail). Each player picks their name and types their date of birth (DD-MM-YYYY) as the password.
          They can open the form again the same way to change their answers. After 5 wrong dates the form is locked for 15 minutes.</div>
          <code>${esc(commonFormUrl())}</code></div>
        <div class="row">
          <button class="btn sm gold" data-act="form-copy-common">📋 Copy link</button>
          <button class="btn sm" data-act="form-copy-message">📋 Copy message</button>
          <a class="btn sm teal" href="mailto:?subject=${encodeURIComponent(MAIL_SUBJECT)}&body=${encodeURIComponent(commonMessage().replace(/\n/g, '\r\n'))}">✉️ Outlook</a>
        </div>
      </div>
      <p class="muted" style="margin:0 0 14px">Or use private links: each player has a private link to their own form (photo, name, level in each sport, favourite sports; achievements optional).
        <b>✉️ Outlook</b> opens the e-mail ready to send. To send to everyone at once, download the <b>mail merge file</b> and use Word → Mailings (see the help in that button).
        Answers and photos appear on the auction screens as soon as they are sent.</p>
      ${filterBar}
      <input class="input" id="admin-search" placeholder="Search players…" value="${esc(ui.adminSearch)}" style="margin-bottom:12px">
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Player</th><th>Date of birth</th><th>E-mail</th><th>Form</th><th></th></tr></thead>
        <tbody>${rows || `<tr><td colspan="5" class="muted">${ui.formsShow === 'pending' ? '🎉 Everyone here has filled the form.' : 'No players.'}</td></tr>`}</tbody>
      </table></div>
    </section>`;
}

function formsCsv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Name', 'First name', 'Email', 'Form link', 'Status'].map(q).join(',')];
  S.players.forEach((p) => lines.push([p.name, firstName(p.name), formsData.emails[p.id] || '', formsData.links[p.id] ? formUrl(formsData.links[p.id]) : '', store.profiles?.[p.id] ? 'Received' : 'Waiting'].map(q).join(',')));
  return lines.join('\r\n');
}

// "Name, DD-MM-YYYY" or "Name<TAB>DD-MM-YYYY" per line (two columns pasted from Excel).
function dobsModal() {
  openModal(`
    <h2>Paste dates of birth</h2>
    <p class="muted" style="margin:0">One player per line: <b>Name, date of birth</b> (DD-MM-YYYY). You can copy two columns straight from Excel. The date of birth is the player's password for their form. Lines that do not match a player are listed afterwards.</p>
    <textarea class="input" name="list" rows="10" placeholder="Ahamed Razi, 14-03-1998&#10;Aiswarya T R, 02-11-2000"></textarea>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Save dates of birth</button></div>`,
  async (fd) => {
    const norm = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');
    const byName = new Map(S.players.map((p) => [norm(p.name), p]));
    const dobs = {};
    const unmatched = [];
    String(fd.get('list') || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const m = line.match(/^(.*?)[\t,;]+\s*(\d{1,2}[-/. ]\d{1,2}[-/. ]\d{4}|\d{4}-\d{1,2}-\d{1,2}|\d{8})\s*$/);
      const p = m && byName.get(norm(m[1]));
      if (p) dobs[p.id] = m[2]; else unmatched.push(line);
    });
    if (!Object.keys(dobs).length) { toast('No lines matched a player name and date', 'error'); return false; }
    try { formsData = { ...formsData, ...(await store.forms({ dobs })) }; } catch (e) { toast(e.message, 'error'); return false; }
    toast(`${Object.keys(dobs).length} dates of birth saved`);
    if (unmatched.length) setTimeout(() => openModal(`<h2>Not matched (${unmatched.length})</h2><p class="muted" style="margin:0">These lines did not match a player name, or the date was not DD-MM-YYYY. Add them in the table instead.</p><pre class="small" style="white-space:pre-wrap">${esc(unmatched.join('\n'))}</pre><div class="foot"><button type="button" class="btn" data-close>OK</button></div>`, () => true), 50);
    render();
    return true;
  });
}

// "Name, email" or "Name<TAB>email" per line (pasted from Excel or Outlook).
function emailsModal() {
  openModal(`
    <h2>Paste e-mail addresses</h2>
    <p class="muted" style="margin:0">One player per line: <b>Name, e-mail</b>. You can copy two columns straight from Excel. Names are matched to the players in the app; lines that do not match are listed afterwards.</p>
    <textarea class="input" name="list" rows="10" placeholder="Ahamed Razi, ahamed.r@mca.co.in&#10;Aiswarya T R, aiswarya.t@mca.co.in"></textarea>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Save e-mails</button></div>`,
  async (fd) => {
    const norm = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');
    const byName = new Map(S.players.map((p) => [norm(p.name), p]));
    const emails = {};
    const unmatched = [];
    String(fd.get('list') || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const m = line.match(/^(.*?)[\t,;]+\s*<?([^\s<>,;]+@[^\s<>,;]+)>?\s*$/) || line.match(/^(.*?)\s*<([^<>]+@[^<>]+)>\s*$/);
      const p = m && byName.get(norm(m[1]));
      if (p) emails[p.id] = m[2]; else unmatched.push(line);
    });
    if (!Object.keys(emails).length) { toast('No lines matched a player name', 'error'); return false; }
    try { formsData = { ...formsData, ...(await store.forms({ emails })) }; } catch (e) { toast(e.message, 'error'); return false; }
    toast(`${Object.keys(emails).length} e-mail addresses saved`);
    if (unmatched.length) setTimeout(() => openModal(`<h2>Not matched (${unmatched.length})</h2><p class="muted" style="margin:0">These lines did not match a player name. Add their e-mails in the table instead.</p><pre class="small" style="white-space:pre-wrap">${esc(unmatched.join('\n'))}</pre><div class="foot"><button type="button" class="btn" data-close>OK</button></div>`, () => true), 50);
    render();
    return true;
  });
}

function mergeHelpModal() {
  openModal(`
    <h2>Send to everyone with Outlook</h2>
    <ol style="margin:0;padding-left:20px;line-height:1.7">
      <li>Add everyone's e-mail first (📋 Paste e-mail list, or type them in the table).</li>
      <li>Click <b>Download</b> below and save <code>sports-day-2027-player-forms.csv</code>.</li>
      <li>In <b>Word</b>: Mailings → Start Mail Merge → <b>E-mail Messages</b>. Write the message (or paste it from the ✉️ Outlook button of any player).</li>
      <li>Mailings → Select Recipients → Use an Existing List → choose the CSV.</li>
      <li>Put <b>Insert Merge Field → First_name</b> after "Hi" and <b>Form_link</b> where the link goes.</li>
      <li>Finish &amp; Merge → Send E-mail Messages → To: <b>Email</b>, Subject: <i>${esc(MAIL_SUBJECT)}</i>. Outlook sends one personal e-mail to each player.</li>
    </ol>
    <p class="muted small">The file contains everyone's private links: keep it to yourself and delete it after sending.</p>
    <div class="foot"><button type="button" class="btn ghost" data-close>Close</button><button class="btn gold">⬇ Download</button></div>`,
  () => { download('sports-day-2027-player-forms.csv', '\ufeff' + formsCsv(), 'text/csv'); return true; });
}

function answersModal(p) {
  const pr = store.profiles?.[p.id];
  if (!pr) return;
  openModal(`
    <h2>${esc(p.name)}: form answers</h2>
    <div class="row" style="gap:16px;align-items:center">${avatar(p, 'xl')}<div><div class="muted small">Name on the form</div><b style="font-size:20px">${esc(pr.name)}</b>
      ${pr.name !== p.name ? `<div><button type="button" class="btn sm teal" data-act="form-use-name" data-id="${p.id}" style="margin-top:8px">Use this name in the app</button></div>` : ''}</div></div>
    <div><div class="muted small">Jersey</div><b>${pr.jerseyName ? `👕 ${esc(pr.jerseyName)} · #${esc(pr.jerseyNumber)}` : '<span class="muted">Not given yet</span>'}</b></div>
    ${levelChips(pr)}
    <div><div class="muted small">Favourite sport${favsOf(pr).length > 1 ? 's' : ''}</div><b>${favText(pr)}</b></div>
    <div><div class="muted small">Previous achievements</div><div style="white-space:pre-wrap">${pr.achievements ? esc(pr.achievements) : '<span class="muted">Not given</span>'}</div></div>
    <p class="muted small" style="margin:0">Sent ${new Date(pr.at).toLocaleString('en-IN')}</p>
    <div class="foot"><button type="button" class="btn" data-close>Close</button></div>`, () => true);
}

function adminPlayers() {
  const list = filteredPlayers(ui.adminSearch);
  const rows = list.map((p) => {
    const t = teamById(p.team);
    return `<tr>
      <td><div class="row" style="gap:10px;flex-wrap:nowrap">${avatar(p, 'sm')}<div><b>${esc(p.name)}</b> ${roleTag(p)}<div class="muted">${esc(pMeta(p))}${p.note ? ` · ${esc(p.note)}` : ''}</div></div></div></td>
      <td>${(p.games || []).map((g) => `${GAME_ICON[g]} ${g}`).join('<br>') || '<span class="muted">—</span>'}</td>
      <td>${fmt(p.basePrice)}</td>
      <td><span class="status ${statusClass(p)}">${statusText(p)}</span>${p.status === 'sold' || p.status === 'assigned' ? `<div style="margin-top:4px">${teamBadge(t)} ${p.price ? fmt(p.price) : ''}</div>` : ''}</td>
      <td class="actions">
        <button class="btn sm" data-act="edit-player" data-id="${p.id}">Edit</button>
        ${p.status !== 'sold' ? `<button class="btn sm teal" data-act="assign-player" data-id="${p.id}">${p.status === 'assigned' ? 'Change team' : 'Assign to team'}</button>` : ''}
        ${p.status !== 'available' ? `<button class="btn sm ghost" data-act="revert" data-id="${p.id}">${p.status === 'assigned' ? 'Remove from team' : 'Back to pool'}</button>` : ''}
        <button class="btn sm danger" data-act="delete-player" data-id="${p.id}">Delete</button>
      </td></tr>`;
  }).join('');
  return `
    <section class="panel card">
      <div class="row" style="justify-content:space-between;margin-bottom:14px">
        <h2 style="margin:0">Players (${S.players.length}) <span class="muted small">${S.players.filter(inAuction).length} in the auction · ${S.players.filter((p) => p.role === 'mentor').length} mentors · ${S.players.filter((p) => p.gender === 'F').length} female</span></h2>
        <div class="row">
          <input class="input" id="admin-search" data-keep placeholder="Search…" value="${esc(ui.adminSearch)}" style="width:200px">
          <button class="btn gold" data-act="add-player">+ Add player</button>
          <button class="btn" data-act="import">Import list</button>
        </div>
      </div>
      ${rows ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Player</th><th>Games</th><th>Base</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<div class="empty">${S.players.length ? 'No match.' : 'No players yet. Add them one by one or paste a list with <b>Import list</b>.'}</div>`}
    </section>`;
}

function adminTeams() {
  const st = S.settings;
  return `
    <form class="panel card" data-form="settings">
      <h2>Auction rules</h2>
      <div class="grid-2">
        <label class="field">Event name<input class="input" name="eventName" value="${esc(st.eventName)}" required></label>
        <label class="field">Purse per team (pts)<input class="input" type="number" min="0" name="purse" value="${st.purse}" required></label>
        <label class="field">Base price<input class="input" type="number" min="0" name="basePrice" value="${st.basePrice}" required></label>
        <label class="field">Min squad size (incl. mentors, captain, retained)<input class="input" type="number" min="1" name="minSquad" value="${st.minSquad || st.maxSquad}" required></label>
        <label class="field">Max squad size<input class="input" type="number" min="1" name="maxSquad" value="${st.maxSquad}" required></label>
        <label class="field">Teams allowed the max squad<input class="input" type="number" min="0" name="maxBigTeams" value="${st.maxBigTeams ?? 0}"></label>
        <label class="field">Raise below the switch point<input class="input" type="number" min="1" name="increment" value="${st.increment}" required></label>
        <label class="field">Switch point (pts, 0 = one raise for all)<input class="input" type="number" min="0" name="incrementFrom" value="${st.incrementFrom || 0}"></label>
        <label class="field">Raise from the switch point up<input class="input" type="number" min="1" name="increment2" value="${st.increment2 || st.increment}"></label>
        <label class="field">Retained player price<input class="input" type="number" min="0" name="retainPrice" value="${st.retainPrice || 0}"></label>
        <label class="field">Min female players per team (0 = no rule)<input class="input" type="number" min="0" name="minFemale" value="${st.minFemale || 0}"></label>
        <label class="field">Max female players per team (0 = no max)<input class="input" type="number" min="0" name="maxFemale" value="${st.maxFemale || 0}"></label>
        <label class="field">Teams allowed above the minimum<input class="input" type="number" min="1" name="maxFemaleTeams" value="${st.maxFemaleTeams || 1}"></label>
        <label class="field">Price cap per player (0 = no cap)<input class="input" type="number" min="0" name="maxBidCap" value="${st.maxBidCap || 0}"></label>
        <label class="field">Auction starts, India time (countdown; empty = none)<input class="input" type="datetime-local" name="auctionStart" value="${esc(st.auctionStart || '')}"></label>
      </div>
      <h2 style="margin-top:14px">Set 1</h2>
      <div class="grid-2">
        <label class="field">Female players in Set 1 (0 = no sets)<input class="input" type="number" min="0" name="set1Female" value="${st.set1Female || 0}"></label>
        <label class="field">Male players in Set 1<input class="input" type="number" min="0" name="set1Male" value="${st.set1Male || 0}"></label>
        <label class="field">Min female per team by the end of Set 1<input class="input" type="number" min="0" name="set1MinFemale" value="${st.set1MinFemale || 0}"></label>
        <label class="field">Max female per team in Set 1 (0 = no max)<input class="input" type="number" min="0" name="set1MaxFemale" value="${st.set1MaxFemale || 0}"></label>
        <label class="field">Teams allowed the Set 1 max<input class="input" type="number" min="1" name="set1MaxFemaleTeams" value="${st.set1MaxFemaleTeams || 1}"></label>
      </div>
      <input type="hidden" name="jumpBids" value="off">
      <label class="check" style="margin-top:10px"><input type="checkbox" name="jumpBids" ${st.jumpBids ? 'checked' : ''}> Allow jump bids (typing a higher amount than the next raise)</label>
      <p class="muted" style="font-size:14px">A team's <b>max bid</b> keeps enough purse to fill its remaining squad slots at the default base price. All of these are enforced automatically and shown on the public <a href="#/rules">Rules</a> page.</p>
      <h2 style="margin-top:10px">House rules</h2>
      <label class="field">One rule per line. These appear on the public Rules page.
        <textarea class="input" name="rules" style="min-height:220px;font-family:inherit;font-size:14px">${esc((S.rules || []).join('\n'))}</textarea>
      </label>
      <h2 style="margin-top:10px">Teams</h2>
      <div class="grid-2">
        ${S.teams.map((t) => `
          <div class="card" style="padding:14px;border-left:6px solid ${t.color};box-shadow:none">
            <label class="field">Team name<input class="input" name="name_${t.id}" value="${esc(t.name)}" required></label>
            <label class="field" style="margin-top:8px">Captain<input class="input" name="captain_${t.id}" value="${esc(t.captain)}" placeholder="Not set"></label>
          </div>`).join('')}
      </div>
      <div class="row" style="margin-top:16px"><button class="btn gold">Save changes</button></div>
    </form>`;
}

function adminData() {
  const previews = [
    ['spotlight', '🥁 Player taken up (drum roll + boom)'], ['bid', '🎵 Bid (each team its own notes)'], ['going', '🔔 Going once'], ['sold', '🔨 SOLD (gavel + air horn + crowd)'],
    ['unsold', '🎺 Unsold (sad trombone)'], ['undo', '⏪ Undo'], ['error', '⛔ Bid refused'],
    ['kickoff', '📣 Match starts (whistle)'], ['result', '🏁 Result saved'], ['champion', '🏆 Game champions (Charge!)'], ['overall', '👑 Overall Champions (fireworks)'],
  ];
  const voices = sfx.voices();
  const lines = [
    ['Here comes Leo Jose! Loves Chess, and plays it at Pro level. Base price, 20. Who is going to make the first move?', '🎙️ Player taken up'],
    ['Team Blue come straight back, 45! This is heating up!', '🎙️ A bid'],
    ['SOLD! Leo Jose goes to Team Red, for 55 points! What a signing!', '🎙️ Sold'],
    ['No takers for Leo Jose. Unsold, for now.', '🎙️ Unsold'],
  ];
  return `
    <section class="panel card">
      <h2>🔊 Sound</h2>
      <div class="row" style="margin-bottom:12px">
        <label class="check"><input type="checkbox" id="snd-on" ${sfx.on ? 'checked' : ''}> Sound effects on</label>
        <label class="field" style="flex-direction:row;align-items:center;gap:10px">Volume
          <input type="range" id="snd-vol" min="0" max="100" value="${Math.round(sfx.volume * 100)}" style="width:180px">
        </label>
      </div>
      <p class="muted" style="margin-top:0">Sound effects. Each team's bid has its own notes. Click to hear:</p>
      <div class="row">${previews.map(([n, l]) => `<button class="btn sm" data-act="preview-sound" data-sound="${n}">${l}</button>`).join('')}</div>
      <h3 class="voice-head">🎙️ Announcer voice</h3>
      ${sfx.canSpeak ? `
      <p class="muted" style="margin-top:0">The announcer calls out each player, every bid (team and points), SOLD and UNSOLD, and the match results. These settings are for <b>this screen only</b>: turn the voice on for the projector and off on the auctioneer's laptop if both are in the same room.</p>
      <div class="row" style="margin-bottom:12px">
        <label class="check"><input type="checkbox" id="voice-on" ${sfx.voice ? 'checked' : ''}> Announcer voice on</label>
        <label class="check"><input type="checkbox" id="music-on" ${sfx.music ? 'checked' : ''}> Suspense music while bidding</label>
        <label class="field" style="flex-direction:row;align-items:center;gap:10px">Voice
          <select class="input" id="voice-name" style="width:auto;min-width:220px">${voices.length
            ? voices.map((v) => `<option value="${esc(v.name)}" ${v.name === sfx.voiceName ? 'selected' : ''}>${v.indianMale ? '🇮🇳 ' : ''}${esc(v.name)} (${esc(v.lang)})</option>`).join('')
            : '<option value="">Default voice</option>'}</select>
        </label>
        <label class="field" style="flex-direction:row;align-items:center;gap:10px">Speed
          <input type="range" id="voice-rate" min="80" max="180" value="${Math.round(sfx.rate * 100)}" style="width:160px">
          <span class="muted small" id="voice-rate-val">${sfx.rate.toFixed(2)}×</span>
        </label>
      </div>
      ${sfx.indianMale ? `<p class="voice-ok">✓ Indian male voice: <b>${esc(sfx.voiceName)}</b></p>`
        : `<div class="notice"><b>No Indian male voice on this computer${voices.length ? ` (using ${esc(sfx.voiceName)})` : ''}.</b> To get one:
          <ol style="margin:6px 0 0">
            <li><b>Easiest:</b> open this site in <b>Microsoft Edge</b>. It has <b>Microsoft Prabhat (Natural), English (India)</b>, chosen automatically (needs internet).</li>
            <li>Or in Windows: <b>Settings → Time &amp; language → Speech → Add voices → English (India)</b>. This adds <b>Microsoft Ravi</b>, which works in every browser and offline. Then reload this page.</li>
          </ol></div>`}
      <div class="row">${lines.map(([t, l]) => `<button class="btn sm" data-act="preview-voice" data-text="${esc(t)}">${l}</button>`).join('')}
        <button class="btn sm" data-act="preview-voice" data-text="Going once... 45, with Team Red. Any more?">🎙️ Going once</button>
        <button class="btn sm" data-act="preview-voice" data-text="Going twice! The hammer is up... Team Red, 45.">🎙️ Going twice</button>
        <button class="btn sm" data-act="preview-music">🎻 Suspense music (8 s)</button></div>`
        : '<p class="muted">This browser has no speech voice. Use Chrome or Edge on the projector screen to hear the announcer.</p>'}
    </section>
    <section class="panel card">
      <h2>Backup</h2>
      <p class="muted">Download a backup before the auction starts and after it ends.</p>
      <div class="row">
        <button class="btn teal" data-act="export">⬇ Download backup (JSON)</button>
        <button class="btn" data-act="export-csv">⬇ Squads (CSV for Excel)</button>
        <button class="btn" data-act="export-fixtures">⬇ Fixtures &amp; results (CSV)</button>
        <button class="btn" data-act="export-points">⬇ Points table (CSV)</button>
        <label class="btn">⬆ Restore backup<input type="file" id="restore-file" accept="application/json,.json" hidden></label>
      </div>
    </section>
    <section class="panel card">
      <h2>Try it out</h2>
      <p class="muted">Adds 16 sample players so you can rehearse the auction. Delete them later with <b>Erase everything</b>.</p>
      <button class="btn" data-act="sample">Add sample players</button>
    </section>
    <section class="panel card danger-zone">
      <h2>Danger zone</h2>
      <div class="row">
        <button class="btn danger" data-act="reset-auction">Restart auction (keep players)</button>
        <button class="btn danger" data-act="clear-fixtures">Delete all fixtures &amp; results</button>
        <button class="btn danger" data-act="factory-reset">Erase everything</button>
      </div>
    </section>`;
}

// ── Modals ─────────────────────────────────────────
function openModal(html, onSubmit) {
  modalRoot.innerHTML = `<div class="modal-back"><form class="modal card">${html}</form></div>`;
  const back = modalRoot.firstElementChild;
  const form = back.querySelector('form');
  const close = () => { modalRoot.innerHTML = ''; };
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  form.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if ((await onSubmit(new FormData(form))) !== false) close();
  });
  form.querySelector('input, textarea')?.focus();
}

function playerModal(p) {
  const games = p?.games || [];
  openModal(`
    <h2>${p ? 'Edit player' : 'Add player'}</h2>
    <label class="field">Full name<input class="input" name="name" value="${esc(p?.name)}" required></label>
    <div class="grid-2">
      <label class="field">Gender<select class="input" name="gender"><option value="">—</option>${Object.entries(GENDER_LABEL).map(([v, l]) => `<option value="${v}" ${p?.gender === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field">Department / designation<input class="input" name="dept" value="${esc(p?.dept)}" placeholder="Optional"></label>
    </div>
    ${p?.status === 'assigned' ? '' : `<label class="check"><input type="checkbox" name="mentor" ${p?.role === 'mentor' ? 'checked' : ''}> Mentor (not auctioned, assigned to a team separately)</label>`}
    <div class="field">Plays<div class="checks">${GAMES.map((g) => `<label class="check"><input type="checkbox" name="games" value="${g}" ${games.includes(g) ? 'checked' : ''}> ${GAME_ICON[g]} ${g}</label>`).join('')}</div></div>
    <div class="grid-2">
      <label class="field">Base price<input class="input" type="number" min="0" name="basePrice" value="${p?.basePrice ?? S.settings.basePrice}"></label>
      <label class="field">Note (optional)<input class="input" name="note" value="${esc(p?.note)}" placeholder="e.g. Left-arm spinner"></label>
    </div>
    ${p ? `<div class="field">Photo<div class="row" style="gap:12px">${avatar(p)}<input class="input" type="file" name="photo" accept="image/*,.heic,.heif" style="flex:1">
      ${store.photos[p.id] ? '<label class="check"><input type="checkbox" name="removePhoto"> Remove photo</label>' : ''}</div></div>` : ''}
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">${p ? 'Save' : 'Add player'}</button></div>`,
  async (fd) => {
    const file = fd.get('photo');
    try {
      if (p && file && file.size) await store.savePhotos({ [p.id]: await photoData(file) });
      else if (p && fd.get('removePhoto') === 'on') await store.savePhotos({ [p.id]: null });
    } catch (e) { toast(e.message, 'error'); return false; }
    const data = { name: fd.get('name'), dept: fd.get('dept'), gender: fd.get('gender'), games: fd.getAll('games'), basePrice: fd.get('basePrice'), note: fd.get('note') };
    if (p?.status !== 'assigned') data.role = fd.get('mentor') === 'on' ? 'mentor' : '';
    return p
      ? run((s) => actions.updatePlayer(s, p.id, data), 'Player updated')
      : run((s) => actions.addPlayer(s, data), `${data.name} added`);
  });
}

// Shrink a chosen picture to a 256px square JPEG (about 20 KB), keeping the face area.
async function photoData(file) {
  const img = await readPicture(file);
  const side = Math.min(img.width, img.height);
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 3, side, side, 0, 0, 256, 256);
  return c.toDataURL('image/jpeg', 0.82);
}

function assignModal(p) {
  const st = S.settings;
  openModal(`
    <h2>Assign ${esc(p.name)} to a team</h2>
    <p class="muted" style="margin:0">Mentors, captains and retained players join their team directly, without bidding. They count towards the squad of ${squadText(st)}${st.minFemale ? ' and the female-player rule' : ''}.</p>
    <div class="grid-2">
      <label class="field">Team<select class="input" name="team" required><option value="">Choose…</option>${S.teams.map((t) => `<option value="${t.id}" ${p.team === t.id ? 'selected' : ''}>Team ${esc(t.name)}</option>`).join('')}</select></label>
      <label class="field">As<select class="input" name="role" id="assign-role">${Object.entries(ROLE_LABEL).map(([v, l]) => `<option value="${v}" ${(p.role || (p.status === 'assigned' ? '' : 'captain')) === v ? 'selected' : ''}>${l}${v === 'retained' ? ` (${fmt(st.retainPrice)} pts)` : ''}</option>`).join('')}</select></label>
    </div>
    <label class="field">Points taken from the purse (retained players only)<input class="input" type="number" min="0" name="price" value="${p.role === 'retained' && p.price ? p.price : st.retainPrice || 0}"></label>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Assign</button></div>`,
  (fd) => run((s) => actions.assignPlayer(s, p.id, Object.fromEntries(fd)), `${p.name} assigned to Team ${teamById(fd.get('team'))?.name || ''}`));
}

function importModal() {
  openModal(`
    <h2>Import players</h2>
    <p class="muted" style="margin:0">One player per line: <b>Name, M/F (or Department), Games, Base price, Mentor, Note</b>. Only the name is required. Separate games with <b>;</b>. Write <b>Mentor</b> in the 5th column to keep someone out of the auction. You can paste straight from Excel.</p>
    <textarea class="input" name="text" placeholder="Arjun Rao, M, Cricket;Badminton, 20&#10;Meera Iyer, F&#10;Ravi Kumar, M, , , Mentor" required></textarea>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Import</button></div>`,
  async (fd) => {
    const r = await run((s) => actions.importPlayers(s, fd.get('text')));
    if (!r) return false;
    toast(`${r.added.length} player(s) imported${r.skipped.length ? `, ${r.skipped.length} skipped` : ''}`);
    if (r.skipped.length) setTimeout(() => toast(`Skipped: ${r.skipped.slice(0, 3).join(' · ')}`, 'error'), 400);
    return true;
  });
}

function confirmModal(title, text, label, fn) {
  openModal(`
    <h2>${title}</h2><p class="muted" style="margin:0">${text}</p>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn danger">${label}</button></div>`, fn);
}

// Add or edit a match: teams (or where they come from), date, time, venue.
function matchModal(m, game) {
  const g = m?.game || game;
  const locked = m && m.status !== 'scheduled';
  const others = matchesFor(S, g).filter((k) => k.id !== m?.id && k.stage !== 'league');
  const hasLeague = leagueMatches(S, g).length > 0;
  const current = (side) => (!m ? '' : m[`${side}From`] ? `f:${m[`${side}From`]}` : m[side] ? `t:${m[side]}` : '');
  const options = (side) => {
    const cur = current(side);
    const o = (v, l) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
    return o('', 'To be decided')
      + `<optgroup label="Teams">${S.teams.map((t) => o(`t:${t.id}`, `Team ${t.name}`)).join('')}</optgroup>`
      + (others.length ? `<optgroup label="From another match">${others.map((k) => o(`f:W:${k.id}`, `Winner of ${k.label}`) + o(`f:L:${k.id}`, `Loser of ${k.label}`)).join('')}</optgroup>` : '')
      + (hasLeague ? `<optgroup label="From the league table">${S.teams.map((_, i) => o(`f:R:${i + 1}`, `League #${i + 1}`)).join('')}</optgroup>` : '');
  };
  const stage = m?.stage || (hasLeague || !matchesFor(S, g).length ? 'league' : 'final');
  openModal(`
    <h2>${GAME_ICON[g]} ${g}: ${m ? `edit ${esc(m.label)}` : 'add a match'}</h2>
    <div class="grid-2">
      <label class="field">Match name<input class="input" name="label" value="${esc(m?.label || '')}" placeholder="e.g. Match 7, Final"></label>
      <label class="field">Stage<select class="input" name="stage" ${locked ? 'disabled' : ''}>${Object.entries(STAGES).map(([id, l]) => `<option value="${id}" ${id === stage ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field">Side A<select class="input" name="a" ${locked ? 'disabled' : ''}>${options('a')}</select></label>
      <label class="field">Side B<select class="input" name="b" ${locked ? 'disabled' : ''}>${options('b')}</select></label>
      <label class="field">Date<input class="input" type="date" name="date" value="${esc(m?.date || '')}"></label>
      <label class="field">Time<input class="input" type="time" name="time" value="${esc(m?.time || '')}"></label>
    </div>
    <label class="field">Venue<input class="input" name="venue" value="${esc(m?.venue || '')}" placeholder="e.g. Office terrace"></label>
    ${locked ? '<p class="muted small" style="margin:0">Teams and stage are locked because this match has started or has a result.</p>' : ''}
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">${m ? 'Save' : 'Add match'}</button></div>`,
  (fd) => run((s) => fixtureActions.saveMatch(s, m?.id || null, { ...Object.fromEntries(fd), game: g }), m ? 'Match updated' : 'Match added'));
}

function resultModal(m) {
  const a = teamById(sideTeam(S, m, 'a'));
  const b = teamById(sideTeam(S, m, 'b'));
  if (!a || !b) return toast('Both teams must be known first', 'error');
  const hint = SCORE_HINT[m.game] || '';
  const pick = (v, t, label) => `<label class="check" style="${t ? teamVars(t) : ''}"><input type="radio" name="winner" value="${v}" ${m.winner === v ? 'checked' : ''} required> ${label}</label>`;
  openModal(`
    <h2>${GAME_ICON[m.game]} ${m.game} · ${esc(m.label)}: result</h2>
    <div class="grid-2">
      <label class="field">Team ${esc(a.name)} score<input class="input" name="scoreA" value="${esc(m.scoreA)}" placeholder="${esc(hint)}"></label>
      <label class="field">Team ${esc(b.name)} score<input class="input" name="scoreB" value="${esc(m.scoreB)}" placeholder="${esc(hint)}"></label>
    </div>
    <div class="field">Winner<div class="checks winner-pick">
      ${pick('a', a, `🏆 ${esc(a.name)}`)}${pick('b', b, `🏆 ${esc(b.name)}`)}${m.stage === 'league' ? pick('draw', null, '🤝 Draw / tie') : ''}
    </div></div>
    <label class="field">Note (optional)<input class="input" name="note" value="${esc(m.note)}" placeholder="e.g. Won by 12 runs · Player of the match: Arjun"></label>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Save result</button></div>`,
  (fd) => run((s) => fixtureActions.result(s, m.id, Object.fromEntries(fd)), 'Result saved'));
}

// ── Downloads ──────────────────────────────────────
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function squadsCsv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Team', 'Player', 'Jersey name', 'Jersey number', 'Gender', 'Role', 'Department', 'Games', 'Base price', 'Price', 'Status', 'Note'].map(q).join(',')];
  [...S.players].sort((a, b) => (a.team || 'zz').localeCompare(b.team || 'zz') || ROLE_ORDER(a) - ROLE_ORDER(b)).forEach((p) =>
    lines.push([teamById(p.team)?.name || '', p.name, store.profiles?.[p.id]?.jerseyName || '', store.profiles?.[p.id]?.jerseyNumber ?? '', GENDER_LABEL[p.gender] || '', ROLE_LABEL[p.role] || '', p.dept, (p.games || []).join('; '), inAuction(p) ? p.basePrice : '', p.price ?? '', statusText(p), p.note].map(q).join(',')));
  return lines.join('\r\n');
}
function pointsCsv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const st = overallStatus(S);
  const lines = [['Rank', 'Team', ...GAMES, 'Match points', 'Bonus / penalty', 'Total', 'Gold', 'Silver', 'Bronze'].map(q).join(',')];
  st.table.forEach((r) => lines.push([r.rank, teamById(r.id)?.name, ...GAMES.map((g) => r.games[g]?.pts ?? ''), r.matchPts, r.adj, r.total, ...r.medals].map(q).join(',')));
  lines.push('');
  lines.push(q(st.champion ? `Overall Champions: Team ${teamById(st.champion)?.name}` : `Provisional: ${st.decided.length} of ${GAMES.length} games decided`));
  return lines.join('\r\n');
}
function fixturesCsv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const name = (m, side) => teamById(sideTeam(S, m, side))?.name || sourceLabel(S, m[`${side}From`]);
  const lines = [['Game', 'Match', 'Stage', 'Date', 'Time', 'Venue', 'Side A', 'Side B', 'Score A', 'Score B', 'Winner', 'Status', 'Note'].map(q).join(',')];
  matchesFor(S).slice().sort(byTime).forEach((m) => lines.push([
    m.game, m.label, STAGES[m.stage], m.date, m.time, m.venue, name(m, 'a'), name(m, 'b'), m.scoreA, m.scoreB,
    m.status === 'done' ? (m.winner === 'draw' ? 'Draw' : name(m, m.winner)) : '', { scheduled: 'Upcoming', live: 'Live', done: 'Played' }[m.status], m.note,
  ].map(q).join(',')));
  return lines.join('\r\n');
}

// ── SOLD: "Going once… going twice… SOLD!" ──────────
// ── Actions (clicks) ───────────────────────────────
const handlers = {
  projector: () => {
    document.body.classList.toggle('projector');
    if (document.body.classList.contains('projector')) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen();
  },
  logout: async () => { await store.logout(); toast('Signed out'); },
  bring: () => {
    const typed = (document.getElementById('chit')?.value || '').trim().toLowerCase();
    let id = document.getElementById('pick')?.value;
    if (typed) {
      const open = S.players.filter((x) => inAuction(x) && ['available', 'unsold'].includes(x.status));
      const hits = open.filter((x) => x.name.toLowerCase() === typed);
      const near = hits.length ? hits : open.filter((x) => x.name.toLowerCase().includes(typed));
      if (near.length !== 1) return toast(near.length ? `${near.length} players match "${typed}": type more of the name` : `No player left called "${typed}"`, 'error');
      id = near[0].id;
    }
    if (!id) return toast('Type the name on the chit, or choose a player', 'error');
    ui.sellTeam = '';
    run((s) => actions.bring(s, id));
  },
  random: () => { ui.sellTeam = ''; run((s) => actions.random(s)); },
  'sell-team': (el) => chooseTeam(el.dataset.team),
  raise: () => stepBid(true),
  lower: () => stepBid(false),
  sell: () => sellNow(),
  'bring-back': () => { ui.sellTeam = ''; run((s) => actions.bringBack(s)); },
  'undo-last': () => {
    const last = S.log[0];
    if (!last) return run((s) => actions.undoLast(s));
    const p = playerById(last.playerId), t = teamById(last.team);
    const what = last.type === 'sold' ? `the sale of ${esc(p?.name)} to Team ${esc(t?.name)} for ${fmt(last.price)} pts`
      : last.type === 'released' ? `the release of ${esc(p?.name)} by Team ${esc(t?.name)}` : `${esc(p?.name)} being unsold`;
    const busy = S.auction.status === 'live' && S.auction.playerId !== last.playerId;
    return confirmModal('Undo?', `Undo ${what}?${last.type !== 'released' ? (busy ? ` ${esc(p?.name)} goes back into the pool.` : ` ${esc(p?.name)} goes back on the block.`) : ''}`, 'Undo',
      () => run((s) => actions.undoLast(s), (name) => `Undone: ${name}`));
  },
  'undo-release': (el) => run((s) => actions.undoRelease(s, el.dataset.id), (name) => `${name} is back with the team`),
  'draw-set1': () => {
    const st = S.settings;
    confirmModal('Draw Set 1?', `Chit picking: ${st.set1Female} female and ${st.set1Male} male players are picked at random for Set 1. Everyone else is in Set 2.${S.players.some((x) => x.set) ? ' This replaces the current Set 1.' : ''}`, 'Draw Set 1',
      () => run((s) => actions.drawSet1(s), (r) => `Set 1 drawn: ${r.female} female + ${r.male} male`));
  },
  release: (el) => {
    const id = document.getElementById('rel-pick')?.value;
    if (!id) return toast('Choose the player to release', 'error');
    const p = playerById(id);
    const t = teamById(p?.team);
    const mandatory = el.dataset.mode === 'mandatory';
    const rule = el.dataset.mode === 'rule';
    confirmModal(rule ? 'Release: rule not followed?' : `${mandatory ? 'Mandatory' : 'Optional'} release?`,
      `${rule ? `The sale of ${esc(p.name)} to Team ${esc(t?.name)} broke a rule. ` : ''}${esc(p.name)} goes back into the pool and ${fmt(p.price)} pts go back to Team ${esc(t?.name)}. ${mandatory ? `Team ${esc(t?.name)} cannot buy ${esc(p.name)} again.` : `${esc(p.name)} will be auctioned again${rule ? '; the rules are checked again on the next sale' : `, and Team ${esc(t?.name)} may bid again`}.`}`,
      'Release', () => run((s) => actions.release(s, id, mandatory, rule ? 'rule' : ''), (name) => `${name} released`));
  },
  'player-info': (el) => playerInfoModal(playerById(el.dataset.id)),
  unsold: () => (S.auction.status === 'live' && S.auction.bids.length
    ? confirmModal('Mark unsold?', `There ${S.auction.bids.length === 1 ? 'is a bid' : `are ${S.auction.bids.length} bids`} on ${esc(playerById(S.auction.playerId)?.name)} (${fmt(S.auction.bid)} pts). Marking unsold throws them away.`, 'Mark unsold', () => run((s) => actions.unsold(s)))
    : run((s) => actions.unsold(s))),
  clear: () => run((s) => actions.clearStage(s)),
  revert: (el) => {
    const p = playerById(el.dataset.id);
    if (p?.status === 'assigned') {
      return confirmModal('Remove from team?', `${esc(p.name)} is removed from Team ${esc(teamById(p.team)?.name)}${p.price ? ` and ${fmt(p.price)} pts go back to the team` : ''}.${p.role === 'mentor' ? ' They stay a mentor, waiting for a team.' : ' They go back into the auction pool.'}`, 'Remove',
        () => run((s) => actions.revert(s, el.dataset.id), 'Removed from team'));
    }
    confirmModal('Put back into the pool?', `${esc(p?.name)} will be marked "Yet to auction"${p?.status === 'sold' ? ` and ${fmt(p.price)} pts go back to Team ${esc(teamById(p.team)?.name)}` : ''}.`, 'Put back',
      () => run((s) => actions.revert(s, el.dataset.id), 'Moved back to the pool'));
  },
  'add-player': () => playerModal(null),
  'forms-reload': () => { formsData = null; render(); },
  'forms-emails': () => emailsModal(),
  'forms-copy-names': async () => {
    const names = formsList().map((p, i) => `${i + 1}. ${p.name}`).join('\n');
    try { await navigator.clipboard.writeText(names); toast('Names copied'); } catch { prompt('Copy these names:', names.replace(/\n/g, ', ')); }
  },
  'forms-dobs': () => dobsModal(),
  'forms-clear': () => {
    const n = Object.keys(store.profiles || {}).length;
    confirmModal('Clear all form answers?', `The ${n} form${n === 1 ? '' : 's'} sent so far are deleted: the answers, the photos sent with them and any e-mails typed on the form. Dates of birth, e-mail addresses and links stay. This cannot be undone.`, 'Clear answers', async () => {
      try {
        formsData = { ...formsData, ...(await store.forms({ clearAnswers: true })) };
        await store.loadPhotos?.(-1, true);
        toast('All form answers cleared');
      } catch (e) { toast(e.message, 'error'); }
      render();
    });
  },
  'forms-csv': () => mergeHelpModal(),
  'form-view': (el) => answersModal(playerById(el.dataset.id)),
  'form-copy-common': async () => {
    try { await navigator.clipboard.writeText(commonFormUrl()); toast('Link copied'); } catch { prompt('Copy this link:', commonFormUrl()); }
  },
  'form-copy-message': async () => {
    try { await navigator.clipboard.writeText(commonMessage()); toast('Message copied: paste it into your e-mail or WhatsApp'); } catch { prompt('Copy this message:', commonMessage()); }
  },
  'form-copy': async (el) => {
    const url = formUrl(formsData?.links?.[el.dataset.id] || '');
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { prompt('Copy this link:', url); }
  },
  'form-use-name': (el) => {
    const pr = store.profiles?.[el.dataset.id];
    if (!pr) return;
    modalRoot.innerHTML = '';
    run((s) => actions.updatePlayer(s, el.dataset.id, { name: pr.name }), `Name changed to ${pr.name}`);
  },
  'edit-player': (el) => playerModal(playerById(el.dataset.id)),
  'assign-player': (el) => assignModal(playerById(el.dataset.id)),
  'delete-player': (el) => {
    const p = playerById(el.dataset.id);
    confirmModal('Delete player?', `${esc(p?.name)} will be removed${p?.status === 'sold' ? ` and ${fmt(p.price)} pts refunded to Team ${esc(teamById(p.team)?.name)}` : ''}. This cannot be undone.`, 'Delete',
      () => run((s) => actions.deletePlayer(s, el.dataset.id), 'Player deleted'));
  },
  import: () => importModal(),
  'preview-sound': (el) => sfx.preview(el.dataset.sound, 1),
  'preview-voice': (el) => sfx.sayPreview(el.dataset.text),
  'preview-music': () => {
    if (!sfx.on || !sfx.music) return toast('Turn on sound and suspense music first', 'error');
    [[0, 1], [3000, 2], [5500, 3], [8000, 0]].forEach(([ms, lv]) => setTimeout(() => sfx.setMusicLevel(lv), ms));
  },
  sample: () => run((s) => actions.importPlayers(s, SAMPLE_PLAYERS), (r) => `${r.added.length} sample players added`),
  // The backup also carries the photos and the players' form answers, so one file brings everything back.
  export: () => download(`sports-day-2027-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`,
    JSON.stringify({ ...S, _photos: store.photos || {}, _profiles: store.profiles || {} }, null, 2), 'application/json'),
  'export-points': () => download('sports-day-2027-points-table.csv', '\ufeff' + pointsCsv(), 'text/csv'),
  'pts-reset': () => confirmModal('Reset the points system?', 'Every game goes back to 10 · 7 · 5 · 3 for 1st to 4th, with no extra match points. Bonus and penalty points are kept.', 'Reset',
    () => run((s) => pointsActions.resetSystem(s), 'Points system reset')),
  'pts-del-adj': (el) => {
    const a = (S.adjustments || []).find((x) => x.id === el.dataset.id);
    confirmModal('Remove these points?', `${a?.points > 0 ? '+' : ''}${esc(a?.points)} for Team ${esc(teamById(a?.team)?.name)} (${esc(a?.reason)}) will be removed.`, 'Remove',
      () => run((s) => pointsActions.deleteAdjustment(s, el.dataset.id), 'Removed'));
  },
  'export-csv': () => download('sports-day-2027-squads.csv', '﻿' + squadsCsv(), 'text/csv'),
  'reset-auction': () => confirmModal('Restart the auction?', 'All sales are cleared and every player goes back to the pool. Players and team settings are kept.', 'Restart auction',
    () => run((s) => actions.resetAuction(s), 'Auction restarted')),
  'factory-reset': () => confirmModal('Erase everything?', 'Deletes all players, sales, fixtures, results and settings. Download a backup first. This cannot be undone.', 'Erase everything',
    () => run((s) => actions.factoryReset(s), 'All data erased')),
  'export-fixtures': () => download('sports-day-2027-fixtures-results.csv', '﻿' + fixturesCsv(), 'text/csv'),
  'clear-fixtures': () => confirmModal('Delete all fixtures & results?', 'Every match in every game is deleted. Players and the auction are kept. This cannot be undone.', 'Delete all fixtures',
    () => run((s) => fixtureActions.clearAll(s), 'All fixtures deleted')),

  // fixtures & results
  'fx-add': () => matchModal(null, ui.fxGame),
  'fx-edit': (el) => matchModal(matchById(el.dataset.id)),
  'fx-start': (el) => run((s) => fixtureActions.start(s, el.dataset.id), 'Match is live'),
  'fx-unstart': (el) => run((s) => fixtureActions.unstart(s, el.dataset.id), 'Moved back to upcoming'),
  'fx-result': (el) => resultModal(matchById(el.dataset.id)),
  'fx-clear': (el) => {
    const m = matchById(el.dataset.id);
    confirmModal('Clear this result?', `The score and winner of ${esc(m?.label)} are removed and the match goes back to upcoming.`, 'Clear result',
      () => run((s) => fixtureActions.clearResult(s, el.dataset.id), 'Result cleared'));
  },
  'fx-delete': (el) => {
    const m = matchById(el.dataset.id);
    confirmModal('Delete this match?', `${esc(m?.game)} ${esc(m?.label)} will be removed.`, 'Delete match',
      () => run((s) => fixtureActions.deleteMatch(s, el.dataset.id), 'Match deleted'));
  },
  'fx-redo': () => confirmModal(`Redo the ${ui.fxGame} draw?`, `The current ${ui.fxGame} fixtures are deleted so you can create them again.`, 'Delete & redo',
    () => run((s) => fixtureActions.clearGame(s, ui.fxGame))),
  'fx-delete-game': () => confirmModal(`Delete all ${ui.fxGame} fixtures?`, `Every ${ui.fxGame} match and result is deleted. This cannot be undone.`, 'Delete all',
    () => run((s) => fixtureActions.clearGame(s, ui.fxGame), `${ui.fxGame} fixtures deleted`)),
};

view.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-ui]');
  if (tab) {
    const [key, value] = tab.dataset.ui.split(':');
    ui[key] = value;
    render();
    return;
  }
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) handlers[el.dataset.act]?.(el);
});

view.addEventListener('input', (e) => {
  const map = { 'f-search': 'search', 'admin-search': 'adminSearch' };
  if (map[e.target.id]) { ui[map[e.target.id]] = e.target.value; render(); }
  if (e.target.id === 'pts') updateBidPreview();
  if (e.target.id === 'snd-vol') sfx.setVolume(e.target.value / 100);
  if (e.target.id === 'voice-rate') {
    sfx.setRate(e.target.value / 100);
    const v = document.getElementById('voice-rate-val');
    if (v) v.textContent = `${sfx.rate.toFixed(2)}×`;
  }
});
view.addEventListener('change', async (e) => {
  const map = { 'f-status': 'status', 'f-game': 'game', 'f-team': 'team' };
  if (map[e.target.id]) { ui[map[e.target.id]] = e.target.value; render(); }
  if (e.target.id === 'snd-on') sfx.setOn(e.target.checked);
  if (e.target.id === 'voice-on') sfx.setVoice(e.target.checked);
  if (e.target.id === 'music-on') sfx.setMusic(e.target.checked);
  if (e.target.id === 'voice-name') { sfx.setVoiceName(e.target.value); sfx.sayPreview('Team Blue, 30 points!'); }
  if (e.target.id === 'voice-rate') sfx.sayPreview('Team Red come in at 45! Going once...');
  if (e.target.classList.contains('form-dob')) {
    const id = e.target.dataset.id;
    const v = e.target.value.trim();
    try {
      formsData = { ...formsData, ...(await store.forms({ dobs: { [id]: v } })) };
      toast(v ? 'Date of birth saved' : 'Date of birth removed');
      render();
    } catch (err) { toast(err.message, 'error'); e.target.value = dobText(formsData?.dobs?.[id]); }
  }
  if (e.target.classList.contains('form-email')) {
    const id = e.target.dataset.id;
    try {
      formsData = { ...formsData, ...(await store.forms({ emails: { [id]: e.target.value.trim() } })) };
      toast(e.target.value.trim() ? 'E-mail saved' : 'E-mail removed');
      render();
    } catch (err) { toast(err.message, 'error'); }
  }
  if (e.target.id === 'restore-file' && e.target.files[0]) {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      confirmModal('Restore this backup?', 'Everything currently in the app is replaced by the backup file.', 'Restore',
        async () => {
          if (!(await run((s) => actions.restore(s, data)))) return;
          const photos = Object.entries(data._photos || {});
          const profiles = data._profiles && Object.keys(data._profiles).length ? data._profiles : null;
          try {
            // in small batches: one request can't carry every photo
            for (let i = 0; i < photos.length || (i === 0 && profiles); i += 20) {
              await store.savePhotos(Object.fromEntries(photos.slice(i, i + 20)), i === 0 ? profiles : undefined);
            }
            toast(`Backup restored${photos.length ? ` with ${photos.length} photos` : ''}${profiles ? ' and the form answers' : ''}`);
          } catch (err) { toast(`Players restored, but photos/form answers failed: ${err.message}`, 'error'); }
        });
    } catch { toast('Could not read that file', 'error'); }
    e.target.value = '';
  }
});

view.addEventListener('submit', async (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const fd = new FormData(form);
  const btn = form.querySelector('button:not([type=button])');
  if (btn) btn.disabled = true;
  try {
    if (form.dataset.form === 'setup') {
      if (fd.get('pw') !== fd.get('pw2')) throw new Error('Passwords do not match');
      await store.setup(fd.get('pw'));
      toast('Admin password created');
    } else if (form.dataset.form === 'login') {
      await store.login(fd.get('email'), fd.get('pw'));
      toast('Welcome, admin');
    } else if (form.dataset.form === 'settings') {
      const teams = Object.fromEntries(S.teams.map((t) => [t.id, { name: fd.get(`name_${t.id}`), captain: fd.get(`captain_${t.id}`) }]));
      await run((s) => actions.saveSettings(s, Object.fromEntries(fd), teams), 'Settings saved');
    } else if (form.dataset.form === 'fx-generate') {
      const game = ui.fxGame;
      const opts = { ...Object.fromEntries(fd), shuffle: fd.get('shuffle') === 'on' };
      await run((s) => fixtureActions.generate(s, game, fd.get('format'), opts), (n) => `${n ? `${n} ${game} matches created` : `${game}: add matches with + Add match`}`);
    } else if (form.dataset.form === 'fx-points') {
      await run((s) => fixtureActions.setLeaguePoints(s, fd.get('win'), fd.get('draw')), 'League points saved');
    } else if (form.dataset.form === 'pts-system') {
      await run((s) => pointsActions.saveSystem(s, Object.fromEntries(fd)), 'Points system saved');
    } else if (form.dataset.form === 'pts-adjust') {
      const data = Object.fromEntries(fd);
      const ok = await run((s) => pointsActions.addAdjustment(s, data), `${Number(data.points) > 0 ? 'Bonus' : 'Penalty'} added`);
      if (ok) form.reset();
    }
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    if (btn?.isConnected) btn.disabled = false;
  }
});

// Keyboard shortcuts for the auctioneer.
// Digits go into the Points box; R/B/P/Y choose the team; Enter sells.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { modalRoot.innerHTML = ''; if (document.body.classList.contains('projector')) handlers.projector(); return; }
  if (route() !== 'admin' || ui.adminSection !== 'auction' || ui.adminTab !== 'auction' || !store?.isAdmin() || modalRoot.innerHTML) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const active = document.activeElement;
  if (active?.id === 'chit' && e.key === 'Enter') { e.preventDefault(); handlers.bring(); return; }
  const inPts = active?.id === 'pts';
  if (!inPts && /INPUT|SELECT|TEXTAREA/.test(active?.tagName)) return;
  const k = e.key.toLowerCase();
  const pts = document.getElementById('pts');

  if (/^\d$/.test(k) && !inPts) {
    if (pts && !pts.disabled) { e.preventDefault(); pts.focus(); pts.value += k; updateBidPreview(); }
    return;
  }
  if (k === 'enter' && inPts) { e.preventDefault(); toast('Now click the team that bought the player (or press R / B / P / Y)'); return; }
  const team = KEY_TEAM[k];
  if (team) { e.preventDefault(); chooseTeam(team); return; }
  if (k === 'u' || k === 'z') { e.preventDefault(); handlers[k === 'u' ? 'unsold' : 'undo-last'](); return; } // both ask first
  const shortcut = { n: () => actions.random }[k];
  if (!shortcut) return;
  e.preventDefault();
  if (k === 'n') ui.sellTeam = '';
  run((s) => shortcut()(s)).then(() => { if (k === 'n' || k === 'z') document.getElementById('pts')?.focus(); });
});

// ── Sold flash: a full-screen burst of the team's colour ──
function soldFlash(team, player, price) {
  if (!team) return;
  document.getElementById('sold-flash')?.remove();
  const el = document.createElement('div');
  el.id = 'sold-flash';
  if (route() === 'admin') el.classList.add('short'); // the auctioneer needs their screen back
  el.style.setProperty('--wash', team.color);
  const [r, g, b] = (team.color.match(/[0-9a-f]{2}/gi) || []).map((h) => parseInt(h, 16));
  if (0.299 * r + 0.587 * g + 0.114 * b > 170) el.classList.add('light'); // yellow: dark text reads better
  el.innerHTML = `<div class="sf-card">
    ${player ? avatar(player, 'sf-photo') : ''}
    <div class="sf-text"><span>SOLD</span><b>${esc(player?.name || '')}</b>
      <strong class="sf-price">${fmt(price)}<small>pts</small></strong>
      <em>to Team ${esc(team.name)}</em></div></div>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), el.classList.contains('short') ? 2600 : 10000); // the burst stays 10 s on audience screens
}

// ── Confetti ───────────────────────────────────────
function confetti(colors) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.getElementById('confetti');
  const ctx = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const parts = Array.from({ length: 160 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 14 - 4,
    s: Math.random() * 8 + 4, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  let frame = 0;
  (function tick() {
    ctx.clearRect(0, 0, c.width, c.height);
    parts.forEach((p) => {
      p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c;
      ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
    });
    if (++frame < 160) requestAnimationFrame(tick); else ctx.clearRect(0, 0, c.width, c.height);
  })();
}

// ── Render ─────────────────────────────────────────
function render() {
  if (!S) return;
  const { section: r, sub } = where();
  renderNav(r, sub);

  // keep typed values + focus across re-renders
  const kept = {};
  view.querySelectorAll('[data-keep]').forEach((el) => { kept[el.id] = el.value; });
  const focusId = document.activeElement?.id;
  const sel = document.activeElement?.selectionStart;
  if (document.activeElement?.classList?.contains('form-email')) kept[focusId] = document.activeElement.value; // e-mail being typed

  const fn = { home: homeView, auction: auctionView, sports: sportsView, fixtures: fixturesView, results: resultsView, points: pointsView, admin: adminView }[r] || homeView;
  view.innerHTML = fn(sub);

  Object.entries(kept).forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (el && !el.disabled && [...(el.options || [{ value: v }])].some((o) => o.value === v)) el.value = v;
  });
  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) { el.focus(); if (sel != null && el.setSelectionRange) try { el.setSelectionRange(sel, sel); } catch { /* number inputs */ } }
  }

  updateBidPreview();

  // Suspense music while a player is on the block (only on screens showing the stage).
  const onBlock = view.querySelector('.stage.live') && S.auction.status === 'live';
  sfx.setMusicLevel(onBlock ? 1 + Math.min(2, S.auction.call || 0) : 0, S.auction.bids.length);

  // A player just sold: the whole screen takes the buying team's colour.
  const soldTo = view.querySelector('.stage.sold') && S.auction.status === 'sold' ? teamById(S.auction.team) : null;
  document.body.classList.toggle('sold-wash', !!soldTo);
  if (!soldTo) document.getElementById('sold-flash')?.remove(); // next player up, or the sale undone
  if (soldTo) document.body.style.setProperty('--wash', soldTo.color);

  // on narrow screens, keep the selected section tab in view
  const activeSub = view.querySelector(".subnav a.active");
  if (activeSub) activeSub.parentElement.scrollLeft = activeSub.offsetLeft - 12;

  // bid bump animation
  const bidKey = `${S.auction.playerId}:${S.auction.bids.length}`;
  if (bidKey !== lastBidKey && S.auction.bids.length) document.getElementById('bid-amount')?.classList.add('bump');
  lastBidKey = bidKey;
}

let prevAuction = null;

// What the announcer says. Short and clear, like a real auctioneer.
const teamName = (id) => `Team ${teamById(id)?.name || ''}`;
// Lively, cricket-commentary style. Each moment has a few ways of saying it, so it never sounds repeated.
let lineNo = 0;
const pick = (list) => list[(lineNo++) % list.length];
const say = {
  intro(p) {
    if (!p) return '';
    const pr = profileOf(p);
    const name = pr?.name || p.name;
    const lvl = pr?.favourite && pr.levels?.[pr.favourite];
    const fav = pr?.favourite ? pick([
      ` Loves ${pr.favourite}${lvl ? `, and plays it at ${lvl} level` : ''}.`,
      ` ${pr.favourite} is the favourite game${lvl ? `, ${lvl} level` : ''}.`,
    ]) : '';
    const base = p.basePrice ?? S.auction.bid;
    return pick([
      `Here comes ${name}!${fav} Base price, ${base}. Who's going to make the first move?`,
      `Next up on the block, ${name}!${fav} Starting at ${base} points. Let's see who wants this one!`,
      `And now, ${name}!${fav} Base price ${base}. The floor is open!`,
    ]);
  },
  bid(b, a) {
    if (!b.team) return pick([`${b.amount}!`, `We're at ${b.amount}!`, `${b.amount} points!`, `${b.amount}, do I hear more?`]);
    const t = teamName(b.team);
    const n = a?.bids?.length || 1;
    if (n === 1) return pick([`${t} open the bidding at ${b.amount}!`, `And ${t} get us going, ${b.amount}!`]);
    const prev = a.bids[n - 2];
    const hot = n >= 6 ? pick([' This is heating up!', ' What a contest!', ' Nobody backing down!']) : '';
    if (prev && prev.team !== b.team && n >= 3 && n % 4 === 3 && a.bids[n - 3]?.team === b.team) {
      return `${t} come straight back, ${b.amount}!${hot}`;
    }
    return pick([`${t}, ${b.amount}!${hot}`, `${b.amount} from ${t}!${hot}`, `${t} go to ${b.amount}!${hot}`]);
  },
  going(n, from) {
    const a = S.auction;
    const t = a.team ? teamName(a.team) : 'the floor';
    if (n === 2 && !from) return `Going once... going twice! ${t}, ${a.bid}.`;
    if (n === 2) return pick([`Going twice! Last chance, anyone? ${t}, at ${a.bid}...`, `Going twice! The hammer is up... ${t}, ${a.bid}.`]);
    return pick([`Going once! ${t}, at ${a.bid}.`, `Going once... ${a.bid}, with ${t}. Any more?`]);
  },
  sold(p, a, before) {
    const name = p?.name || 'The player';
    const lead = ['Going once, going twice... ', 'Going twice... ', ''][Math.min(2, before?.call || 0)];
    const big = p?.basePrice && a.bid >= p.basePrice * 2;
    const tail = big ? pick(['What a price!', 'They really wanted this one!', 'Big money!'])
      : pick(['What a signing!', 'Lovely pick-up!', 'Great bit of business!', 'Smart buy!']);
    return `${lead}SOLD! ${name} goes to ${teamName(a.team)}, for ${a.bid} points! ${tail}`;
  },
  unsold: (p) => pick([`No takers for ${p?.name || 'this player'}. Unsold, for now.`, `${p?.name || 'The player'} goes unsold. We'll see them again later.`]),
  undo: (a) => {
    const last = a.bids[a.bids.length - 1];
    return last ? (last.team ? `That bid is withdrawn. ${teamName(last.team)} back in front, ${last.amount}.` : `Back to ${last.amount}.`) : `That bid is withdrawn. Back to the base price, ${a.bid}.`;
  },
};

// Play the right sound, and have the announcer call it, for whatever just happened on the auction floor.
function soundFor(before, a) {
  if (!before) return; // first load: stay quiet
  const p = playerById(a.playerId);
  const newResult = a.resultId && a.resultId !== before.resultId;
  if (newResult && a.status === 'sold') {
    sfx.play('sold');
    return sfx.say(say.sold(p, a, before), { delay: (before.call || 0) >= 2 ? 900 : 300, interrupt: true }); // straight after the gavel
  }
  if (newResult && a.status === 'unsold') {
    sfx.play('unsold');
    return sfx.say(say.unsold(p), { delay: 200, interrupt: true });
  }
  if (a.status === 'live' && a.playerId !== before.playerId) {
    const drawn = a.random && Date.now() - (a.drawnAt || 0) < 20000;
    if (!drawn) sfx.play('spotlight');
    return sfx.say(say.intro(p), { delay: drawn ? 5200 : 1300, interrupt: true }); // after the draw / drum roll
  }
  if (a.status === 'live' && a.playerId === before.playerId) {
    if (a.bids.length > before.bids.length) {
      const b = a.bids[a.bids.length - 1];
      sfx.play('bid', Math.max(0, S.teams.findIndex((t) => t.id === b?.team)));
      return sfx.say(say.bid(b, a), { delay: 120, interrupt: true }); // always the latest bid, never a backlog
    }
    if (a.bids.length < before.bids.length) {
      sfx.play('undo');
      return sfx.say(say.undo(a), { interrupt: true });
    }
    if ((a.call || 0) > (before.call || 0)) {
      sfx.play('going', a.call);
      return sfx.say(say.going(a.call, before.call || 0), { delay: 250, interrupt: true });
    }
  }
}

// Whistle when a match goes live, fanfare for a result, a big finish when a
// game's champions are decided (with confetti in their colour).
let prevMatches = null;
let prevOverall; // undefined until the first state arrives
function matchEvents(before, after, quiet = false) {
  if (!before) return;
  const prev = new Map(before.map((m) => [m.id, m]));
  let event = null;
  after.forEach((m) => {
    const p = prev.get(m.id);
    if (!p) return;
    if (m.status === 'done' && m.resultId && m.resultId !== p.resultId) {
      const was = gameOutcome({ ...S, matches: before }, m.game).gold;
      const now = gameOutcome(S, m.game).gold;
      if (now && now !== was) event = { type: 'champion', team: now, m };
      else if (event?.type !== 'champion') event = { type: 'result', m };
    } else if (m.status === 'live' && p.status !== 'live' && !event) event = { type: 'kickoff', m };
  });
  if (!event || quiet) return;
  sfx.play(event.type);
  const m = event.m;
  const side = (s) => teamName(sideTeam(S, m, s));
  if (event.type === 'kickoff') sfx.say(`${m.game}, ${m.label}. ${side('a')} take on ${side('b')}... and we are underway!`, { delay: 1300, interrupt: true });
  if (event.type === 'result') sfx.say(`${m.game}, ${m.label}. ${m.winner === 'draw' ? 'Honours even! The match is drawn.' : `${side(m.winner)} win it! ${pick(['Well played!', 'What a performance!', 'Superb!'])}`}`, { delay: 900, interrupt: true });
  if (event.type === 'champion') sfx.say(`${teamName(event.team)} are the ${m.game} champions! Take a bow!`, { delay: 1300, interrupt: true });
  if (event.type === 'champion') {
    const t = teamById(event.team);
    setTimeout(() => confetti([t?.color || '#C29537', '#C29537', '#ffffff', t?.color || '#025B6A']), 300);
  }
}

function onState(state) {
  const prev = lastResult;
  S = state;
  render();
  const a = S.auction;
  if (prevAuction && a.status === 'live' && a.playerId !== prevAuction.playerId) showReel(a);
  soundFor(prevAuction, a);
  squadParty();
  prevAuction = structuredClone(a);
  // Overall Champions decided (or changed): the biggest celebration of the day.
  const overall = overallStatus(S).champion;
  const crowned = prevOverall !== undefined && overall && overall !== prevOverall;
  prevOverall = overall;
  matchEvents(prevMatches, S.matches || [], crowned);
  prevMatches = structuredClone(S.matches || []);
  if (crowned) {
    sfx.play('overall');
    sfx.say(`Ladies and gentlemen... the Overall Champions of ${S.settings.eventName || 'Sports Day 2027'} are... ${teamName(overall)}! What a day, what a team!`, { delay: 1900, interrupt: true });
    const t = teamById(overall);
    const colors = [t?.color || '#C29537', '#C29537', '#E0B55A', '#ffffff', t?.color || '#025B6A'];
    [300, 1500, 2700].forEach((ms) => setTimeout(() => confetti(colors), ms));
  }
  if (prev !== undefined && a.resultId && a.resultId !== prev && a.status === 'sold') {
    const t = teamById(a.team);
    if (document.querySelector('.stage.sold')) soldFlash(t, playerById(a.playerId), a.bid);
    setTimeout(() => confetti([t?.color || '#C29537', '#C29537', '#ffffff', '#025B6A']), 700); // on the final gavel strike
  }
  lastResult = a.resultId;
}

function setConn() {
  const el = document.getElementById('conn');
  if (store.mode === 'live') { el.className = 'conn live'; el.textContent = 'LIVE'; return; }
  if (store.mode !== 'server') { el.hidden = true; return; }
  const label = {
    saved: ['saved', '✓ Saved', 'Every change is saved on the server'],
    saving: ['saving', 'Saving…', 'Saving to the server'],
    offline: ['bad', '⚠ Offline', 'No connection to the server: changes cannot be saved'],
    error: ['bad', '⚠ Not saved', 'The last change was not saved'],
  };
  store.onSync((s) => {
    const [cls, text, title] = label[s] || label.saved;
    el.className = `conn ${cls}`;
    el.textContent = text;
    el.title = title;
  });
}

(async function start() {
  store = await createStore();
  setConn();
  const soundBtn = document.getElementById('sound');
  const showSound = () => {
    soundBtn.textContent = sfx.on ? '🔊' : '🔇';
    soundBtn.title = sfx.on ? 'Sound effects on (click to mute)' : 'Sound effects off (click to turn on)';
    soundBtn.setAttribute('aria-pressed', String(sfx.on));
    const box = document.getElementById('snd-on');
    if (box) box.checked = sfx.on;
  };
  soundBtn.addEventListener('click', () => sfx.setOn(!sfx.on));
  sfx.onChange(showSound);
  showSound();
  // the computer's voices arrive a moment after the page loads: refresh the voice list
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => { if (route() === 'admin' && ui.adminSection === 'data') render(); });
  // Browsers stay silent until someone clicks the page once: say so on the audience screens.
  if (sfx.on && !navigator.userActivation?.hasBeenActive) {
    const tip = document.createElement('button');
    tip.type = 'button';
    tip.className = 'sound-tip';
    tip.textContent = '🔊 Click anywhere to turn on sound & the announcer';
    document.body.append(tip);
    const gone = () => { tip.remove(); ['pointerdown', 'keydown'].forEach((ev) => window.removeEventListener(ev, gone, true)); };
    ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, gone, true));
  }
  document.getElementById('nav').addEventListener('click', (e) => {
    const adminLink = e.target.closest('.nav-admin');
    if (!adminLink) return;
    if (adminLink.dataset.area === 'auction') ui.adminSection = 'auction';
    if (adminLink.dataset.area === 'sports' && !['fixtures', 'points'].includes(ui.adminSection)) ui.adminSection = 'fixtures';
  });
  store.onAuth(render);
  store.subscribe(onState);
  window.addEventListener('hashchange', () => {
    render();
    view.classList.remove('enter');
    void view.offsetWidth; // restart the animation
    view.classList.add('enter');
    view.focus({ preventScroll: true });
    scrollTo(0, 0);
  });
})();
