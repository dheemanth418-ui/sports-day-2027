import { createStore } from './store.js?v=20270102a';
import { sfx } from './sfx.js?v=20270102a';
import { readPicture } from './picture.js?v=20270102a';
import {
  GAMES, GAME_ICON, SAMPLE_PLAYERS, actions, teamStats, sellCheck, systemRules,
  ROLE_LABEL, GENDER_LABEL, inAuction, raiseText, squadText, squadMin, set1Active,
} from './auction.js?v=20270102a';
import {
  FORMATS, DEFAULT_FORMAT, STAGES, SCORE_HINT, MATCH_MINUTES, slug, gameFromSlug, matchesFor, byTime, sideTeam, sourceLabel,
  leagueMatches, leagueComplete, standings, gameOutcome, medalTable, fixtureActions,
  leaguePointsFor, practiceMatches, isPractice,
} from './fixtures.js?v=20270102a';
import {
  PLACES, PLACE_MEDAL, pointsSystem, overallStatus, pointsActions,
} from './points.js?v=20270102a';
import {
  ONE_MATCH_GAMES, blockedFor, repeatAllowed, womanStillNeeded,
  squadActions,
  scoreRules, squadOf, defaultSetup, summary, liveLine, cricket, rally, carrom, carromCoins, COIN_PTS, oversText, runRate, extrasTotal, howOut, HOW_OUT,
  playerStats, womenCheck, cricketImpact, scoringActions, MVP_POINTS, PRACTICE_SIDES,
} from './scoring.js?v=20270102a';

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
const SPORTS_START = '2027-01-06T18:00'; // Sports Day opens: chess, 6 January, 6 pm (India time)
const SCHEDULE = [['Wed 6 Jan', '6:00 pm', '♞ Chess', 'MCA Office'], ['Thu 7 Jan', '6:00 pm', '◎ Carrom', 'MCA Office'], ['Fri 8 Jan', 'All day', '🏏 Cricket & 🏸 Badminton', 'Playsmart Fitness Academy']];
function countdown(v, nowText = '🔨 Starting now!') {
  const at = startsAt(v);
  if (!at || at - Date.now() < -3600e3) return ''; // no time set, or long past
  const when = new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  const p = cdParts(at - Date.now());
  return `<div class="countdown${at <= Date.now() ? ' done' : ''}" data-countdown="${at}">
    <div class="cd-boxes">${['Days', 'Hours', 'Minutes', 'Seconds'].map((l, i) => `<div class="cd-box"><b>${String(p[i]).padStart(2, '0')}</b><span>${l}</span></div>`).join('')}</div>
    <div class="cd-now">${nowText}</div>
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
  adminSection: 'fixtures', // fixtures | scoring | points | data
  adminTab: 'auction', // inside Auction: auction | players | teams
  fxGame: GAMES[0], // inside Fixtures
  scGame: GAMES[0], // scorer screen: which game's matches
  scEdit: '', // scorer screen: match whose players are being changed
  mcTab: '', // match page: scorecard / commentary / graphs
  cmFilter: 'all', // commentary: all / boundaries / wickets
  lbSport: 'All', // leaderboards
  lbTeam: '',
  mTeam: '', // Matches pages: show one team's schedule and results
};

const teamById = (id) => S.teams.find((t) => t.id === id) || PRACTICE_SIDES.find((t) => t.id === id);
const playerById = (id) => S.players.find((p) => p.id === id);
const matchById = (id) => (S.matches || []).find((m) => m.id === id);

// Routes: #/<section>/<sub>, e.g. #/auction/teams, #/fixtures/cricket.
// The old one-level links (#/live, #/teams…) still work.
const LEGACY = { live: 'auction/live', teams: 'auction/teams', players: 'auction/players' };
// The separate scorer app (scorer.html, its own phone icon) shows only the scoring screens.
const SCORER_APP = /\/scorer(\.html)?$/.test(location.pathname);
const SECTIONS = ['home', 'auction', 'sports', 'fixtures', 'results', 'points', 'awards', 'leaders', 'rules', 'match', 'score', 'admin'];
function where() {
  let h = location.hash.replace(/^#\/?/, '').split('?')[0];
  h = LEGACY[h] || h;
  const [section = 'home', sub = ''] = h.split('/');
  if (SCORER_APP) return { section: 'score', sub: section === 'score' ? sub : '' };
  return SECTIONS.includes(section) ? { section, sub } : { section: 'home', sub: '' };
}
const route = () => where().section;
// The saved event name; the old default shows as the new name, MPL27.
const eventName = () => (!S.settings.eventName || S.settings.eventName === 'Sports Day 2027' ? 'MPL27' : S.settings.eventName);

// The site has two areas: Auction, and Sports (fixtures, results, points).
// The top menu shows only the pages of the area you are in.
const AREA_OF = { home: 'home', auction: 'auction', sports: 'sports', fixtures: 'sports', results: 'sports', points: 'sports', awards: 'sports', leaders: 'sports', rules: 'sports', match: 'sports', score: 'score', admin: 'admin' };
const AREA_NAV = {
  auction: [['auction/teams', '🛡️ Teams'], ['auction/players', '👥 Players']],
  sports: [['sports', '🏟️ Overview'], ['fixtures', '📅 Matches'], ['points', '🏅 Points'], ['leaders', '⭐ Stars'], ['rules', '📜 Rules']],
};
const AREA_LABEL = { auction: '🛡️ Teams', sports: '🏅 Sports', score: '🎯 Scoring' };
function renderNav(r, sub) {
  const area = AREA_OF[r] || 'home';
  const here = area === 'auction' ? `auction/${['teams', 'players'].includes(sub) ? sub : 'teams'}` : ({ results: 'fixtures', awards: 'leaders' }[r] || r);
  const links = (AREA_NAV[area] || []).map(([href, label]) =>
    `<a href="#/${href}" class="${href === here ? 'active' : ''}"${href === here ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  document.getElementById('nav').innerHTML = SCORER_APP ? '' : `
    ${area === 'home' ? '' : '<a href="#/" class="nav-home" title="Back to the home screen">🏠<span> Home</span></a>'}
    ${links}
    <a href="#/admin" class="nav-admin ${area === 'admin' ? 'active' : ''}" data-area="${area}">Admin</a>`;
  const tag = document.getElementById('area');
  tag.hidden = SCORER_APP || !AREA_LABEL[area];
  tag.textContent = AREA_LABEL[area] || '';
  tag.href = area === 'sports' ? '#/sports' : area === 'score' ? '#/score' : '#/auction/teams';
  document.body.dataset.area = area;
  renderTabbar(r, area);
  const on = document.querySelector('#nav a.active'); // on phones the menu scrolls: keep this page's link in view
  if (on) on.parentElement.scrollLeft = on.offsetLeft - 60;
  if (SCORER_APP) { document.title = 'MPL27 Scorer'; return; }
  document.title = `${SCREEN_NAME ? SCREEN_NAME + ' · ' : ''}${{ auction: 'Teams · ', sports: 'Sports · ', admin: 'Admin · ', score: 'Scoring · ' }[area] || ''}MPL27 · MCA`;
}
// Phones: an app-style tab bar at the bottom with the pages people use most.
const TABBAR = [['', '🏠', 'Home'], ['fixtures', '📅', 'Matches'], ['points', '🏅', 'Points'], ['leaders', '⭐', 'Stars'], ['rules', '📜', 'Rules']];
function renderTabbar(r, area) {
  let bar = document.getElementById('tabbar');
  if (!bar) { bar = document.createElement('nav'); bar.id = 'tabbar'; bar.setAttribute('aria-label', 'Quick menu'); document.body.appendChild(bar); }
  const here = r === 'home' ? '' : r === 'results' || r === 'match' ? 'fixtures' : r === 'awards' ? 'leaders' : r;
  bar.hidden = area === 'score' || area === 'admin';
  document.body.classList.toggle('has-tabbar', !bar.hidden);
  bar.innerHTML = TABBAR.map(([href, icon, label]) => `<a href="#/${href}" class="${href === here ? 'on' : ''}"><span>${icon}</span>${label}</a>`).join('');
}
// A phone with the browser's "Desktop site" switched on gets the laptop layout shrunk down
// (tiny text, big empty gaps). Spot it and tell the viewer how to switch it off.
function checkDesktopSite() {
  const touch = (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) && matchMedia('(pointer: coarse)').matches;
  const phone = Math.min(screen.width, screen.height) <= 600;
  const looksDesktop = window.innerWidth >= 900;
  if (!touch || !phone || !looksDesktop || document.body.classList.contains('projector')) return;
  if (sessionStorage.getItem('sd27:dsite-hide')) return;
  if (document.getElementById('dsite-tip')) return;
  const tip = document.createElement('div');
  tip.id = 'dsite-tip';
  tip.innerHTML = `<div class="dt-card"><b>📱 You are seeing the laptop version</b>
    <p>Your browser has <b>Desktop site</b> switched on, so everything looks tiny.</p>
    <ol><li>Tap the <b>⋮</b> menu (top right in Chrome)</li><li>Untick <b>Desktop site</b></li></ol>
    <p class="dt-small">The page reloads in the phone layout, with big buttons and a menu at the bottom.</p>
    <button class="btn gold" data-dt="ok">Got it</button> <button class="btn ghost" data-dt="hide">Keep laptop view</button></div>`;
  tip.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dt]'); if (!b) return;
    if (b.dataset.dt === 'hide') sessionStorage.setItem('sd27:dsite-hide', '1');
    tip.remove();
  });
  document.body.appendChild(tip);
}
setTimeout(checkDesktopSite, 1200);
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
        <div class="kicker">${esc(eventName())} · Player Auction</div>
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
        <div class="kicker">${esc(eventName())} · Player Auction</div>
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
  const item = (p) => `<li><button type="button" class="rp" data-act="player-info" data-id="${p.id}" title="${esc(p.name)}"><span>${esc(p.name)}</span><b>${p.late ? '<span class="new-tag">NEW</span>' : p.price ? fmt(p.price) : esc(ROLE_LABEL[p.role] || '')}</b></button></li>`;
  const group = (label, list, max) => `<div class="rg"><h4>${label} <span>${list.length}${max ? `/${max}` : ''}</span></h4>${list.length ? `<ul>${list.sort(BY_PRICE).map(item).join('')}</ul>` : '<p>—</p>'}</div>`;
  return `<div class="roster">${group('Male', t.squad.filter((p) => p.gender !== 'F'), genderSlots().m)}${group('Female', t.squad.filter((p) => p.gender === 'F'), genderSlots().f)}</div>`;
}

// ── Player info (click any player) ─────────────────
function playerInfoModal(p) {
  if (!p) return;
  const pr = profileOf(p);
  const t = teamById(p.team);
  const where = p.status === 'sold' ? `${teamBadge(t)}`
    : p.late && p.status === 'assigned' ? `<span class="new-tag">NEW</span> Joined after the auction · ${teamBadge(t)}`
      : p.status === 'left' ? `Left Team ${esc(t?.name || '')}`
    : p.status === 'assigned' ? `${esc(ROLE_LABEL[p.role] || 'In team')} · ${teamBadge(t)}`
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
// Teams page order: captain first, then mentors, then everyone else by name.
const TEAM_ORDER = (p) => (p.role === 'captain' ? 0 : p.role === 'mentor' ? 1 : 2);
function teamsView() {
  // After the auction: no points or purse; captains and mentors get a C / M badge.
  const mark = (p) => (p.role === 'captain' ? '<span class="role-mark c" title="Captain">C</span>' : p.role === 'mentor' ? '<span class="role-mark m" title="Mentor">M</span>' : '');
  const cards = teamStats(S).map((t) => {
    const women = t.squad.filter((p) => p.gender === 'F').length;
    return `
    <article class="team-card card" style="${teamVars(t)}">
      <div class="head">
        <h2>Team ${esc(t.name)}</h2>
        <p>${t.squad.length} players · ${women} women</p>
      </div>
      ${t.squad.length ? `<ul class="squad">${[...t.squad].sort((x, y) => TEAM_ORDER(x) - TEAM_ORDER(y) || x.name.localeCompare(y.name)).map((p) => `
        <li class="clickable" data-act="player-info" data-id="${p.id}">
          ${avatar(p)}
          <span class="grow"><b>${esc(p.name)}${p.gender === 'F' ? ' <span class="fem">♀</span>' : ''}${mark(p)}</b><span>${(p.games || []).map((g) => GAME_ICON[g]).join(' ')} ${esc(pMeta(p))}</span></span>
          ${p.late ? '<span class="price"><span class="new-tag">NEW</span></span>' : ''}
        </li>`).join('')}</ul>` : '<div class="empty">No players yet</div>'}
      ${S.players.some((p) => p.team === t.id && p.status === 'left') ? `<p class="left-note">Left the team: ${S.players.filter((p) => p.team === t.id && p.status === 'left').map((p) => esc(p.name)).join(', ')}</p>` : ''}
    </article>`;
  }).join('');
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(eventName())}</div><h1>Teams &amp; squads</h1></div>
      <div class="row"><span class="muted"><span class="role-mark c">C</span> Captain · <span class="role-mark m">M</span> Mentor · <span class="new-tag">NEW</span> joined after the auction</span>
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
      <div><div class="kicker">${esc(eventName())}</div><h1>Player pool</h1></div>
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
        <h1>${esc(eventName())}</h1>
        <p>Four teams. Four games. One overall champion.</p>
        ${startsAt(SPORTS_START) > Date.now() - 3600e3 ? `<div class="sd-count"><div class="sd-count-h">MPL27 starts in</div>${countdown(SPORTS_START, '🏁 Sports Day is on!')}</div>` : ''}
        <div class="sd-sched">${SCHEDULE.map(([d, t, g, v]) => `<div class="sd-day"><b>${d}</b><span>${g}</span><small>${t} · ${v}</small></div>`).join('')}</div>
        <div class="home-teams">${S.teams.map((t) => `<span class="team-badge" style="${teamVars(t)}">${esc(t.name)}</span>`).join('')}</div>
      </div>
      <div class="doors">
        <a class="door door-auction card" href="#/auction/teams">
          <span class="door-icon" aria-hidden="true">🛡️</span>
          <span class="door-title">Teams</span>
          <span class="door-desc">Every team's squad, captain and mentors, with the players' photos.</span>
          <span class="door-pages">${S.teams.map((t) => esc(t.name)).join(' · ')}</span>
          <span class="door-status">${S.players.filter((p) => p.team).length} players in ${S.teams.length} teams</span>
          <span class="door-go">See the Teams <b aria-hidden="true">→</b></span>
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
      <div><div class="kicker">${esc(eventName())}</div><h1>Sports</h1></div>
      <span class="muted">${ms.length ? `${ms.filter((m) => m.status === 'done').length} of ${ms.length} matches played` : 'The fixtures will be published soon'}</span>
    </div>
    ${startsAt(SPORTS_START) > Date.now() ? `<section class="card panel sd-count wide"><div class="sd-count-h">MPL27 starts in</div>${countdown(SPORTS_START, '🏁 Sports Day is on!')}</section>` : ''}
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
        ${courtOf(m) ? `<span class="court-chip">🏸 ${courtOf(m)}</span>` : ''}
      </div>
      <div class="mteams">${sideHtml(m, 'a')}<span class="vs">vs</span>${sideHtml(m, 'b')}</div>
      ${status}
      ${resultLine(m)}
      ${matchExtra(m)}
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
  const pts = leaguePointsFor(S, game);
  const showPd = ['Badminton', 'Carrom'].includes(game);
  const half = (n) => String(n).replace(/\.5$/, '½').replace(/^0½$/, '½');
  return `
    <div class="table-wrap"><table class="tbl standings">
      <thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th>${showPd ? '<th title="Points difference">PD</th>' : ''}<th>Pts</th></tr></thead>
      <tbody>${rows.map((r, i) => {
        const t = teamById(r.id);
        return `<tr class="${hasFinal && i < 2 ? 'qualify' : ''}">
          <td>${i + 1}</td><td>${teamBadge(t)}${r.tied && done ? ' <span class="muted" title="Level on points and wins">=</span>' : ''}</td>
          <td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td>${showPd ? `<td class="${r.pd > 0 ? 'pd-up' : r.pd < 0 ? 'pd-down' : ''}">${r.pd > 0 ? '+' : ''}${r.pd}</td>` : ''}<td><b>${half(r.pts)}</b></td></tr>`;
      }).join('')}</tbody>
    </table></div>
    ${compact ? '' : `<p class="muted small">Win ${half(pts.win)} pt${pts.win === 1 ? '' : 's'} · Draw ${half(pts.draw)} · Loss 0. ${showPd ? 'Teams level on points are split by points difference (PD: points scored minus points conceded).' : 'Teams level on points play a tie-break game.'}${hasFinal ? ' The top two (highlighted) play the Final.' : ''}</p>`}
    ${done && rows.some((r) => r.tied) && !compact ? `<p class="notice small"><b>=</b> These teams finished level, so a tie-break decides their places: ${TIE_BREAK[game] || 'a play-off match'}. The admin adds it as a match, then sets the Final and 3rd-place teams by editing those matches.</p>` : ''}`;
}

// What the rules say when teams finish the league level.
const TIE_BREAK = {
  Chess: 'one player from each team plays a tie-break game (5 minutes each); with 3 teams level, each plays the other two',
  Carrom: 'a tie-break match between the level teams (with 3 teams level, a mini-league between them)',
  Badminton: 'a 21-point qualifying match',
};
function podium(o) {
  const step = (id, medal, label) => {
    const t = id && teamById(id);
    return `<div class="medal ${t ? '' : 'open'}" style="${t ? teamVars(t) : ''}"><span class="m">${medal}</span><b>${t ? esc(t.name) : 'To be decided'}</b><span>${label}</span></div>`;
  };
  return `<div class="podium">${step(o.silver, '🥈', 'Runners-up')}${step(o.gold, '🥇', 'Champions')}${step(o.bronze, '🥉', 'Third place')}</div>`;
}

// ── Fixtures page ───────────────────────────────────
// Team filter for the Matches pages (fixtures and results share it).
const playsIn = (m, id) => !id || sideTeamOf(m, 'a')?.id === id || sideTeamOf(m, 'b')?.id === id;
function teamFilter() {
  const id = ui.mTeam || '';
  return `<div class="chips team-filter">${[{ id: '', name: 'All teams' }, ...S.teams].map((t) => `<button class="chip ${t.id === id ? 'on' : ''}" data-ui="mTeam:${t.id}" style="${t.color ? teamVars(t) : ''}">${t.color ? '<span class="swatch"></span> ' : ''}${esc(t.name)}</button>`).join('')}</div>`;
}
// One team's record in a set of matches: "Team Red · 3 played · 2 won · 1 lost · 2 to play".
function teamRecord(list) {
  const t = teamById(ui.mTeam); if (!t) return '';
  const done = list.filter((m) => m.status === 'done');
  const won = done.filter((m) => sideTeamOf(m, m.winner)?.id === t.id).length;
  const drawn = done.filter((m) => m.winner === 'draw').length;
  const left = list.filter((m) => m.status !== 'done').length;
  return `<div class="team-record card" style="${teamVars(t)}"><b>Team ${esc(t.name)}</b>
    <span>${done.length} played</span><span class="tr-w">${won} won</span>${drawn ? `<span>${drawn} drawn</span>` : ''}<span class="tr-l">${done.length - won - drawn} lost</span><span>${left} to play</span></div>`;
}
function fixturesView(sub) {
  const game = gameFromSlug(sub);
  const all = matchesFor(S, game);
  const list = all.filter((m) => playsIn(m, ui.mTeam)).slice().sort(byTime);
  const live = list.filter((m) => m.status === 'live');
  const upcoming = list.filter((m) => m.status === 'scheduled');
  const played = list.filter((m) => m.status === 'done').sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  return `
    ${subnav('fixtures', GAME_TABS(['all', 'All games']), game ? slug(game) : 'all')}
    <div class="page-head">
      <div><div class="kicker">${esc(eventName())}</div><h1>${game ? `${GAME_ICON[game]} ${game} fixtures` : 'Fixtures'}</h1></div>
      <div class="row"><span class="muted">${list.length} match${list.length === 1 ? '' : 'es'} · ${played.length} played</span>
        <button class="btn ghost sm" data-act="projector">⛶ Projector mode</button></div>
    </div>
    ${all.length ? teamFilter() + teamRecord(list) : ''}
    ${list.length ? '' : `<div class="card empty">${all.length ? 'No matches for this team here.' : `${game ? `The ${game} fixtures` : 'Fixtures'} will be published soon.`}</div>`}
    ${practiceMatches(S, game).length ? `<section class="practice-zone"><h2 class="section-title">🧪 Practice matches <span class="muted small">mixed teams · for testing, not counted</span></h2><div class="match-list">${practiceMatches(S, game).slice().sort((a, b) => (a.status === 'live' ? -1 : 0) - (b.status === 'live' ? -1 : 0)).map((m) => matchCard(m)).join('')}</div></section>` : ''}
    ${game && leagueMatches(S, game).length ? `<section class="panel card"><h2>📊 Points table</h2>${standingsTable(game, true)}<a class="small" href="#/results/${slug(game)}">How the table works →</a></section>` : ''}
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
  const recent = matchesFor(S).filter((m) => m.status === 'done' && playsIn(m, ui.mTeam)).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, ui.mTeam ? 99 : 6);
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(eventName())}</div><h1>Results</h1></div>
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
      <h2 class="section-title">${ui.mTeam ? `Team ${esc(teamById(ui.mTeam)?.name)} results` : 'Latest results'}</h2>
      ${teamFilter()}${teamRecord(matchesFor(S).filter((m) => playsIn(m, ui.mTeam)))}
      ${recent.length ? `<div class="match-list">${recent.map((m) => matchCard(m)).join('')}</div>` : '<div class="card empty">No results yet.</div>'}
    </section>`;
}

function gameResults(game) {
  const ms = matchesFor(S, game);
  const o = gameOutcome(S, game);
  const knockouts = ms.filter((m) => m.stage !== 'league' && playsIn(m, ui.mTeam)).sort((a, b) => ['semi', 'third', 'final'].indexOf(a.stage) - ['semi', 'third', 'final'].indexOf(b.stage) || a.no - b.no);
  const leagueDone = leagueMatches(S, game).filter((m) => m.status === 'done' && playsIn(m, ui.mTeam)).sort((a, b) => a.no - b.no);
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(eventName())} · ${FORMATS[S.formats?.[game]]?.label || 'Results'}</div><h1>${GAME_ICON[game]} ${game} results</h1></div>
      <div class="row"><span class="muted">${o.played} of ${o.total} played</span><button class="btn ghost sm" data-act="projector">⛶ Projector mode</button></div>
    </div>
    ${ms.length ? '' : `<div class="card empty">The ${game} fixtures will be published soon.</div>`}
    ${ms.length ? podium(o) : ''}
    ${ms.length ? `<div style="margin-top:18px">${teamFilter()}${teamRecord(ms.filter((m) => playsIn(m, ui.mTeam)))}</div>` : ''}
    ${leagueMatches(S, game).length ? `<section class="panel card" style="margin-top:18px"><h2>📊 Points table</h2>${standingsTable(game)}</section>` : ''}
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
          <div class="ob-kicker">${esc(eventName())} · Overall Champions</div>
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
      <div><div class="kicker">${esc(eventName())}</div><h1>Overall Champions</h1></div>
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
      <div><div class="kicker">${esc(eventName())}</div><h1>How points work</h1></div>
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
  const sections = [['squads', '👥 Squads & forms'], ['fixtures', '📅 Fixtures & results'], ['scoring', '🎯 Scoring & awards'], ['points', '🏅 Points'], ['data', '💾 Data & sound']];
  let body;
  if (ui.adminSection === 'fixtures') body = adminFixtures();
  else if (ui.adminSection === 'scoring') body = adminScoring();
  else if (ui.adminSection === 'points') body = adminPoints();
  else if (ui.adminSection === 'data') body = adminData();
  else if (ui.adminSection === 'squads') {
    const tabs = [['squads', '🔄 Squad changes'], ['forms', '📨 Player forms'], ['players', '👥 All players']];
    const tab = tabs.some(([id]) => id === ui.adminTab) ? ui.adminTab : 'squads';
    body = `<div class="tabs sub" role="tablist">${tabs.map(([id, l]) => `<button role="tab" data-ui="adminTab:${id}" class="${tab === id ? 'active' : ''}">${l}</button>`).join('')}</div>
      ${{ squads: adminSquads, forms: adminForms, players: adminPlayers }[tab]()}`;
  }
  else {
    const tabs = [['auction', '🎙️ Auctioneer'], ['players', '👥 Players'], ['forms', '📨 Player forms'], ['teams', '⚖️ Teams & rules']];
    body = `<div class="tabs sub" role="tablist">${tabs.map(([id, l]) => `<button role="tab" data-ui="adminTab:${id}" class="${ui.adminTab === id ? 'active' : ''}">${l}</button>`).join('')}</div>
      ${{ auction: adminAuction, players: adminPlayers, forms: adminForms, teams: adminTeams }[ui.adminTab]()}`;
  }
  const screen = { squads: '#/auction/teams', auction: '#/auction/live', fixtures: `#/fixtures/${slug(ui.fxGame)}`, scoring: '#/awards', points: '#/points', data: '#/results' }[ui.adminSection];
  return `
    <div class="page-head">
      <div><div class="kicker">Admin console</div><h1>${esc(eventName())}</h1></div>
      <div class="row"><a class="btn sm" href="${screen}" target="_blank" title="Audience-only screen, for a second display">Audience screen ↗</a><button class="btn sm ghost" data-act="logout">Sign out</button></div>
    </div>
    ${store.fallbackReason ? `<div class="notice"><b>Warning:</b> ${esc(store.fallbackReason)}</div>` : ''}
    <div class="tabs main" role="tablist">${sections.map(([id, l]) => `<button role="tab" data-ui="adminSection:${id}" class="${ui.adminSection === id ? 'active' : ''}">${l}</button>`).join('')}</div>
    ${body}`;
}

// ── Admin: squad changes (a player left, a new player joined) ──
function adminSquads() {
  const teams = S.teams.map((t) => {
    const inT = S.players.filter((p) => p.team === t.id && ['sold', 'assigned'].includes(p.status)).sort((a, b) => a.name.localeCompare(b.name));
    const left = S.players.filter((p) => p.team === t.id && p.status === 'left');
    return `<section class="panel card sq-team" style="${teamVars(t)}">
      <h2><span class="swatch"></span> Team ${esc(t.name)} <span class="muted small">${inT.length} players · ${inT.filter((p) => p.gender === 'F').length} women</span></h2>
      <ul class="sq-list">${inT.map((p) => `<li>${avatar(p, 'xs')}<span class="grow">${esc(p.name)}${p.gender === 'F' ? ' ♀' : ''} ${p.late ? '<span class="new-tag">NEW</span>' : ''}${p.role ? ` <span class="muted small">${esc(ROLE_LABEL[p.role] || '')}</span>` : ''}</span><button class="btn sm ghost" data-act="sq-left" data-id="${p.id}">Left the team</button></li>`).join('')}</ul>
      ${left.length ? `<p class="small muted" style="margin:10px 0 0">Left the team: ${left.map((p) => `<b>${esc(p.name)}</b> <button class="btn sm ghost" data-act="sq-rejoin" data-id="${p.id}">Undo</button>`).join(' ')}</p>` : ''}
    </section>`;
  }).join('');
  return `
    <section class="panel card">
      <h2>➕ Add a new player</h2>
      <p class="muted small" style="margin-top:0">For players who join after the auction. They go straight into the team with a <span class="new-tag">NEW</span> badge (no points), and scorers can pick them at once. Send them their player form from <b>📨 Player forms</b> for their photo.</p>
      <form data-form="sq-add" class="grid-4">
        <label class="field">Name<input class="input" name="name" required placeholder="Full name"></label>
        <label class="field">Team<select class="input" name="team" required><option value="">Choose…</option>${S.teams.map((t) => `<option value="${t.id}">Team ${esc(t.name)}</option>`).join('')}</select></label>
        <label class="field">Gender<select class="input" name="gender" required><option value="">Choose…</option><option value="M">Male</option><option value="F">Female</option></select></label>
        <label class="field">&nbsp;<button class="btn gold">Add to the team</button></label>
      </form>
    </section>
    <p class="muted small">A player who <b>left the team</b> drops out of the Teams page and the scorers' pick lists; the matches they already played still count. Use <b>Undo</b> if it was a mistake.</p>
    <div class="sq-grid">${teams}</div>`;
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
        <div class="format-pick">${Object.entries(FORMATS).map(([id, f]) => `
          <label><input type="radio" name="format" value="${id}" ${id === (DEFAULT_FORMAT[game] || 'league_final') ? 'checked' : ''}><span><b>${f.label}</b>${f.help}</span></label>`).join('')}
        </div>
        <label class="field" style="margin-top:12px;max-width:260px">Games per team (chit draw only)<input class="input" type="number" min="1" max="20" name="perTeam" value="5"></label>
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
      ${leagueMatches(S, game).length ? `<section class="panel card"><h2>📊 Points table</h2>${standingsTable(game)}</section>` : ''}`;
  }
  return `
    <section class="panel card official">
      <div class="row" style="justify-content:space-between;align-items:center"><div><h2 style="margin:0">📄 Official fixtures</h2>
      <p class="muted small" style="margin:4px 0 0">From the Sports Rules 2027 documents. Chit draw: <b>A Yellow · B Red · C Purple · D Blue</b>. Chess 6 Jan and Carrom 7 Jan from 6 pm (10 league matches, then 3rd place and Final); Badminton's 12 league matches and Cricket's semi-finals in the documents' order. Games already under way are left alone.</p></div>
      <button class="btn gold" data-act="fx-official">Apply official fixtures</button></div>
    </section>
    ${practicePanel()}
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

// Practice matches: mixed sides (Mix A v Mix B) for trying the scoring. Never counted.
function practicePanel() {
  const all = (S.matches || []).filter(isPractice);
  const on = !S.practiceOff;
  return `<section class="panel card practice-admin">
    <div class="row" style="justify-content:space-between;align-items:center">
      <div><h2 style="margin:0">🧪 Practice matches</h2>
      <p class="muted small" style="margin:4px 0 0">Mix A v Mix B: pick players from any team. Never counts in tables, stats, awards or the women rule. ${on ? 'Shown to scorers and viewers.' : '<b>Hidden</b> from scorers and viewers.'}</p></div>
      <div class="row">
        <select class="input" id="px-game" style="width:auto">${GAMES.map((g) => `<option value="${g}">${GAME_ICON[g]} ${g}</option>`).join('')}</select>
        <button class="btn gold" data-act="px-add">+ Practice match</button>
        <button class="btn teal" data-act="px-add-all" title="One practice match each for Chess, Carrom, Badminton and Cricket">+ One of each sport</button>
        ${all.length ? `<button class="btn" data-act="px-toggle">${on ? '🙈 Hide practice' : '👁 Show practice'}</button><button class="btn danger" data-act="px-clear">Delete all practice</button>` : ''}
      </div>
    </div>
    ${all.length ? `<div class="match-list" style="margin-top:12px">${all.map((m) => matchCard(m, true)).join('')}</div>` : ''}
  </section>`;
}

function adminMatchButtons(m) {
  const ready = sideTeam(S, m, 'a') && sideTeam(S, m, 'b');
  const b = (act, label, cls = '', dis = false) => `<button class="btn sm ${cls}" data-act="${act}" data-id="${m.id}" ${dis ? 'disabled' : ''}>${label}</button>`;
  const btns = {
    scheduled: [b('fx-start', '▶ Start', 'teal', !ready), b('fx-result', 'Enter result', 'gold', !ready), b('fx-edit', 'Edit'), b('fx-delete', 'Delete', 'danger')],
    live: [`<a class="btn sm gold" href="#/score/${m.id}">🎯 Score live</a>`, b('fx-result', '🏁 Enter result'), b('fx-unstart', 'Back to upcoming', 'ghost'), b('fx-edit', 'Edit')],
    done: [b('fx-result', 'Edit result'), b('fx-clear', 'Clear result', 'ghost'), b('fx-edit', 'Edit')],
  }[m.status];
  if (m.status !== 'scheduled' || m.sheet) btns.push(b('sc-reset', '⟲ Reset match', 'ghost'));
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
  // only for squads filled in the auction itself, not for squad changes afterwards
  if (done.length && S.auction?.status === 'live') setTimeout(() => celebrate(done[0]), document.querySelector('#sold-flash') ? 2800 : 400);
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
      <h3 class="voice-head">🏏 Match commentary (English &amp; ಕನ್ನಡ)</h3>
      <p class="muted" style="margin-top:0">Stadium sounds: an IPL-style anthem riff for every six, a funny sound for every dot ball, a siren for no-balls, an "oops" for wides, and fanfare, dhol, chants or DJ horn for fours and wickets, and a voice calling them out with a different line each time, plus streaks, over summaries, the last-over equation, milestones, kick-offs, results and badminton game points. For <b>this screen only</b>; scorers' phones play the sounds but never the voice.</p>
      <div class="row" style="margin-bottom:10px">
        <label class="field" style="flex-direction:row;align-items:center;gap:10px">Commentary voice
          <select class="input" id="cr-lang" style="width:auto">${[['mix', 'Mix: mostly English, some ಕನ್ನಡ'], ['en', 'English only'], ['kn', 'ಕನ್ನಡ only'], ['off', 'Off (sounds only)']].map(([v, l]) => `<option value="${v}" ${sfx.crLang === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </label>
      </div>
      <p class="voice-ok">✓ Commentary is pre-recorded with natural voices (Prabhat in English, Gagan in ಕನ್ನಡ), the same on every phone and laptop.</p>
      <div class="row" style="margin-bottom:16px">
        <button class="btn sm" data-act="preview-cr" data-k="four">🏏 Four</button>
        <button class="btn sm" data-act="preview-cr" data-k="six">🏏 Six</button>
        <button class="btn sm" data-act="preview-cr" data-k="wicket">🏏 Wicket</button>
        <button class="btn sm" data-act="preview-cr" data-k="dot">🏏 Dot ball</button>
        <button class="btn sm" data-act="preview-cr" data-k="wide">🏏 Wide</button>
        <button class="btn sm" data-act="preview-cr" data-k="noball">🏏 No ball</button>
        <button class="btn sm" data-act="preview-cr" data-k="freehit">🏏 Free hit</button>
        <button class="btn sm" data-act="preview-cr" data-k="milestone">🏏 Fifty</button>
        <button class="btn sm" data-act="preview-cr" data-k="streak">🏏 Three dots</button>
        <button class="btn sm" data-act="preview-cr" data-k="walkin">🏏 New batter</button>
        <button class="btn sm" data-act="preview-cr" data-k="tension">🏏 Last over</button>
        <span class="muted small">Press again: a different sound and line each time.</span>
      </div>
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

// ── Live scoring: shared pieces ────────────────────
const pname = (id) => playerById(id)?.name || 'Unknown player';
const fem = (id) => (playerById(id)?.gender === 'F' ? ' <span class="fem" title="Woman">♀</span>' : '');
const sideTeamOf = (m, side) => teamById(m[side] || sideTeam(S, m, side));
const sidePlayers = (m, side) => (m.sheet?.setup?.[side] || []).map((id) => `${esc(pname(id))}${fem(id)}`).join(' &amp; ');
const evCount = (m) => m.sheet?.ev?.length || 0;
const sideName = (m) => (side) => `Team ${teamById(m[side])?.name || ''}`;

// One scorer action: shows at once, then confirmed by the server.
async function scoreAct(body, okMsg) {
  try {
    const msg = await store.score(body);
    if (okMsg !== false && (okMsg || msg)) toast(okMsg || msg);
    return true;
  } catch (e) {
    toast(e.message || String(e), 'error');
    sfx.play('error');
    return false;
  }
}
const tap = (m, ev) => scoreAct({ matchId: m.id, op: 'ev', n: evCount(m), ev }, false);

// Under a match card: live score, who is playing, a link to the full scorecard.
function matchExtra(m) {
  if (!m.sheet?.setup) return m.status === 'done' && m.mom ? `<div class="mmom">⭐ Player of the match: <b>${esc(pname(m.mom))}</b></div>` : '';
  const players = m.game !== 'Cricket' ? `<div class="mplayers"><span>${sidePlayers(m, 'a')}</span><span class="muted">vs</span><span>${sidePlayers(m, 'b')}</span></div>` : '';
  return `${players}
    ${m.status === 'live' ? `<div class="mlive"><span class="pulse"></span> ${esc(liveLine(m, sideName(m)))}</div>` : ''}
    ${m.mom ? `<div class="mmom">⭐ Player of the match: <b>${esc(pname(m.mom))}</b></div>` : ''}
    <a class="mlink" href="#/match/${m.id}">📋 ${m.game === 'Cricket' ? 'Full scorecard' : 'Match details'} →</a>`;
}

// ── Match centre: the public scorecard ─────────────
const courtOf = (m) => (m?.sheet?.setup?.court ? `Court ${m.sheet.setup.court}` : '');
function matchView(id) {
  const m = matchById(id);
  if (!m) return '<div class="card empty">Match not found. <a href="#/fixtures">See all fixtures →</a></div>';
  const A = sideTeamOf(m, 'a'), B = sideTeamOf(m, 'b');
  const sm = m.sheet?.setup ? summary(m) : null;
  const score = (side) => (m.status === 'done' ? (side === 'a' ? m.scoreA : m.scoreB) : sm ? (side === 'a' ? sm.scoreA : sm.scoreB) : '');
  const won = (side) => m.status === 'done' && m.winner === side;
  const sideBox = (side, t) => `
    <div class="mc-side ${won(side) ? 'won' : ''}" style="${t ? teamVars(t) : ''}">
      <div class="mc-team">${t ? `<span class="swatch"></span><b>Team ${esc(t.name)}</b>` : `<span class="tbd">${esc(sourceLabel(S, m[`${side}From`]))}</span>`}${won(side) ? ' 🏆' : ''}</div>
      ${m.game !== 'Cricket' && m.sheet?.setup ? `<div class="mc-pl">${sidePlayers(m, side)}</div>` : ''}
      <div class="mc-score">${esc(score(side) || (m.status === 'scheduled' ? '' : '–'))}</div>
    </div>`;
  const status = m.status === 'live' ? `<span class="mstatus live"><span class="pulse"></span> Live</span>`
    : m.status === 'done' ? '<span class="mstatus done">✓ Result</span>' : '<span class="mstatus">Upcoming</span>';
  const line = m.status === 'done'
    ? (m.winner !== 'draw' && /^won /.test(m.note || '') ? `Team ${esc(teamById(m[m.winner])?.name)} ${esc(m.note)}` : `${m.winner === 'draw' ? 'Match drawn' : `Team ${esc(teamById(m[m.winner])?.name)} won`}${m.note ? ` · ${esc(m.note)}` : ''}`)
    : m.status === 'live' && m.sheet?.setup ? esc(liveLine(m, sideName(m))) : m.status === 'live' ? 'Getting ready…' : `${m.date ? esc(fmtDate(m.date)) : 'Date to be announced'}${m.time ? ` · ${fmtTime(m.time)}` : ''}`;
  let body = '';
  if (m.sheet?.setup) {
    if (m.game === 'Cricket') body = cricketTabs(m);
    else if (m.game === 'Badminton') body = badmintonDetail(m);
    else if (m.game === 'Carrom') body = carromDetail(m);
  } else if (m.status !== 'done') body = '<div class="card empty">The score will appear here once the match starts.</div>';
  return `
    <div class="page-head">
      <div><div class="kicker"><a href="#/fixtures/${slug(m.game)}">${GAME_ICON[m.game]} ${esc(m.game)}</a> · ${esc(matchTitle(m))}</div><h1>${A ? esc(A.name) : '?'} vs ${B ? esc(B.name) : '?'}</h1></div>
      <div class="row">${courtOf(m) ? `<span class="court-chip">🏸 ${courtOf(m)}</span>` : ''}${m.venue ? `<span class="muted">📍 ${esc(m.venue)}</span>` : ''}<button class="btn ghost sm" data-act="projector">⛶ Projector mode</button></div>
    </div>
    <section class="mc-head card ${m.status}">
      <div class="mc-top">${status}<span class="muted small">${m.date ? esc(fmtDate(m.date)) : ''}${m.time ? ` · ${fmtTime(m.time)}` : ''}</span></div>
      <div class="mc-teams">${sideBox('a', A)}<span class="vs">vs</span>${sideBox('b', B)}</div>
      <div class="mc-line">${line}</div>
      ${m.mom ? `<div class="mc-mom">${avatar(playerById(m.mom), 'sm')}⭐ Player of the match: <b>${esc(pname(m.mom))}</b></div>` : ''}
      ${m.status === 'done' && m.winner ? `<div class="row share-row"><button class="btn sm gold" data-act="share-card" data-kind="result" data-id="${m.id}">📤 Share result card</button>${m.mom ? `<button class="btn sm" data-act="share-card" data-kind="mom" data-id="${m.id}">📤 Player of the match card</button>` : ''}</div>` : ''}
    </section>
    ${body}`;
}

function cricketScorecard(m) {
  const c = cricket(m);
  const live = m.status === 'live';
  const cards = c.inns.map((inn, i) => {
    const t = teamById(m[inn.side]);
    const started = inn.bat.length || inn.balls || inn.runs;
    if (!started) return i === 1 && c.inns[0].closed && live ? `<section class="card panel"><h2>Team ${esc(t?.name)} innings</h2><p class="muted" style="margin:0">Target <b>${c.inns[0].runs + 1}</b> from ${(c.setup.overs || 6) * 6} balls.</p></section>` : '';
    const now = live && c.i === i && !inn.closed;
    const bat = inn.bat.map((b) => {
      const atCrease = now && [inn.s, inn.n].includes(b.id);
      return `<tr class="${atCrease ? 'crease' : ''}"><td><span class="who">${avatar(playerById(b.id), 'xs')}<span><b>${esc(pname(b.id))}</b>${fem(b.id)}${now && inn.s === b.id ? ' <span class="strike" title="On strike">*</span>' : ''}<div class="muted small">${esc(howOut(b, pname))}</div></span></span></td>
        <td class="num"><b>${b.r}</b></td><td class="num">${b.b}</td><td class="num">${b.f4}</td><td class="num">${b.f6}</td><td class="num">${b.b ? (b.r * 100 / b.b).toFixed(0) : '–'}</td></tr>`;
    }).join('');
    const yet = (c.setup[inn.side] || []).filter((id) => !inn.bat.some((b) => b.id === id));
    const bowl = inn.bowl.filter((b) => b.balls || b.r || b.wd || b.nb).map((b) => `<tr class="${now && inn.bowler === b.id ? 'crease' : ''}"><td><span class="who">${avatar(playerById(b.id), 'xs')}<span><b>${esc(pname(b.id))}</b>${fem(b.id)}</span></span></td><td class="num">${oversText(b.balls)}</td><td class="num">${b.m}</td><td class="num">${b.r}</td><td class="num"><b>${b.w}</b></td><td class="num">${b.balls ? (b.r * 6 / b.balls).toFixed(2) : '–'}</td><td class="num muted">${b.wd}</td><td class="num muted">${b.nb}</td></tr>`).join('');
    const overs = [...inn.overs.map((o) => ({ ...o, done: true })), ...(inn.over.length ? [{ bowler: inn.bowler, balls: inn.over, done: false }] : [])];
    return `
      <section class="card panel cr-inn">
        <div class="row" style="justify-content:space-between"><h2 style="margin:0">${t ? `<span class="swatch" style="${teamVars(t)}"></span> ` : ''}Team ${esc(t?.name)} innings</h2>
          <div class="cr-total"><b>${inn.runs}/${inn.wkts}</b> <span class="muted">(${oversText(inn.balls)} ov · RR ${runRate(inn.runs, inn.balls)})</span></div></div>
        ${inn.target ? `<p class="muted small" style="margin:6px 0 0">Target ${inn.target}${now ? ` · need <b>${Math.max(0, inn.target - inn.runs)}</b> off <b>${(c.setup.overs || 6) * 6 - inn.balls}</b> balls (RRR ${runRate(Math.max(0, inn.target - inn.runs), (c.setup.overs || 6) * 6 - inn.balls)})` : ''}</p>` : ''}
        <div class="table-wrap"><table class="tbl sc">
          <thead><tr><th>Batter</th><th class="num">R</th><th class="num">B</th><th class="num">4s</th><th class="num">6s</th><th class="num">SR</th></tr></thead>
          <tbody>${bat}</tbody>
        </table></div>
        <p class="small cr-extras">Extras <b>${extrasTotal(inn)}</b> <span class="muted">(wd ${inn.ext.wd}, nb ${inn.ext.nb}, b ${inn.ext.b}, lb ${inn.ext.lb})</span> · Total <b>${inn.runs}/${inn.wkts}</b> in ${oversText(inn.balls)} overs${now && inn.part.r + inn.part.b ? ` · Partnership ${inn.part.r} (${inn.part.b})` : ''}</p>
        ${yet.length && !inn.closed ? `<p class="small muted">Yet to bat: ${yet.map((id) => esc(pname(id))).join(', ')}</p>` : ''}
        ${inn.fow.length ? `<p class="small"><b>Fall of wickets:</b> ${inn.fow.map((f) => `${f.runs}-${f.w} (${esc(pname(f.id))}, ${f.ov} ov)`).join(' · ')}</p>` : ''}
        ${bowl ? `<div class="table-wrap"><table class="tbl sc">
          <thead><tr><th>Bowler</th><th class="num">O</th><th class="num">M</th><th class="num">R</th><th class="num">W</th><th class="num">Econ</th><th class="num">Wd</th><th class="num">Nb</th></tr></thead>
          <tbody>${bowl}</tbody></table></div>` : ''}
        ${overs.length ? `<details class="overs" ${now ? 'open' : ''}><summary>Over by over</summary><ol>${overs.map((o, k) => `<li><span class="muted">Over ${k + 1} · ${esc(pname(o.bowler))}</span> ${o.balls.map(ballChip).join('')}${o.done ? ` <b class="muted">= ${o.runs}</b>` : ''}</li>`).join('')}</ol></details>` : ''}
      </section>`;
  }).join('');
  const toss = c.setup.toss ? `<p class="muted small">Toss: Team ${esc(teamById(m[c.setup.toss])?.name)} won and chose to ${c.setup.toss === c.setup.bat ? 'bat' : 'bowl'} · ${c.setup.overs} overs a side</p>` : '';
  return `${toss}${cards}`;
}
const ballChip = (b) => {
  const cls = /W/.test(b) ? 'w' : /^6$/.test(b) ? 'six' : /^4$/.test(b) ? 'four' : /wd|nb|b|lb/.test(b) ? 'x' : b === '0' ? 'dot' : '';
  return `<span class="ball ${cls}">${b === '0' ? '•' : esc(b)}</span>`;
};

function badmintonDetail(m) {
  const r = rally(m);
  const rows = r.gs.filter((g, i) => g.a || g.b || i === 0).map((g, i) => `<tr><td>Game ${i + 1}${r.games > 1 ? '' : ''}</td><td class="num ${g.w === 'a' ? 'win' : ''}">${g.a}</td><td class="num ${g.w === 'b' ? 'win' : ''}">${g.b}</td></tr>`).join('');
  const A = teamById(m.a), B = teamById(m.b);
  return `<section class="card panel">
    <h2>${r.games > 1 ? `Best of ${r.games} games to ${r.to}` : `One game to ${r.to}`}</h2>
    <div class="table-wrap"><table class="tbl sc"><thead><tr><th></th><th class="num">${esc(A?.name)}</th><th class="num">${esc(B?.name)}</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${m.status === 'live' && !r.done ? `<p class="small muted">🏸 Serving: Team ${esc((r.server === 'a' ? A : B)?.name)}${r.point ? ` · <b>${r.point.match ? 'Match' : 'Game'} point</b> Team ${esc(teamById(m[r.point.side])?.name)}` : ''}</p>` : ''}
  </section>`;
}

function carromDetail(m) {
  const c = carrom(m);
  const A = teamById(m.a), B = teamById(m.b);
  return `<section class="card panel">
    <h2>${c.to ? `First to ${c.to} points` : '15-minute match: the higher score wins'}</h2>
    ${c.boards.length ? `<div class="table-wrap"><table class="tbl sc"><thead><tr><th>Board</th><th>Won by</th><th class="num">${esc(A?.name)}</th><th class="num">${esc(B?.name)}</th><th class="num">Total</th></tr></thead>
      <tbody>${c.boards.map((b, i) => `<tr><td>${i + 1}</td><td>${b.w ? teamBadge(teamById(m[b.w])) : '<span class="muted">level</span>'}${b.q ? ` <span title="Queen covered by Team ${esc(teamById(m[b.q === true ? b.w : b.q])?.name)}">👑</span>` : ''}</td><td class="num ${b.w === 'a' ? 'win' : ''}">+${b.pa}</td><td class="num ${b.w === 'b' ? 'win' : ''}">+${b.pb}</td><td class="num">${b.a}–${b.b}</td></tr>`).join('')}</tbody></table></div>`
      : c.cur ? '' : '<p class="muted" style="margin:0">No boards played yet.</p>'}
    ${c.cur ? `<p class="coin-live">🎯 Board ${c.boards.length + 1} in play: <b>${esc(A?.name)} ${c.cur.pa}</b> – <b>${c.cur.pb} ${esc(B?.name)}</b> <span class="coin-trail-inline">${c.cur.coins.filter((x) => !x.pend).map((x) => (x.t === 'foul' ? '❌' : x.t === 'qback' ? '↩👑' : x.c === 'w' ? '⚪' : x.c === 'k' ? '⚫' : '👑')).join('')}</span></p>` : ''}
    ${(() => {
      const coins = carromCoins(m);
      const ids = [...(m.sheet?.setup?.a || []), ...(m.sheet?.setup?.b || [])].filter((id) => coins[id]);
      return ids.length ? `<h3 class="mini-head" style="margin-top:14px">Coins by player</h3><div class="table-wrap"><table class="tbl sc"><thead><tr><th>Player</th><th class="num">⚪</th><th class="num">⚫</th><th class="num">👑</th><th class="num">❌</th><th class="num">Points</th></tr></thead>
        <tbody>${ids.sort((x, y) => coins[y].pts - coins[x].pts).map((id) => `<tr><td>${esc(pname(id))}${fem(id)}</td><td class="num">${coins[id].w}</td><td class="num">${coins[id].k}</td><td class="num">${coins[id].q}</td><td class="num">${coins[id].f}</td><td class="num"><b>${coins[id].pts}</b></td></tr>`).join('')}</tbody></table></div>` : '';
    })()}
  </section>`;
}

// ── Awards & stats ─────────────────────────────────
const rowsOf = (map) => [...map.values()];
function leaders(title, icon, list, cols, empty) {
  return `<section class="card panel award">
    <h2>${icon} ${title}</h2>
    ${list.length ? `<div class="table-wrap"><table class="tbl sc"><thead><tr><th>#</th>${cols.map((c) => `<th class="${c.num ? 'num' : ''}">${c.h}</th>`).join('')}</tr></thead>
      <tbody>${list.map((x, i) => `<tr class="${i === 0 ? 'top' : ''}"><td>${i === 0 ? '🏅' : i + 1}</td>${cols.map((c) => `<td class="${c.num ? 'num' : ''}">${c.v(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : `<p class="muted" style="margin:0">${empty}</p>`}
  </section>`;
}
const whoCell = (id) => { const p = playerById(id); const t = teamById(p?.team); return `<span class="who">${avatar(p, 'xs')}<span><b>${esc(p?.name)}</b>${fem(id)}${t ? `<br><span class="muted small">Team ${esc(t.name)}</span>` : ''}</span></span>`; };
const pairCell = (pr) => `<span class="who"><span><b>${pr.ids.map((id) => esc(pname(id))).join(' &amp; ')}</b><br><span class="muted small">Team ${esc(teamById(pr.team)?.name)}</span></span></span>`;

function awardsView() {
  const { players, pairs } = playerStats(S);
  const all = rowsOf(players);
  const cr = all.filter((x) => x.cr.inn || x.cr.bb);
  const orange = cr.filter((x) => x.cr.r > 0).sort((a, b) => b.cr.r - a.cr.r || a.cr.b - b.cr.b).slice(0, 5);
  const purple = cr.filter((x) => x.cr.wk > 0).sort((a, b) => b.cr.wk - a.cr.wk || (a.cr.rc / a.cr.bb) - (b.cr.rc / b.cr.bb)).slice(0, 5);
  const series = cr.filter((x) => x.cr.impact > 0).sort((a, b) => b.cr.impact - a.cr.impact || b.cr.mom - a.cr.mom).slice(0, 5);
  const sixes = cr.filter((x) => x.cr.f6 > 0).sort((a, b) => b.cr.f6 - a.cr.f6).slice(0, 3);
  const fielders = cr.filter((x) => x.cr.ct + x.cr.st + x.cr.ro > 0).sort((a, b) => (b.cr.ct + b.cr.st + b.cr.ro) - (a.cr.ct + a.cr.st + a.cr.ro)).slice(0, 3);
  const hs = cr.filter((x) => x.cr.hs > 0).sort((a, b) => b.cr.hs - a.cr.hs || Number(b.cr.hsNo) - Number(a.cr.hsNo))[0];
  const bb = cr.filter((x) => x.cr.best?.w).sort((a, b) => b.cr.best.w - a.cr.best.w || a.cr.best.r - b.cr.best.r)[0];
  const moms = matchesFor(S, 'Cricket').filter((m) => m.mom).sort(byTime);
  const chessTop = all.filter((x) => x.chess.p).sort((a, b) => b.chess.pts - a.chess.pts || b.chess.w - a.chess.w || a.chess.p - b.chess.p).slice(0, 5);
  const duo = rowsOf(pairs.Carrom).sort((a, b) => b.w - a.w || (b.pf - b.pa) - (a.pf - a.pa)).slice(0, 3);
  const badPairs = rowsOf(pairs.Badminton).sort((a, b) => b.w - a.w || (b.pf - b.pa) - (a.pf - a.pa)).slice(0, 3);
  const badTop = all.filter((x) => x.bad.p).sort((a, b) => b.bad.w - a.bad.w || (b.bad.pf - b.bad.pa) - (a.bad.pf - a.bad.pa)).slice(0, 5);
  const mvp = all.filter((x) => x.mvp > 0).sort((a, b) => b.mvp - a.mvp).slice(0, 10);
  const women = all.filter((x) => x.gender === 'F' && x.mvp > 0).sort((a, b) => b.mvp - a.mvp).slice(0, 3);
  const committee = (S.awards || []).slice().sort((a, b) => a.t - b.t);
  const sr = (x) => (x.cr.b ? (x.cr.r * 100 / x.cr.b).toFixed(0) : '–');
  const econ = (x) => (x.cr.bb ? (x.cr.rc * 6 / x.cr.bb).toFixed(2) : '–');
  const P = MVP_POINTS;
  const highlight = (label, icon, x, text) => `<div class="hl card">${icon}<div><div class="muted small">${label}</div>${x ? `<b>${esc(pname(x.id))}</b>${fem(x.id)} <span class="muted small">Team ${esc(teamById(x.team)?.name)}</span><div class="hl-val">${text}</div>` : '<span class="muted">To be decided</span>'}</div></div>`;
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(eventName())}</div><h1>🎖️ Awards &amp; stats</h1></div>
      <div class="row"><button class="btn ghost sm" data-act="projector">⛶ Projector mode</button></div>
    </div>
    <div class="row share-row" style="margin:-6px 0 14px"><span class="muted small">📤 Share on WhatsApp:</span><button class="btn sm" data-act="share-card" data-kind="orange">Orange Cap card</button><button class="btn sm" data-act="share-card" data-kind="purple">Purple Cap card</button><button class="btn sm" data-act="share-card" data-kind="mvp">MVP card</button>
    </div>
    ${committee.length ? `<section class="card panel"><h2>🏆 Special awards</h2><ul class="award-list">${committee.map((a) => `<li><span class="aw-title">${esc(a.title)}</span><span>${a.player ? `${whoCell(a.player)}` : teamBadge(teamById(a.team))}</span>${a.note ? `<span class="muted small">${esc(a.note)}</span>` : ''}</li>`).join('')}</ul></section>` : ''}
    <h2 class="section-title">⭐ MPL27</h2>
    <div class="aw-grid">
      ${leaders('MPL27 MVP', '⭐', mvp, [{ h: 'Player', v: (x) => whoCell(x.id) }, { h: 'Sports', v: (x) => x.played.map((g) => GAME_ICON[g]).join(' ') }, { h: 'Points', num: true, v: (x) => `<b>${x.mvp}</b>` }], 'The most valuable player across all four games appears here.')}
      ${leaders('Best Female Player', '👑', women, [{ h: 'Player', v: (x) => whoCell(x.id) }, { h: 'Sports', v: (x) => x.played.map((g) => GAME_ICON[g]).join(' ') }, { h: 'Points', num: true, v: (x) => `<b>${x.mvp}</b>` }], 'Appears once women have played.')}
    </div>
    <h2 class="section-title">🏏 Cricket</h2>
    <div class="hl-grid">
      ${highlight('Player of the series', '🌟', series[0], series[0] ? `${series[0].cr.r} runs · ${series[0].cr.wk} wkts · ${series[0].cr.ct + series[0].cr.st + series[0].cr.ro} catches/run-outs` : '')}
      ${highlight('Highest score', '💯', hs, hs ? `${hs.cr.hs}${hs.cr.hsNo ? '*' : ''} runs` : '')}
      ${highlight('Best bowling', '🎯', bb, bb ? `${bb.cr.best.w}/${bb.cr.best.r}` : '')}
      ${highlight('Most sixes', '💥', sixes[0], sixes[0] ? `${sixes[0].cr.f6} sixes` : '')}
      ${highlight('Best fielder', '🧤', fielders[0], fielders[0] ? `${fielders[0].cr.ct} catches · ${fielders[0].cr.st} stumpings · ${fielders[0].cr.ro} run-outs` : '')}
    </div>
    <div class="aw-grid">
      ${leaders('Orange Cap · most runs', '<span class="cap orange"></span>', orange, [{ h: 'Player', v: (x) => whoCell(x.id) }, { h: 'Runs', num: true, v: (x) => `<b>${x.cr.r}</b>` }, { h: 'Inns', num: true, v: (x) => x.cr.inn }, { h: 'HS', num: true, v: (x) => `${x.cr.hs}${x.cr.hsNo ? '*' : ''}` }, { h: 'SR', num: true, v: sr }], 'Runs appear here as soon as cricket starts.')}
      ${leaders('Purple Cap · most wickets', '<span class="cap purple"></span>', purple, [{ h: 'Player', v: (x) => whoCell(x.id) }, { h: 'Wkts', num: true, v: (x) => `<b>${x.cr.wk}</b>` }, { h: 'Overs', num: true, v: (x) => oversText(x.cr.bb) }, { h: 'Econ', num: true, v: econ }, { h: 'Best', num: true, v: (x) => (x.cr.best ? `${x.cr.best.w}/${x.cr.best.r}` : '–') }], 'Wickets appear here as soon as cricket starts.')}
    </div>
    ${moms.length ? `<section class="card panel"><h2>🏅 Players of the match</h2><ul class="award-list">${moms.map((m) => `<li><span class="aw-title">${esc(m.label)}</span>${whoCell(m.mom)}<a class="small" href="#/match/${m.id}">Scorecard →</a></li>`).join('')}</ul></section>` : ''}
    <h2 class="section-title">🏸 Badminton</h2>
    <div class="aw-grid">
      ${leaders('Best pair', '🤝', badPairs, [{ h: 'Pair', v: pairCell }, { h: 'W–L', num: true, v: (x) => `<b>${x.w}</b>–${x.l}` }, { h: '+/−', num: true, v: (x) => `${x.pf - x.pa > 0 ? '+' : ''}${x.pf - x.pa}` }], 'Doubles pairs appear after their first result.')}
      ${leaders('Player of the tournament', '🏸', badTop, [{ h: 'Player', v: (x) => whoCell(x.id) }, { h: 'W–L', num: true, v: (x) => `<b>${x.bad.w}</b>–${x.bad.l}` }, { h: '+/−', num: true, v: (x) => `${x.bad.pf - x.bad.pa > 0 ? '+' : ''}${x.bad.pf - x.bad.pa}` }], 'Appears after the first badminton result.')}
    </div>
    <h2 class="section-title">♞ Chess &amp; ◎ Carrom</h2>
    <div class="aw-grid">
      ${leaders('Grandmaster of MCA', '♞', chessTop, [{ h: 'Player', v: (x) => whoCell(x.id) }, { h: 'Points', num: true, v: (x) => `<b>${String(x.chess.pts).replace('.5', '½')}</b>` }, { h: 'W-D-L', num: true, v: (x) => `${x.chess.w}-${x.chess.d}-${x.chess.l}` }], 'Appears after the first chess result.')}
      ${leaders('Best carrom duo', '◎', duo, [{ h: 'Pair', v: pairCell }, { h: 'W–L', num: true, v: (x) => `<b>${x.w}</b>–${x.l}` }, { h: 'Points', num: true, v: (x) => `${x.pf}–${x.pa}` }], 'Appears after the first carrom result.')}
    </div>
    <details class="card panel how"><summary><b>How the awards are worked out</b></summary>
      <ul class="small">
        <li><b>MPL27 MVP</b>: ${P.win} points for every chess, carrom or badminton win (${P.draw} for a draw), and in cricket 1 point per ${P.perRuns} runs, ${P.wicket} per wicket, ${P.field} per catch, stumping or run-out and ${P.mom} for Player of the match. <b>Best Female Player</b> uses the same points.</li>
        <li><b>Orange Cap</b>: most runs (fewer balls faced breaks a tie). <b>Purple Cap</b>: most wickets (better economy breaks a tie).</li>
        <li><b>Player of the series</b> and the suggested <b>Player of the match</b>: 1 point per run, 20 per wicket, 10 per catch, stumping or run-out. The umpires confirm the Player of the match.</li>
        <li><b>Best pair / duo</b>: most wins, then the points difference. <b>Grandmaster</b>: 1 point a win, ½ a draw.</li>
        <li>Special awards (Fair Play, Best Catch, Best Cheering…) are chosen by the Sports Committee.</li>
      </ul>
    </details>`;
}

// ── Scorer's console (phones) ──────────────────────
function scoreView(sub) {
  const admin = store.isAdmin();
  const me = store.scorer();
  if (!admin && !me) {
    return `<form class="card panel narrow" data-form="sc-login" style="max-width:420px;margin:30px auto">
      <h1 style="font-size:26px">🎯 Scorer sign-in</h1>
      <p class="muted">Enter the scorer PIN the MPL27 team gave you.</p>
      <label class="field">PIN<input class="input pin" name="pin" inputmode="numeric" autocomplete="one-time-code" pattern="\\d{4,8}" maxlength="8" required autofocus></label>
      <div class="row" style="margin-top:14px"><button class="btn gold lg" style="flex:1">Sign in</button></div>
    </form>`;
  }
  const game = admin ? 'All' : me.game;
  const who = admin ? 'Admin' : `${game === 'All' ? 'All games' : `${GAME_ICON[game]} ${game}`} scorer`;
  const head = `<div class="page-head sc-headbar">
      <div><div class="kicker">🎯 Scoring · ${esc(who)}</div><h1>${sub ? '' : 'Matches to score'}</h1></div>
      <div class="row">${sub ? '<a class="btn sm ghost" href="#/score">← All matches</a>' : ''}${!admin ? '<button class="btn sm ghost" data-act="sc-logout">Sign out</button>' : SCORER_APP && !sub ? '<button class="btn sm ghost" data-act="logout" title="Sign out of Admin on this phone, then sign in with a scorer PIN">Sign out of Admin</button>' : ''}</div>
    </div>`;
  if (sub) {
    const m = matchById(sub);
    if (!m) return `${head}<div class="card empty">Match not found.</div>`;
    if (game !== 'All' && m.game !== game) return `${head}<div class="card empty">Your PIN is for ${esc(game)} only.</div>`;
    return head + scoreConsole(m, admin);
  }
  const games = game === 'All' ? GAMES : [game];
  const g = games.includes(ui.scGame) ? ui.scGame : games[0];
  const list = matchesFor(S, g).slice().sort(byTime);
  const practice = practiceMatches(S, g);
  const ready = (m) => sideTeam(S, m, 'a') && sideTeam(S, m, 'b');
  const row = (m) => {
    const A = sideTeamOf(m, 'a'), B = sideTeamOf(m, 'b');
    const side = (t, s) => (t ? teamBadge(t) : `<span class="muted small">${esc(sourceLabel(S, m[`${s}From`]))}</span>`);
    const btn = m.status === 'live' ? `<a class="btn gold" href="#/score/${m.id}">🎯 Score${courtOf(m) ? ` · ${courtOf(m)}` : ''}</a>`
      : m.status === 'scheduled' ? (ready(m) ? `<button class="btn teal" data-act="sc-start" data-id="${m.id}">▶ Start</button>` : '<span class="muted small">Waiting for teams</span>')
        : `<a class="btn sm ghost" href="#/score/${m.id}">View</a>`;
    return `<li class="sc-row ${m.status}"><div><div class="small muted">${esc(matchTitle(m))}${m.time ? ` · ${fmtTime(m.time)}` : ''}</div>
      <div class="sc-teams">${side(A, 'a')}<span class="vs">vs</span>${side(B, 'b')}</div>
      ${m.status === 'live' && m.sheet?.setup ? `<div class="small"><span class="pulse"></span> ${esc(liveLine(m, sideName(m)))}</div>` : ''}
      ${m.status === 'done' ? `<div class="small muted">${m.winner === 'draw' ? 'Drawn' : `${esc(teamById(m[m.winner])?.name)} won`} ${esc(m.scoreA)}–${esc(m.scoreB)}</div>` : ''}</div>${btn}</li>`;
  };
  const live = list.filter((m) => m.status === 'live'), next = list.filter((m) => m.status === 'scheduled'), done = list.filter((m) => m.status === 'done').reverse();
  return `${head}
    ${games.length > 1 ? `<div class="tabs sub" role="tablist">${games.map((x) => `<button role="tab" data-ui="scGame:${x}" class="${x === g ? 'active' : ''}">${GAME_ICON[x]} ${x}${matchesFor(S, x).some((m) => m.status === 'live') ? ' <span class="pulse"></span>' : ''}</button>`).join('')}</div>` : ''}
    ${practice.length ? `<h2 class="section-title">🧪 Practice <span class="muted small">mixed teams · not counted</span></h2><ul class="sc-list practice">${practice.map(row).join('')}</ul>` : ''}
    ${womenPanel(g)}
    ${!list.length ? `<div class="card empty">The ${esc(g)} fixtures have not been created yet.</div>` : ''}
    ${live.length ? `<h2 class="section-title"><span class="pulse"></span> Live</h2><ul class="sc-list">${live.map(row).join('')}</ul>` : ''}
    ${next.length ? `<h2 class="section-title">Upcoming</h2><ul class="sc-list">${next.map(row).join('')}</ul>` : ''}
    ${done.length ? `<h2 class="section-title">Played</h2><ul class="sc-list">${done.map(row).join('')}</ul>` : ''}`;
}

// Rule 17: every sport needs a woman from each team.
function womenPanel(game) {
  if (!matchesFor(S, game).some((m) => m.sheet?.setup)) return '';
  const w = womenCheck(S, game);
  return `<div class="women card"><b>♀ Women played in ${esc(game)}:</b> ${S.teams.map((t) => `<span class="${w[t.id]?.length ? 'ok' : 'warn'}" style="${teamVars(t)}"><span class="swatch"></span>${esc(t.name)} ${w[t.id]?.length ? `✓ ${w[t.id].length}` : '⚠ none yet'}</span>`).join('')}</div>`;
}

function scoreConsole(m, admin) {
  const A = sideTeamOf(m, 'a'), B = sideTeamOf(m, 'b');
  const title = `<div class="sc-title card" style="${A ? `--ca:${A.color};` : ''}${B ? `--cb:${B.color}` : ''}">
      <div class="small muted">${GAME_ICON[m.game]} ${esc(m.game)} · ${esc(matchTitle(m))}${courtOf(m) ? ` · <b>${courtOf(m)}</b>` : ''}</div>
      <div class="sc-teams big">${A ? teamBadge(A) : '?'}<span class="vs">vs</span>${B ? teamBadge(B) : '?'}</div>
      <a class="small" href="#/match/${m.id}" target="_blank">Public scorecard ↗</a>
    </div>`;
  if (m.status === 'scheduled') {
    const ok = sideTeam(S, m, 'a') && sideTeam(S, m, 'b');
    return `${title}<div class="card panel center">${ok ? `<button class="btn teal lg" data-act="sc-start" data-id="${m.id}">▶ Start the match</button><p class="muted small">Starting shows the match as Live on every screen.</p>` : '<p class="muted">Both teams must be known before this match can start.</p>'}</div>`;
  }
  if (m.status === 'done') {
    return `${title}<div class="card panel">
      <h2>✓ ${m.winner === 'draw' ? 'Drawn' : `Team ${esc(teamById(m[m.winner])?.name)} won`}</h2>
      <p>${esc(m.scoreA)} – ${esc(m.scoreB)}${m.note ? ` · ${esc(m.note)}` : ''}</p>
      ${m.sheet?.setup ? momPicker(m) : ''}
      ${admin ? `<div class="row" style="margin-top:12px"><button class="btn ghost" data-act="sc-reopen" data-id="${m.id}">↺ Reopen for scoring</button><button class="btn ghost danger-ink" data-act="sc-reset" data-id="${m.id}">⟲ Reset match</button></div>` : '<p class="muted small">To change or reset a saved result, ask the admin.</p>'}
    </div>`;
  }
  if (!m.sheet?.setup || ui.scEdit === m.id) return title + setupForm(m);
  const pad = { Chess: chessPad, Carrom: carromPad, Badminton: badmintonPad, Cricket: cricketPad }[m.game](m);
  return `${title}${pad}
    <div class="row sc-foot">
      <button class="btn ghost sm" data-act="sc-edit" data-id="${m.id}">✎ Players &amp; rules</button>
      ${admin ? `<button class="btn ghost sm" data-act="sc-unstart" data-id="${m.id}">Back to upcoming</button>` : ''}
      <button class="btn ghost sm danger-ink" data-act="sc-reset" data-id="${m.id}">⟲ Reset match</button>
    </div>`;
}

function pickList(m, side, type, max) {
  const t = teamById(m[side]);
  const chosen = new Set(m.sheet?.setup?.[side] || []);
  const squad = squadOf(S, m[side]).slice().sort((x, y) => x.name.localeCompare(y.name));
  return `<fieldset class="pick" style="${teamVars(t)}"><legend><span class="swatch"></span> Team ${esc(t?.name)} <span class="muted small">${max === 1 ? 'pick 1' : `pick ${max}`}</span></legend>
    <div class="pick-grid">${squad.map((p) => {
      const was = chosen.has(p.id) ? null : blockedFor(S, m, p.id);
      const locked = !!was;
      return `<label class="pchip ${was ? 'played' : ''} ${locked ? 'off' : ''}" title="${was ? `${esc(p.name)} ${esc(was.why)}: the admin can allow an exception` : ''}"><input type="${type}" name="${side}" value="${p.id}" ${chosen.has(p.id) ? 'checked' : ''} ${locked ? 'disabled' : ''}><span>${esc(p.name)}${p.gender === 'F' ? ' ♀' : ''}${was ? `<small>${esc(was.why)}</small>` : repeatAllowed(S, m.game, p.id) && ONE_MATCH_GAMES.includes(m.game) ? '<small>allowed again</small>' : ''}</span></label>`;
    }).join('')}</div>
    ${womanStillNeeded(S, m, side) ? `<p class="rule-warn">♀ Rule 17: Team ${esc(t?.name)} has not fielded a woman in ${esc(m.game)} yet and this is its last league match. Pick a woman.</p>` : ''}
    ${m.game === 'Cricket' && squadOf(S, m[side]).some((p) => p.gender === 'F') ? '<p class="muted small" style="margin:6px 0 0">Include at least one woman: one over must be bowled by a woman.</p>' : ''}
    ${ONE_MATCH_GAMES.includes(m.game) && m.stage === 'league' ? `<p class="muted small" style="margin:6px 0 0">${m.game === 'Badminton' ? 'A player may play a second league match only after every teammate has played once, at most 2 matches, and only one player per team.' : 'Each player plays one league match.'} Greyed-out players cannot play; the admin can allow an exception in Admin, Scoring &amp; awards.</p>` : ''}</fieldset>`;
}

function setupForm(m) {
  const st = m.sheet?.setup || defaultSetup(S, m);
  const both = (type, max) => pickList(m, 'a', type, max) + pickList(m, 'b', type, max);
  let extra = '', picks;
  if (m.game === 'Chess') picks = both('radio', 1);
  else if (m.game === 'Carrom') {
    picks = both('checkbox', 2);
    extra = `<label class="field">Target points (0 = none: a 15-minute match, higher score wins)<input class="input" type="number" name="to" min="0" max="200" value="${st.to}"></label>`;
  } else if (m.game === 'Badminton') {
    picks = both('checkbox', '1 (singles) or 2 (doubles)');
    extra = `<div class="grid-4">
      <label class="field">Points per game<input class="input" type="number" name="to" min="1" max="99" value="${st.to}"></label>
      <label class="field">Cap (golden point)<input class="input" type="number" name="cap" min="1" max="99" value="${st.cap}"></label>
      <label class="field">Games<select class="input" name="games">${[1, 3, 5].map((n) => `<option value="${n}" ${n === st.games ? 'selected' : ''}>${n === 1 ? 'One game' : `Best of ${n}`}</option>`).join('')}</select></label>
      <label class="field">Court<select class="input" name="court" required><option value="">Choose…</option>${[1, 2, 3].map((n) => `<option value="${n}" ${String(st.court) === String(n) ? 'selected' : ''}>Court ${n}</option>`).join('')}</select></label>
      <label class="field">First serve<select class="input" name="serve"><option value="a" ${st.serve !== 'b' ? 'selected' : ''}>Team ${esc(teamById(m.a)?.name)}</option><option value="b" ${st.serve === 'b' ? 'selected' : ''}>Team ${esc(teamById(m.b)?.name)}</option></select></label>
    </div>`;
  } else {
    picks = both('checkbox', `up to ${st.players}`);
    const radio = (name, v, label) => `<label class="check"><input type="radio" name="${name}" value="${v}" ${st[name] === v ? 'checked' : ''} required> ${label}</label>`;
    extra = `<div class="grid-2">
      <div class="field">Toss won by<div class="checks">${radio('toss', 'a', `Team ${esc(teamById(m.a)?.name)}`)}${radio('toss', 'b', `Team ${esc(teamById(m.b)?.name)}`)}</div></div>
      <div class="field">Batting first<div class="checks">${radio('bat', 'a', `Team ${esc(teamById(m.a)?.name)}`)}${radio('bat', 'b', `Team ${esc(teamById(m.b)?.name)}`)}</div></div>
    </div>
    <div class="grid-4">
      <label class="field">Overs per innings<input class="input" type="number" name="overs" min="1" max="50" value="${st.overs}"></label>
      <label class="field">Most overs per bowler<input class="input" type="number" name="maxPerBowler" min="0" max="50" value="${st.maxPerBowler}"></label>
      <label class="field">Runs for a wide<input class="input" type="number" name="wideRuns" min="0" max="5" value="${st.wideRuns}"></label>
      <label class="field">Runs for a no-ball<input class="input" type="number" name="nbRuns" min="0" max="5" value="${st.nbRuns}"></label>
    </div>
    <p class="muted small">Most overs per bowler: 0 means no limit. Up to ${st.players} players a side.</p>`;
  }
  return `<form class="card panel" data-form="sc-setup" data-id="${m.id}">
    <h2>${m.sheet?.setup ? 'Players &amp; rules' : 'Who is playing?'}</h2>
    ${picks}${extra}
    <p class="muted small">♀ = woman. Rule 17: every team must field a woman in every sport.</p>
    <div class="row">${ui.scEdit === m.id ? `<button type="button" class="btn ghost" data-act="sc-edit-cancel">Cancel</button>` : ''}<button class="btn gold lg">Save &amp; start scoring</button></div>
  </form>`;
}

const finishBar = (m, sm, text) => `<div class="sc-finish card"><b>${text}</b><div class="row">${m.game === 'Cricket' ? momPicker(m, true) : ''}<button class="btn gold lg" data-act="sc-finish" data-id="${m.id}">✓ Save result</button><button class="btn ghost" data-act="sc-undo" data-id="${m.id}">↶ Undo last</button></div></div>`;
const finishEarly = (m) => `<button class="btn ghost sm" data-act="sc-finish-early" data-id="${m.id}">⏱ Finish now (time up / retired)</button>`;

// ── Chess clock (on the scorer's phone; kept through reloads) ──
let babyNext = false; // cricket scorer: the next over picked is a baby over
const chessClock = (() => {
  let m = null, st = null, timer = null, el = null;
  const key = (id) => `sd-cc-${id}`;
  const fresh = (min) => ({ min, left: { a: min * 60000, b: min * 60000 }, turn: null, at: 0, white: 'a', flag: null });
  const save = () => { try { localStorage.setItem(key(m.id), JSON.stringify(st)); } catch { /* private mode */ } };
  const load = () => { try { return JSON.parse(localStorage.getItem(key(m.id))) || null; } catch { return null; } };
  const now = (side) => Math.max(0, st.left[side] - (st.turn === side ? Date.now() - st.at : 0));
  const fmt = (ms) => { const t = Math.ceil(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const other = (x) => (x === 'a' ? 'b' : 'a');
  const stop = () => { if (st.turn) { st.left[st.turn] = now(st.turn); st.turn = null; } };
  function press(side) { // the player on this side finished their move
    if (st.flag) return;
    if (!st.turn) { if (side === st.white) return; st.turn = st.white; st.at = Date.now(); } // Black presses to start White's clock
    else if (st.turn !== side) return;
    else { st.left[side] = now(side); st.turn = other(side); st.at = Date.now(); }
    navigator.vibrate?.(25);
    save(); draw();
  }
  function draw() {
    if (!el) return;
    for (const side of ['a', 'b']) {
      const ms = now(side);
      if (!st.flag && st.turn === side && ms <= 0) { stop(); st.flag = side; save(); sfx.play('error'); navigator.vibrate?.([200, 100, 200]); }
      const h = el.querySelector(`[data-cc="${side}"]`);
      h.querySelector('.cc-time').textContent = st.flag === side ? '0:00' : fmt(ms);
      h.classList.toggle('on', st.turn === side);
      h.classList.toggle('low', ms < 30000 && !st.flag);
      h.classList.toggle('flag', st.flag === side);
      h.querySelector('.cc-colour').textContent = st.white === side ? '♔ White' : '♚ Black';
    }
    const mid = el.querySelector('.cc-msg');
    mid.innerHTML = st.flag ? `⏰ <b>${esc(pname(m.sheet.setup[st.flag][0]))}</b> ran out of time`
      : !st.turn ? (st.at ? 'Paused: the player to move taps their side… or ▶' : `Black (${esc(pname(m.sheet.setup[other(st.white)][0]))}) taps their side to start White's clock`)
      : 'Tap your side after each move';
    el.querySelector('[data-cc-act="pause"]').textContent = st.turn ? '⏸ Pause' : '▶ Resume';
    el.querySelector('[data-cc-act="pause"]').disabled = !st.at || !!st.flag;
    el.querySelector('[data-cc-act="win"]').hidden = !st.flag;
    if (st.flag) el.querySelector('[data-cc-act="win"]').textContent = `Save: ${pname(m.sheet.setup[other(st.flag)][0])} wins on time`;
  }
  function close() { clearInterval(timer); timer = null; el?.remove(); el = null; document.body.classList.remove('cc-lock'); }
  function open(match) {
    close(); m = match; st = load() || fresh(m.stage === 'league' || m.stage === 'final' || m.stage === 'third' ? 10 : 5);
    const half = (side) => `<button class="cc-half ${side === 'b' ? 'top' : ''}" data-cc="${side}" style="${teamVars(teamById(m[side]))}"><span class="cc-colour"></span><span class="cc-time"></span><span class="cc-name">${esc(pname(m.sheet.setup[side][0]))} · Team ${esc(teamById(m[side])?.name)}</span></button>`;
    el = document.createElement('div');
    el.className = 'cc'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Chess clock');
    el.innerHTML = `${half('b')}<div class="cc-mid"><p class="cc-msg"></p><div class="cc-btns">
      <button class="btn sm" data-cc-act="pause"></button>
      <button class="btn sm ghost" data-cc-act="white">⇅ Swap colours</button>
      <select class="input sm" data-cc-act="min">${[3, 5, 10, 15].map((n) => `<option value="${n}" ${n === st.min ? 'selected' : ''}>${n} min each</option>`).join('')}</select>
      <button class="btn sm ghost" data-cc-act="reset">⟲ Reset</button>
      <button class="btn sm ghost" data-cc-act="close">✕ Close</button>
      <button class="btn sm gold" data-cc-act="win" hidden></button></div></div>${half('a')}`;
    el.addEventListener('click', (ev) => {
      const h = ev.target.closest('[data-cc]');
      if (h) return press(h.dataset.cc);
      const a = ev.target.closest('[data-cc-act]')?.dataset.ccAct;
      if (a === 'pause') { if (st.turn) { st.left[st.turn] = now(st.turn); st.paused = st.turn; st.turn = null; } else if (st.paused) { st.turn = st.paused; st.at = Date.now(); st.paused = null; } save(); draw(); }
      if (a === 'white' && !st.turn && !st.flag) { st.white = other(st.white); save(); draw(); }
      if (a === 'reset') { // the clock covers the screen, so confirm on the button itself: tap twice
        const b = ev.target.closest('[data-cc-act="reset"]');
        if (b.classList.contains('arm')) { clearTimeout(b._t); b.classList.remove('arm'); b.textContent = '⟲ Reset'; st = { ...fresh(st.min), white: st.white }; save(); draw(); navigator.vibrate?.(40); }
        else { b.classList.add('arm'); b.textContent = 'Tap again to reset'; b._t = setTimeout(() => { b.classList.remove('arm'); b.textContent = '⟲ Reset'; }, 3000); }
      }
      if (a === 'close') close();
      if (a === 'win') { const w = other(st.flag); close(); handlers['sc-chess']({ dataset: { id: m.id, w } }); }
    });
    el.querySelector('[data-cc-act="min"]').addEventListener('change', (ev) => {
      if (st.at && !confirm('Change the time? Both clocks restart.')) { ev.target.value = st.min; return; }
      st = { ...fresh(Number(ev.target.value)), white: st.white }; save(); draw();
    });
    document.body.append(el); document.body.classList.add('cc-lock');
    draw(); timer = setInterval(draw, 200);
  }
  return { open, close };
})();

function chessPad(m) {
  const A = teamById(m.a), B = teamById(m.b);
  const one = (side) => esc(pname(m.sheet.setup[side][0]));
  return `<div class="card panel center">
    <div class="sc-players"><span style="${teamVars(A)}" class="team-ink">${one('a')}${fem(m.sheet.setup.a[0])}</span><span class="vs">vs</span><span style="${teamVars(B)}" class="team-ink">${one('b')}${fem(m.sheet.setup.b[0])}</span></div>
    <button class="btn teal lg cc-open" data-act="cc-open" data-id="${m.id}">⏱ Open chess clock</button>
    <p class="muted">When the game ends, tap the result.</p>
    <div class="sc-big3">
      <button class="sc-side" style="${teamVars(A)}" data-act="sc-chess" data-id="${m.id}" data-w="a">🏆 ${one('a')} wins</button>
      ${m.stage === 'league' ? `<button class="sc-side draw" data-act="sc-chess" data-id="${m.id}" data-w="d">🤝 Draw</button>` : ''}
      <button class="sc-side" style="${teamVars(B)}" data-act="sc-chess" data-id="${m.id}" data-w="b">🏆 ${one('b')} wins</button>
    </div>
  </div>`;
}

function carromPad(m) {
  const c = carrom(m);
  const A = teamById(m.a), B = teamById(m.b);
  if (c.done) return finishBar(m, null, `Team ${esc(teamById(m[c.winner])?.name)} reached ${c.to}: ${c.tot.a}–${c.tot.b}`) + carromDetail(m);
  const side = (s, t) => `<label class="field cb-pts" style="${teamVars(t)}"><span><span class="swatch"></span> Team ${esc(t?.name)} points</span><input class="input" type="number" name="p${s}" min="0" max="40" inputmode="numeric" placeholder="0"></label>`;
  return `<div class="card panel">
    <div class="sc-total"><div style="${teamVars(A)}"><span class="team-ink">${esc(A?.name)}</span><b>${c.tot.a}</b><small>${sidePlayers(m, 'a')}</small></div><div class="muted">${c.to ? `first to ${c.to}` : '15 min'}</div><div style="${teamVars(B)}"><span class="team-ink">${esc(B?.name)}</span><b>${c.tot.b}</b><small>${sidePlayers(m, 'b')}</small></div></div>
    <div class="coin-board">
      <div class="coin-board-h"><span>Board ${c.boards.length + 1}</span>${c.cur ? `<span class="coin-board-score">${c.cur.pa} – ${c.cur.pb}</span>` : '<span class="muted small">tap a coin to start</span>'}</div>
      <div class="coin-pad">${['a', 'b'].map((sd) => {
        const t = teamById(m[sd]);
        const f = c.cur?.fouls[sd] || 0, due = c.cur?.due[sd] || 0, back = c.cur?.back[sd] || 0;
        const btn = (cls, act, c2, label, pts, dis = false) => `<button class="cbtn ${cls}" data-act="${act}" data-id="${m.id}" data-s="${sd}"${c2 ? ` data-c="${c2}"` : ''} ${dis ? 'disabled' : ''} aria-label="${label} for Team ${esc(t?.name)}"><span class="cdot"></span><span class="clabel">${label}</span><span class="cpts">${pts}</span></button>`;
        return `<div class="coin-team" style="${teamVars(t)}">
          <div class="coin-team-h"><span class="swatch"></span><span class="coin-team-name">Team ${esc(t?.name)}</span><b>${c.cur ? c.cur[`p${sd}`] : 0}</b></div>
          <div class="cbtns">${btn('w', 'sc-coin', 'w', 'White', '+2')}${btn('k', 'sc-coin', 'k', 'Black', '+1')}${btn('q', 'sc-coin', 'q', 'Queen', '+5', !!(c.cur?.q || c.cur?.qPend))}${btn('f', 'sc-foul', '', 'Striker foul', f ? `${f}` : '')}</div>
          ${c.cur?.qPend === sd ? `<div class="queen-wait"><span>👑 Queen in! Pocket a <b>white or black</b> next to cover it.</span><button class="btn sm" data-act="sc-qback" data-id="${m.id}">Not covered: queen back</button></div>` : ''}
          ${f || due ? `<p class="coin-fouls ${due ? 'due' : ''}">${f === 1 && !due ? 'Foul 1: warning. Next foul, a black goes back.' : `${back ? `⚫ ${back} back` : ''}${back && due ? ' · ' : ''}${due ? `<b>⚫ ${due} owed</b>: next black goes back` : ''}`}</p>` : ''}
        </div>`;
      }).join('')}</div>
      ${c.cur ? `<div class="coin-trail">${c.cur.coins.slice(-10).map((x) => `<span class="ct ${x.t === 'foul' || x.t === 'qback' ? 'f' : x.c}" style="${teamVars(teamById(m[x.s]))}" title="Team ${esc(teamById(m[x.s])?.name)}">${x.t === 'foul' ? `✕${x.pen === 'back' ? ' −1' : x.pen === 'due' ? ' owed' : ''}` : x.t === 'qback' ? '👑 back' : x.pend ? '👑 in' : x.cover ? '👑 +5' : x.back ? '↩' : x.c === 'w' ? '+2' : x.c === 'k' ? '+1' : '+5'}</span>`).join('')}</div>` : ''}
      <p class="muted small coin-hint">Queen: tap it when pocketed, then the cover coin (white or black) of the same team. No cover: the queen goes back. Striker foul: 1st on a board is a warning, then a black goes back (or is owed).</p>
      <button class="btn gold lg coin-end" data-act="sc-bend" data-id="${m.id}" ${c.cur ? '' : 'disabled'}>✓ End board ${c.boards.length + 1}</button>
    </div>
    <details class="coin-alt"><summary>Or enter a board's totals</summary>
    <form data-form="sc-board" data-id="${m.id}" class="sc-board">
      <h3 class="mini-head">Board ${c.boards.length + 1}: points for each team</h3>
      <div class="grid-2">${side('a', A)}${side('b', B)}</div>
      <div class="field">👑 Queen covered by<div class="checks">
        <label class="check"><input type="radio" name="q" value="" checked> Nobody</label>
        ${['a', 'b'].map((s) => `<label class="check" style="${teamVars(teamById(m[s]))}"><input type="radio" name="q" value="${s}"> Team ${esc(teamById(m[s])?.name)}</label>`).join('')}
      </div></div>
      <p class="muted small" style="margin:0">The team with more points wins the board. Leave a box empty for 0.</p>
      <button class="btn ghost">+ Add board totals</button>
    </form>
    </details>
    ${c.boards.length || c.cur ? `<button class="btn teal lg" style="width:100%;margin-top:12px" data-act="sc-carrom-end" data-id="${m.id}">⏱ Time up: ${c.tot.a === c.tot.b ? 'scores level, tie-break' : `Team ${esc(teamById(m[c.tot.a > c.tot.b ? 'a' : 'b'])?.name)} win ${Math.max(c.tot.a, c.tot.b)}–${Math.min(c.tot.a, c.tot.b)}`}</button>` : ''}
    <div class="row" style="margin-top:10px"><button class="btn ghost" data-act="sc-undo" data-id="${m.id}" ${evCount(m) ? '' : 'disabled'}>↶ Undo last</button>${finishEarly(m)}</div>
  </div>${carromDetail(m)}`;
}

function badmintonPad(m) {
  const r = rally(m);
  const g = r.gs[r.gs.length - 1];
  if (r.done) return finishBar(m, null, `Team ${esc(teamById(m[r.winner])?.name)} win ${r.games > 1 ? `${r.won[r.winner]}–${r.won[r.winner === 'a' ? 'b' : 'a']} in games` : `${g.a}–${g.b}`}`) + badmintonDetail(m);
  const side = (s) => {
    const t = teamById(m[s]);
    return `<button class="sc-rally" style="${teamVars(t)}" data-act="sc-pt" data-id="${m.id}" data-w="${s}">
      <span class="sc-rally-team">${r.server === s ? '🏸 ' : ''}Team ${esc(t?.name)}</span>
      <span class="sc-rally-score">${g[s]}</span>
      <span class="sc-rally-pl">${sidePlayers(m, s)}</span>
      ${r.games > 1 ? `<span class="sc-rally-games">Games ${r.won[s]}</span>` : ''}
    </button>`;
  };
  return `<div class="card panel">
    <p class="center muted small" style="margin-top:0">Game ${r.gs.length}${r.games > 1 ? ` of up to ${r.games}` : ''} · to ${r.to}${r.point ? ` · <b class="gold-ink">${r.point.match ? 'MATCH' : 'GAME'} POINT</b>` : ''} · tap the side that won the rally</p>
    <div class="sc-rallies">${side('a')}${side('b')}</div>
    <div class="row" style="margin-top:12px"><button class="btn ghost" data-act="sc-undo" data-id="${m.id}" ${evCount(m) ? '' : 'disabled'}>↶ Undo last point</button>${finishEarly(m)}</div>
  </div>${r.games > 1 ? badmintonDetail(m) : ''}`;
}

function momPicker(m, compact = false) {
  const imp = m.game === 'Cricket' ? cricketImpact(m) : new Map();
  const ids = [...(m.sheet?.setup?.a || []), ...(m.sheet?.setup?.b || [])].sort((x, y) => (imp.get(y) || 0) - (imp.get(x) || 0));
  const top = ids[0] && imp.get(ids[0]) ? ids[0] : '';
  const cur = m.mom || (compact ? top : '');
  return `<label class="field mom">⭐ Player of the match${compact ? '' : ' (umpires decide)'}
    <select class="input" id="mom-${m.id}" data-keep data-act-change="sc-mom" data-id="${m.id}"><option value="">${compact ? 'Choose later' : 'Not chosen'}</option>
    ${ids.map((id) => `<option value="${id}" ${id === cur ? 'selected' : ''}>${esc(pname(id))} · ${esc(teamById(playerById(id)?.team)?.name)}${imp.get(id) ? ` · ${imp.get(id)} pts` : ''}${id === top ? ' (suggested)' : ''}</option>`).join('')}</select></label>`;
}

function cricketPad(m) {
  const c = cricket(m);
  const inn = c.cur;
  const bat = teamById(m[inn.side]), bowlT = teamById(m[inn.side === 'a' ? 'b' : 'a']);
  const st = c.setup;
  if (c.done) return finishBar(m, null, c.tie ? 'Scores level: match tied. Save the result and choose the super-over winner.' : `Team ${esc(teamById(m[c.winner])?.name)} ${esc(c.note)}`) + cricketScorecard(m);
  const bRec = (id) => inn.bat.find((b) => b.id === id);
  const bw = inn.bowler && inn.bowl.find((b) => b.id === inn.bowler);
  const left = (st.overs || 6) * 6 - inn.balls;
  const head = `<div class="cr-head card" style="${teamVars(bat)}">
      <div><span class="team-ink">Team ${esc(bat?.name)}</span>${c.i === 1 ? ' <span class="muted small">2nd innings</span>' : ''}</div>
      <div class="cr-big">${inn.runs}/${inn.wkts} <small>(${oversText(inn.balls)}/${st.overs})</small></div>
      <div class="small">CRR ${runRate(inn.runs, inn.balls)}${inn.target ? ` · Need <b>${Math.max(0, inn.target - inn.runs)}</b> off <b>${left}</b> · RRR ${runRate(Math.max(0, inn.target - inn.runs), left)}` : ''}</div>
      <div class="cr-now">
        ${[inn.s, inn.n].map((id, k) => (id ? `<span class="who ${k === 0 ? 'on' : ''}">${avatar(playerById(id), 'xs')}${k === 0 ? '🏏 ' : ''}${esc(pname(id))} <b>${bRec(id)?.r || 0}</b>(${bRec(id)?.b || 0})</span>` : '<span class="muted">—</span>')).join('')}
        ${bw ? `<span class="who">${avatar(playerById(bw.id), 'xs')}⚾ ${esc(pname(bw.id))} ${oversText(bw.balls)}-${bw.m}-${bw.r}-<b>${bw.w}</b></span>` : ''}
      </div>
      <div class="cr-over">${inn.over.length ? inn.over.map(ballChip).join('') : '<span class="muted small">New over</span>'}</div>
      ${inn.freeHit ? '<div class="free-hit">⚡ FREE HIT · only a run out can get the batter out</div>' : ''}
    </div>`;
  let pad;
  if (c.need === 'batter') {
    const yet = (st[inn.side] || []).filter((id) => !inn.bat.some((b) => b.id === id && (b.out || [inn.s, inn.n].includes(id))) && ![inn.s, inn.n].includes(id));
    const brk = c.i === 1 && !inn.bat.length ? `<div class="notice">Innings break · Team ${esc(bat?.name)} need <b>${inn.target}</b> to win from ${st.overs} overs.</div>` : '';
    pad = `${brk}<div class="card panel"><h2>${!inn.s && !inn.n ? 'Opening batters' : 'New batter'}: tap ${!inn.s && !inn.n ? 'the striker first' : 'who comes in'}</h2>
      <div class="pick-grid">${yet.map((id) => `<button class="pchip btn" data-act="sc-bat" data-id="${m.id}" data-p="${id}">${esc(pname(id))}${fem(id)}</button>`).join('')}</div>
      ${!yet.length ? `<p class="muted">Nobody left to bat. <button class="btn sm" data-act="sc-cr" data-id="${m.id}" data-e='{"t":"end"}'>End the innings</button></p>` : ''}</div>`;
  } else if (c.need === 'bowler') {
    const max = st.maxPerBowler || 0;
    const half = !!inn.babyWait;
    const list = (st[inn.side === 'a' ? 'b' : 'a'] || []).map((id) => {
      const rec = inn.bowl.find((b) => b.id === id);
      const full = max && (rec?.spells || 0) >= max;
      const no = full || (half ? id === inn.baby?.first : id === inn.lastBowler);
      const why = full ? (max === 1 ? 'has bowled' : `${max} overs done`) : no ? (half ? 'bowled the first 3' : 'bowled last over') : '';
      return `<button class="pchip btn ${no ? 'off' : ''}" data-act="sc-bowl" data-id="${m.id}" data-p="${id}"${!half && babyNext ? ' data-baby="1"' : ''} ${no ? 'disabled' : ''}>${esc(pname(id))}${fem(id)}<small>${why || (rec ? `${oversText(rec.balls)}-${rec.r}-${rec.w}` : '')}</small></button>`;
    }).join('');
    pad = `<div class="card panel"><h2>${half ? `🍼 Baby over ${Math.floor(inn.balls / 6) + 1}: who bowls the last 3 balls?` : `Over ${Math.floor(inn.balls / 6) + 1}: who bowls?`} <span class="muted small">Team ${esc(bowlT?.name)}</span></h2>
      ${half ? '' : `<button type="button" class="btn sm ${babyNext ? 'gold' : 'ghost'} baby-toggle" data-act="sc-baby" data-id="${m.id}" aria-pressed="${babyNext}">🍼 Baby over (3 + 3 balls by 2 bowlers): ${babyNext ? 'ON' : 'off'}</button>`}
      <div class="pick-grid">${list}</div>
      ${max ? `<p class="muted small">${max === 1 ? 'Each player bowls only once in a match: a full over or half of a baby over.' : `Each bowler can bowl ${max} overs, and nobody bowls two in a row.`}${half ? '' : babyNext ? ' Baby over: the bowler you tap bowls 3 balls, then you pick a second bowler.' : ''}</p>` : ''}</div>`;
  } else {
    const run = (r, label = r, cls = '') => `<button class="cr-btn ${cls}" data-act="sc-run" data-id="${m.id}" data-r="${r}">${label}</button>`;
    const x = (k, label) => `<button class="cr-btn x" data-act="sc-extra" data-id="${m.id}" data-x="${k}">${label}</button>`;
    pad = `<div class="cr-pad">
      ${run(0, '•', 'dot')}${run(1)}${run(2)}${run(3)}${run(4, '4', 'four')}${run(6, '6', 'six')}
      ${x('wd', 'Wide')}${x('nb', 'No ball')}${x('b', 'Bye')}${x('lb', 'Leg bye')}
      <button class="cr-btn w" data-act="sc-wicket" data-id="${m.id}">Wicket</button>
      <button class="cr-btn undo" data-act="sc-undo" data-id="${m.id}" ${evCount(m) ? '' : 'disabled'}>↶ Undo</button>
    </div>
    <div class="row sc-more"><button class="btn ghost sm" data-act="sc-cr" data-id="${m.id}" data-e='{"t":"swap"}'>⇄ Swap strike</button>
      <button class="btn ghost sm" data-act="sc-retire" data-id="${m.id}">Retire batter</button>
      <button class="btn ghost sm" data-act="sc-end-inn" data-id="${m.id}">End innings</button>
      <button class="btn ghost sm" data-act="sc-run5" data-id="${m.id}">5 runs</button></div>`;
  }
  return `${head}${pad}${c.need !== 'batter' && c.need !== 'bowler' ? '' : `<div class="row" style="margin:10px 0"><button class="btn ghost" data-act="sc-undo" data-id="${m.id}" ${evCount(m) ? '' : 'disabled'}>↶ Undo last</button></div>`}
    <details class="card panel"><summary><b>Full scorecard</b></summary>${cricketScorecard(m)}</details>`;
}

// Extras and wickets ask one more question.
function extraModal(m, x) {
  const c = cricket(m);
  const opts = (name, list, def) => `<div class="checks">${list.map(([v, l]) => `<label class="check"><input type="radio" name="${name}" value="${v}" ${v === def ? 'checked' : ''}> ${l}</label>`).join('')}</div>`;
  const label = { wd: 'Wide', nb: 'No ball', b: 'Byes', lb: 'Leg byes' }[x];
  let body;
  if (x === 'wd') body = `<div class="field">Extra runs they ran (or 4 if it went to the boundary)${opts('xr', [[0, '0'], [1, '+1'], [2, '+2'], [3, '+3'], [4, '+4']], 0)}</div>`;
  else if (x === 'nb') body = `<div class="field">Runs off the bat${opts('r', [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [6, '6']], 0)}</div>`;
  else body = `<div class="field">Runs${opts('xr', [[1, '1'], [2, '2'], [3, '3'], [4, '4']], 1)}</div>`;
  openModal(`<h2>${label}</h2>${body}<p class="muted small">${x === 'wd' ? `A wide is ${c.setup.wideRuns} run${c.setup.wideRuns === 1 ? '' : 's'} plus any they run, and is bowled again.` : x === 'nb' ? `A no-ball is ${c.setup.nbRuns} run${c.setup.nbRuns === 1 ? '' : 's'} plus the runs off the bat, and is bowled again.` : 'Byes count as extras, not against the bowler.'}</p>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Add</button></div>`,
  (fd) => { tap(m, { t: 'ball', x, r: Number(fd.get('r') || 0), xr: Number(fd.get('xr') || 0) }); });
}

function wicketModal(m) {
  const c = cricket(m);
  const inn = c.cur;
  const fielders = c.setup[inn.side === 'a' ? 'b' : 'a'] || [];
  openModal(`<h2>Wicket!</h2>
    <div class="field">How out<div class="checks">${Object.entries(HOW_OUT).map(([k, l], i) => `<label class="check"><input type="radio" name="w" value="${k}" ${i === 1 ? 'checked' : ''} required> ${l}</label>`).join('')}</div></div>
    <div class="grid-2">
      <label class="field">Fielder (catch, stumping, run out)<select class="input" name="f"><option value="">—</option>${fielders.map((id) => `<option value="${id}" ${id === inn.bowler ? 'data-bowler' : ''}>${esc(pname(id))}${id === inn.bowler ? ' (bowler)' : ''}</option>`).join('')}</select></label>
      <label class="field">Who is out (run out)<select class="input" name="out">${[inn.s, inn.n].filter(Boolean).map((id, k) => `<option value="${id}">${esc(pname(id))}${k === 0 ? ' (striker)' : ''}</option>`).join('')}</select></label>
      <label class="field">Runs completed (run out)<select class="input" name="r">${[0, 1, 2, 3].map((n) => `<option>${n}</option>`).join('')}</select></label>
      <label class="field">Off a<select class="input" name="x"><option value="">Fair ball</option><option value="wd">Wide (stumped / run out)</option><option value="nb">No ball (run out)</option></select></label>
    </div>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn danger">Out!</button></div>`,
  (fd) => {
    const w = fd.get('w');
    const x = fd.get('x') || '';
    const runout = w === 'runout';
    const r = runout ? Number(fd.get('r') || 0) : 0;
    tap(m, { t: 'ball', w, x, f: fd.get('f') || null, out: runout ? fd.get('out') : null, r: x === 'wd' ? 0 : r, xr: x === 'wd' ? r : 0 });
  });
}

function finishEarlyModal(m) {
  const A = teamById(m.a), B = teamById(m.b);
  openModal(`<h2>Finish ${esc(m.label)} now?</h2>
    <p class="muted">Use this when time is up or a player retires. Choose the result:</p>
    <div class="checks">
      <label class="check" style="${teamVars(A)}"><input type="radio" name="winner" value="a" required> 🏆 Team ${esc(A?.name)}</label>
      <label class="check" style="${teamVars(B)}"><input type="radio" name="winner" value="b"> 🏆 Team ${esc(B?.name)}</label>
      ${m.stage === 'league' ? '<label class="check"><input type="radio" name="winner" value="draw"> 🤝 Draw</label>' : ''}
    </div>
    <label class="field" style="margin-top:12px">Reason<input class="input" name="note" placeholder="e.g. Time up" value="Time up"></label>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Save result</button></div>`,
  (fd) => scoreAct({ matchId: m.id, op: 'finish', winner: fd.get('winner'), note: fd.get('note') }, 'Result saved'));
}

// ── Admin: scoring (PINs, rules, special awards) ───
let scorersData = null;
let scorersBusy = false;
async function loadScorers() {
  if (scorersBusy || !store.scorers) return;
  scorersBusy = true;
  try { scorersData = await store.scorers(); } catch (e) { scorersData = { error: e.message, pins: {} }; }
  scorersBusy = false;
  render();
}
const scorerUrl = () => `${location.origin}${location.pathname.replace(/[^/]*$/, "")}scorer.html#/score`; // the separate scorer app
const scorerMessage = (game, pin) => `Hi! You are a scorer for ${game === 'All' ? 'all games' : game} at ${eventName()}.\n\n1. Open ${scorerUrl()} on your phone\n2. Enter the PIN: ${pin}\n3. Tap ▶ Start when the match begins, pick the players, then score every point / ball.\n\nEvery tap shows live on the big screen. Use ↶ Undo for mistakes.`;

function adminScoring() {
  if (!scorersData && !scorersBusy) setTimeout(loadScorers);
  const pins = scorersData?.pins || {};
  const R = scoreRules(S);
  const num = (name, v, lo, hi) => `<input class="input" type="number" name="${name}" min="${lo}" max="${hi}" value="${v}" style="max-width:110px">`;
  const games = (name, v) => `<select class="input" name="${name}" style="max-width:150px">${[1, 3, 5].map((n) => `<option value="${n}" ${n === v ? 'selected' : ''}>${n === 1 ? 'One game' : `Best of ${n}`}</option>`).join('')}</select>`;
  const awards = (S.awards || []).slice().sort((a, b) => a.t - b.t);
  return `
    <section class="panel card">
      <div class="row" style="justify-content:space-between"><h2 style="margin:0">🎯 Scorer links &amp; PINs</h2><a class="btn sm" href="#/score" target="_blank">Open the scorer screen ↗</a></div>
      <p class="muted small">Give each scorer the link and their game's PIN. They can only score that game. Changing a PIN signs out everyone who used the old one.</p>
      ${scorersData?.error ? `<div class="notice">${esc(scorersData.error)}</div>` : ''}
      <form data-form="sc-pins">
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Game</th><th>PIN (4–8 digits)</th><th></th></tr></thead><tbody>
          ${[...GAMES, 'All'].map((g) => `<tr><td><b>${g === 'All' ? '⭐ All games (head scorer)' : `${GAME_ICON[g]} ${g}`}</b></td>
            <td><input class="input pin" name="${g}" value="${esc(pins[g] || '')}" inputmode="numeric" pattern="\\d{4,8}" maxlength="8" placeholder="${scorersData ? 'not set' : 'loading…'}" style="max-width:150px"></td>
            <td>${pins[g] ? `<button type="button" class="btn sm ghost" data-act="sc-copy-msg" data-game="${g}">📋 Copy message</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>
        <div class="row" style="margin-top:12px"><button class="btn gold">Save PINs</button><button type="button" class="btn ghost" data-act="sc-new-pins">🎲 Make new PINs</button><button type="button" class="btn ghost" data-act="sc-copy-link">📋 Copy scorer link</button></div>
      </form>
    </section>

    <section class="panel card"><h2>♀ Women's rule (rule 17)</h2>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Team</th>${GAMES.map((g) => `<th>${GAME_ICON[g]} ${g}</th>`).join('')}</tr></thead><tbody>
      ${S.teams.map((t) => `<tr><td>${teamBadge(t)}</td>${GAMES.map((g) => { const w = womenCheck(S, g)[t.id] || []; return `<td>${w.length ? `✓ ${w.map((id) => esc(pname(id))).join(', ')}` : '<span class="muted">⚠ not yet</span>'}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div>
      <p class="muted small" style="margin-bottom:0">Counted from the players picked on the scorer screen.</p>
    </section>

    <form class="panel card" data-form="sc-rules">
      <h2>Match rules</h2>
      <p class="muted small" style="margin-top:0">Used when a scorer starts a match; each match can still be changed on the scorer screen.</p>
      <div class="grid-4">
        <label class="field">♞ Chess: minutes per player${num('chess_minutes', R.Chess.minutes, 0, 300)}</label>
        <label class="field">◎ Carrom: target points (0 = 15-minute match)${num('carrom_to', R.Carrom.to, 0, 200)}</label>
      </div>
      <h3 class="mini-head">🏸 Badminton</h3>
      <div class="grid-4">
        <label class="field">League & 3rd place: points${num('bad_to', R.Badminton.to, 1, 99)}</label>
        <label class="field">Cap${num('bad_cap', R.Badminton.cap, 1, 99)}</label>
        <label class="field">Games${games('bad_games', R.Badminton.games)}</label>
      </div>
      <div class="grid-4">
        <label class="field">Final: points${num('bad_finalTo', R.Badminton.finalTo, 1, 99)}</label>
        <label class="field">Cap${num('bad_finalCap', R.Badminton.finalCap, 1, 99)}</label>
        <label class="field">Games${games('bad_finalGames', R.Badminton.finalGames)}</label>
      </div>
      <h3 class="mini-head">🏏 Cricket</h3>
      <div class="grid-4">
        <label class="field">Overs per innings${num('cr_overs', R.Cricket.overs, 1, 50)}</label>
        <label class="field">Players a side${num('cr_players', R.Cricket.players, 2, 15)}</label>
        <label class="field">Most overs per bowler (0 = no limit)${num('cr_maxPerBowler', R.Cricket.maxPerBowler, 0, 50)}</label>
        <label class="field">Runs for a wide / no-ball<span class="row">${num('cr_wideRuns', R.Cricket.wideRuns, 0, 5)}${num('cr_nbRuns', R.Cricket.nbRuns, 0, 5)}</span></label>
      </div>
      <div class="row" style="margin-top:12px"><button class="btn gold">Save rules</button></div>
    </form>

    <form class="panel card" data-form="sc-repeat">
      <h2>🔁 Allow a second match</h2>
      <p class="muted small" style="margin-top:0">The rules limit how many league matches a player may play (Chess and Carrom: one; Badminton: a second only in turn). Allow a player here and any scorer can pick them again for that game.</p>
      <div class="grid-4">
        <label class="field">Game<select class="input" name="game">${ONE_MATCH_GAMES.map((g) => `<option value="${g}">${GAME_ICON[g]} ${g}</option>`).join('')}</select></label>
        <label class="field">Player<select class="input" name="player" required><option value="">Choose…</option>${S.players.filter((p) => p.team).sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<option value="${p.id}">${esc(p.name)} · ${esc(teamById(p.team)?.name)}</option>`).join('')}</select></label>
      </div>
      <div class="row" style="margin-top:12px"><button class="btn gold">Allow a second match</button></div>
      ${ONE_MATCH_GAMES.some((g) => (S.repeatOK?.[g] || []).length) ? `<ul class="adj-list" style="margin-top:14px">${ONE_MATCH_GAMES.flatMap((g) => (S.repeatOK?.[g] || []).map((id) => `<li><b>${GAME_ICON[g]} ${g}</b><span class="grow">${esc(pname(id))} · Team ${esc(teamById(playerById(id)?.team)?.name)}</span><button type="button" class="btn sm ghost" data-act="sc-stop-repeat" data-game="${g}" data-id="${id}">Remove</button></li>`)).join('')}</ul>` : ''}
    </form>

    <form class="panel card" data-form="sc-award">
      <div class="row" style="justify-content:space-between"><h2 style="margin:0">🏆 Special awards</h2><a class="btn sm" href="#/awards" target="_blank">Awards page ↗</a></div>
      <p class="muted small">Chosen by the Sports Committee: Fair Play, Best Catch, Best Cheering, Best March Past… Shown on the Awards page. (Team bonus points are under 🏅 Points.)</p>
      <div class="grid-4">
        <label class="field">Award<input class="input" name="title" list="award-names" placeholder="e.g. Best Catch" required></label>
        <label class="field">Player<select class="input" name="player"><option value="">—</option>${S.players.filter((p) => p.team).sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<option value="${p.id}">${esc(p.name)} · ${esc(teamById(p.team)?.name)}</option>`).join('')}</select></label>
        <label class="field">or Team<select class="input" name="team"><option value="">—</option>${S.teams.map((t) => `<option value="${t.id}">Team ${esc(t.name)}</option>`).join('')}</select></label>
        <label class="field">Note<input class="input" name="note" placeholder="optional"></label>
      </div>
      <datalist id="award-names">${['Best Catch', 'Fair Play Award', 'Best Cheering Team', 'Best March Past', 'Emerging Player', 'Spirit of the Game', 'Best Captain'].map((n) => `<option value="${n}">`).join('')}</datalist>
      <div class="row" style="margin-top:12px"><button class="btn gold">Add award</button></div>
      ${awards.length ? `<ul class="adj-list" style="margin-top:14px">${awards.map((a) => `<li><b>${esc(a.title)}</b><span class="grow">${a.player ? esc(pname(a.player)) : ''} ${teamBadge(teamById(a.team))} <span class="muted small">${esc(a.note)}</span></span><button type="button" class="btn sm danger" data-act="sc-del-award" data-id="${a.id}">Remove</button></li>`).join('')}</ul>` : ''}
    </form>`;
}

// ── Commentary, graphs, live alerts (CricHeroes style) ──
const first = (id) => String(pname(id)).split(/\s+/)[0];
const COMMENT = {
  4: ['FOUR! Cracking shot', 'FOUR! Races away to the fence', 'FOUR! Beautifully timed', 'FOUR! No stopping that one'],
  6: ['SIX! Massive hit', 'SIX! Out of the ground', 'SIX! Huge, into the crowd', 'SIX! What a strike'],
  0: ['no run', 'dot ball, well bowled', 'defended, no run', 'beaten! no run'],
  W: ['OUT!', 'OUT! Big wicket', 'OUT! That is the breakthrough', 'OUT! Gone'],
};
const pickBy = (list, k) => list[Math.abs(k) % list.length];
function ballText(e, k) {
  const who = `${esc(first(e.bowler))} to ${esc(first(e.bat))}`;
  let d;
  if (e.x === 'wd') d = `wide${e.xr ? `, ${e.xr} more run${e.xr === 1 ? '' : 's'}` : ''}`;
  else if (e.x === 'nb') d = `no ball${e.r ? `, ${e.r === 4 ? 'FOUR' : e.r === 6 ? 'SIX' : `${e.r} run${e.r === 1 ? '' : 's'}`} off the bat` : ''}${e.xr ? `, ${e.xr} bye${e.xr === 1 ? '' : 's'}` : ''}`;
  else if (e.x === 'b' || e.x === 'lb') d = `${e.xr} ${e.x === 'b' ? 'bye' : 'leg bye'}${e.xr === 1 ? '' : 's'}`;
  else if (e.r === 4 || e.r === 6) d = pickBy(COMMENT[e.r], k);
  else if (e.r === 0 && !e.w) d = pickBy(COMMENT[0], k);
  else d = `${e.r} run${e.r === 1 ? '' : 's'}`;
  if (e.w) {
    const out = esc(pname(e.out));
    const f = e.f ? esc(pname(e.f)) : '';
    const how = { bowled: 'bowled!', caught: `caught by ${f || 'the fielder'}`, lbw: 'LBW!', runout: `run out${f ? ` (${f})` : ''}`, stumped: `stumped${f ? ` by ${f}` : ''}`, hitwicket: 'hit wicket!' }[e.w] || 'out';
    d = `${pickBy(COMMENT.W, k)} ${out} ${how}${e.r ? ` (${e.r} run${e.r === 1 ? '' : 's'} completed)` : ''}`;
  }
  return `${who}, ${d}`;
}
const ballClass = (e) => (e.w ? 'w' : e.x ? 'x' : e.r === 4 ? 'four' : e.r === 6 ? 'six' : e.r === 0 ? 'dot' : '');

function commentary(m, filter = 'all', limit = 0) {
  const c = cricket(m);
  const out = [];
  c.inns.forEach((inn, i) => {
    const t = teamById(m[inn.side]);
    const rows = [];
    let k = 0;
    inn.log.forEach((e, idx) => {
      if (e.t === 'ball') {
        k++;
        const keep = filter === 'all' || (filter === 'wk' && e.w) || (filter === 'bd' && !e.x && (e.r === 4 || e.r === 6));
        if (keep) rows.push(`<li class="cm ${ballClass(e)}"><span class="cm-ov">${e.o}.${e.b}</span><span class="ball ${ballClass(e)}">${esc(e.label === '0' ? '•' : e.label)}</span><span class="cm-txt">${ballText(e, k + idx)}</span><span class="cm-sc muted">${e.runs}/${e.wkts}</span></li>`);
        const next = inn.log.slice(idx + 1).find((x) => x.t === 'ball');
        if (filter === 'all' && (!next || next.o !== e.o) && inn.perOver[e.o] && ((inn.balls >= (e.o + 1) * 6) || !next)) {
          const po = inn.perOver[e.o];
          if (inn.balls >= (e.o + 1) * 6) rows.push(`<li class="cm-over">End of over ${e.o + 1} · <b>${po.r} run${po.r === 1 ? '' : 's'}</b>${po.w ? ` · ${po.w} wicket${po.w === 1 ? '' : 's'}` : ''} · Team ${esc(t?.name)} <b>${e.runs}/${e.wkts}</b></li>`);
        }
      } else if (filter === 'all' && e.t === 'bat') rows.push(`<li class="cm-note">🏏 ${esc(pname(e.id))} walks in</li>`);
      else if (filter === 'all' && e.t === 'bowl') rows.push(`<li class="cm-note">⚾ ${esc(pname(e.id))} to bowl over ${e.o + 1}</li>`);
    });
    if (rows.length) out.push({ i, html: `<h3 class="mini-head" style="${t ? teamVars(t) : ''}"><span class="swatch"></span> Team ${esc(t?.name)} innings</h3><ol class="cm-list">${rows.reverse().join('')}</ol>` });
  });
  const html = out.reverse().map((x) => x.html).join('');
  if (!limit) return html || '<p class="muted">Ball-by-ball commentary appears here as soon as the first ball is bowled.</p>';
  return html;
}

// Last few balls of the live innings, shown on top of the match page.
function recentBalls(m, n = 4) {
  const inn = cricket(m).cur;
  const balls = inn.log.filter((e) => e.t === 'ball').slice(-n).reverse();
  if (!balls.length) return '';
  return `<ol class="cm-list recent">${balls.map((e, i) => `<li class="cm ${ballClass(e)}"><span class="cm-ov">${e.o}.${e.b}</span><span class="ball ${ballClass(e)}">${esc(e.label === '0' ? '•' : e.label)}</span><span class="cm-txt">${ballText(e, inn.log.length - i)}</span></li>`).join('')}</ol>`;
}

function manhattanSvg(m) {
  const c = cricket(m);
  const overs = c.setup.overs || 6;
  const max = Math.max(6, ...c.inns.flatMap((inn) => inn.perOver.map((p) => p?.r || 0)));
  const W = 640, H = 260, L = 34, B = 30, T = 14;
  const gw = (W - L - 10) / overs;
  const bw = Math.min(26, (gw - 8) / 2);
  const y = (v) => H - B - (v / max) * (H - B - T);
  let g = '';
  for (let v = 0; v <= max; v += Math.max(2, Math.ceil(max / 5 / 2) * 2)) g += `<line x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="gt">${v}</text>`;
  for (let o = 0; o < overs; o++) g += `<text x="${L + gw * o + gw / 2}" y="${H - 10}" text-anchor="middle" class="gt">${o + 1}</text>`;
  c.inns.forEach((inn, i) => {
    const col = teamById(m[inn.side])?.color || (i ? '#C29537' : '#025B6A');
    inn.perOver.forEach((p, o) => {
      if (!p) return;
      const x = L + gw * o + gw / 2 + (i ? 2 : -bw - 2);
      g += `<rect x="${x}" y="${y(p.r)}" width="${bw}" height="${Math.max(1, H - B - y(p.r))}" rx="4" fill="${col}"><title>Over ${o + 1}: ${p.r} runs</title></rect>`;
      if (p.r) g += `<text x="${x + bw / 2}" y="${y(p.r) - 4}" text-anchor="middle" class="gv">${p.r}</text>`;
      for (let w = 0; w < p.w; w++) g += `<circle cx="${x + bw / 2}" cy="${y(p.r) + 9 + w * 11}" r="4.5" fill="#fff" stroke="#CC3B3B" stroke-width="2.5"/>`;
    });
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="graph" role="img" aria-label="Runs per over">${g}</svg>`;
}

function wormSvg(m) {
  const c = cricket(m);
  const overs = c.setup.overs || 6;
  // points at the end of each over; a part over ends where the innings stands (e.g. 0.5 overs)
  const lines = c.inns.map((inn) => { let t = 0; return [{ o: 0, v: 0 }, ...inn.perOver.map((p, o) => ({ o: Math.min(o + 1, inn.balls / 6 || o + 1), v: (t += p?.r || 0) }))]; });
  const max = Math.max(10, ...lines.flat().map((p) => p.v), c.inns[1].target || 0);
  const W = 640, H = 260, L = 34, B = 30, T = 14;
  const x = (o) => L + (o / overs) * (W - L - 16);
  const y = (v) => H - B - (v / max) * (H - B - T);
  let g = '';
  const step = Math.max(5, Math.ceil(max / 5 / 5) * 5);
  for (let v = 0; v <= max; v += step) g += `<line x1="${L}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="gt">${v}</text>`;
  for (let o = 0; o <= overs; o++) g += `<text x="${x(o)}" y="${H - 10}" text-anchor="middle" class="gt">${o}</text>`;
  if (c.inns[1].target) g += `<line x1="${L}" x2="${W - 6}" y1="${y(c.inns[1].target)}" y2="${y(c.inns[1].target)}" class="gtarget"/><text x="${W - 8}" y="${y(c.inns[1].target) - 5}" text-anchor="end" class="gt">Target ${c.inns[1].target}</text>`;
  c.inns.forEach((inn, i) => {
    const pts = lines[i];
    if (pts.length < 2) return;
    const col = teamById(m[inn.side])?.color || (i ? '#C29537' : '#025B6A');
    g += `<polyline points="${pts.map((p) => `${x(p.o)},${y(p.v)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>`;
    pts.forEach((p, k) => { if (k) g += `<circle cx="${x(p.o)}" cy="${y(p.v)}" r="4" fill="${col}"><title>After ${oversText(Math.round(p.o * 6))} overs: ${p.v}</title></circle>`; });
    inn.perOver.forEach((p, o) => { for (let w = 0; w < (p?.w || 0); w++) g += `<circle cx="${x(pts[o + 1].o)}" cy="${y(pts[o + 1].v) - 10 - w * 10}" r="4.5" fill="#fff" stroke="#CC3B3B" stroke-width="2.5"/>`; });
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="graph" role="img" aria-label="Runs after each over">${g}</svg>`;
}

function graphsPanel(m) {
  const c = cricket(m);
  if (!c.inns.some((inn) => inn.perOver.length)) return '<p class="muted">The graphs appear after the first ball.</p>';
  const legend = `<div class="g-legend">${c.inns.map((inn) => { const t = teamById(m[inn.side]); return t ? `<span style="${teamVars(t)}"><span class="swatch"></span> Team ${esc(t.name)}</span>` : ''; }).join('')}<span><span class="wk-dot"></span> Wicket</span></div>`;
  const bound = c.inns.map((inn) => {
    const t = teamById(m[inn.side]);
    const f4 = inn.bat.reduce((n, b) => n + b.f4, 0), f6 = inn.bat.reduce((n, b) => n + b.f6, 0);
    const dots = inn.log.filter((e) => e.t === 'ball' && !e.x && !e.r && !e.w).length;
    return t && inn.log.length ? `<div class="bt" style="${teamVars(t)}"><b class="team-ink">${esc(t.name)}</b><span><b>${f4}</b> four${f4 === 1 ? '' : 's'}</span><span><b>${f6}</b> six${f6 === 1 ? '' : 'es'}</span><span><b>${dots}</b> dot ball${dots === 1 ? '' : 's'}</span><span><b>${extrasTotal(inn)}</b> extras</span></div>` : '';
  }).join('');
  return `${legend}
    <div class="grid-2 graphs">
      <div><h3 class="mini-head">Manhattan · runs per over</h3>${manhattanSvg(m)}</div>
      <div><h3 class="mini-head">Worm · runs after each over</h3>${wormSvg(m)}</div>
    </div>
    <div class="bt-row">${bound}</div>`;
}

// Big FOUR / SIX / WICKET flash, stadium sounds and calls (English and Kannada, 50:50)
// on every screen watching a live match (no voice on the scorer's own phone).
// Every call picks a different line each time: Bengaluru gully slang, player names, friendly teasing.
const KN_TEAM = { red: 'ಕೆಂಪು', blue: 'ನೀಲಿ', purple: 'ನೇರಳೆ', yellow: 'ಹಳದಿ', green: 'ಹಸಿರು', orange: 'ಕಿತ್ತಳೆ' };
const KN_GAME = { Cricket: 'ಕ್ರಿಕೆಟ್', Badminton: 'ಬ್ಯಾಡ್ಮಿಂಟನ್', Chess: 'ಚೆಸ್', Carrom: 'ಕೇರಂ' };
const knTeam = (id) => { const n = teamById(id)?.name || ''; return `${KN_TEAM[n.toLowerCase()] || n} ತಂಡ`; };
const enTeam = (id) => `Team ${teamById(id)?.name || ''}`;

// {b} batter, {w} bowler, {f} fielder, {t}/{tk} team in English/Kannada, {n}, {need}, {left}, {r}, {wk}, {target}
const LINES = {
  // Best-of set: funny office/Bengaluru banter. Every line is pre-recorded (see voice/).
  four: {
    en: ['Four! Sakkath shot guru!', 'Four! Faster than an IT refund!', 'Four! The fielder is still looking for it!', 'Four! Finds the gap like an auto in Silk Board traffic!', 'Boundary! Even the partner is impressed!', 'Four! No GST applicable on this shot!', 'Cracking shot! Four runs!', 'Four! Chindi shot maga!'],
    kn: ['ಫೋರ್! ಸಕ್ಕತ್ ಶಾಟ್ ಗುರು!', 'ಬೌಂಡರಿ! ಐಟಿ ರಿಫಂಡ್‌ಗಿಂತ ಫಾಸ್ಟ್ ಗುರು!', 'ಫೀಲ್ಡರ್ ಇನ್ನೂ ಬಾಲ್ ಹುಡುಕ್ತಿದ್ದಾರೆ!', 'ಚಿಂದಿ ಶಾಟ್ ಮಗಾ! ಫೋರ್!', 'ಫೋರ್! ಮ್ಯಾನೇಜರ್ ಮುಖದಲ್ಲಿ ನಗು ನೋಡಿ!'],
  },
  six: {
    en: ['Six! Somebody call ISRO, we have a new satellite!', 'Six! That ball has reached Electronic City!', 'Bombat six maga!', 'Six! Even Namma Metro could not catch it!', 'Six! That shot needs board approval!', 'Hodi maga! And he has! Six!', 'Six! Bigger than our year-end workload!', 'Monster hit! Six!'],
    kn: ['ಸಿಕ್ಸ್ ಮಗಾ! ಏನ್ ಹೊಡೆದ್ರು ಗುರು!', 'ಸಿಕ್ಸ್! ತಲೆ ಕೆಟ್ಟೋಯ್ತು!', 'ಬೊಂಬಾಟ್ ಸಿಕ್ಸ್ ಮಗಾ!', 'ಹೊಡಿ ಮಗಾ! ಸಿಕ್ಸ್!', 'ಬಾಲ್ ವಿಧಾನಸೌಧ ಮೇಲೆ ಹೋಯ್ತು ಗುರು!', 'ನಮ್ ಮೆಟ್ರೋನೂ ಅದನ್ನ ಹಿಡಿಯಕ್ಕಾಗಲ್ಲ!'],
  },
  dot: {
    en: ['Dot ball.', 'No run! More waiting than the income tax portal!', 'Beaten! The batter is checking if the bat is broken!', 'Swing and a miss! Lots of air, no ball!', 'Zero runs! Reconciliation is still pending!', 'Big swing! Big miss! Big embarrassment!', 'Dot ball! Even the GST portal responds faster!', 'Well bowled! Nothing there.'],
    kn: ['ಡಾಟ್ ಬಾಲ್.', 'ರನ್ ಇಲ್ಲ ಗುರು!', 'ಬೀಟ್ ಆದ್ರು!', 'ಅಯ್ಯೋ ಮಗಾ, ರನ್ನೂ ಆಡಿಟ್‌ಗೆ ಹೋಯ್ತಾ?', 'ಬ್ಯಾಟ್ ಬೀಸಿದ್ರು, ಬಾಲ್ ಸಿಗ್ಲಿಲ್ಲ!'],
  },
  one: {
    en: ['Single.', 'Just the one.', 'Quick single! No client confirmation needed!', 'One run! The ledger finally moves!', 'Tip and run! One!'],
    kn: ['ಒಂದ್ ರನ್.', 'ಸಿಂಗಲ್ ತಗೊಂಡ್ರು.', 'ಒಂದ್ ರನ್, ಲೆಕ್ಕಕ್ಕೆ ಜಮಾ!'],
  },
  two: {
    en: ['Two runs.', 'Two runs! Double entry in the books!', 'Good running! Two!', 'Two! Faster than a client payment!'],
    kn: ['ಎರಡ್ ರನ್.', 'ಎರಡ್ ರನ್! ಸಕ್ಕತ್ ಓಡಿದ್ರು!'],
  },
  three: {
    en: ['Three runs!', 'Three! Somebody give them an energy drink!', 'Three runs! Mileage claim approved!'],
    kn: ['ಮೂರ್ ರನ್!', 'ಮೂರ್ ರನ್! ಫುಲ್ ಜೋಶ್!'],
  },
  byes: {
    en: ['Byes! The keeper is looking at the sky!', 'Byes! Keeper, wake up please!'],
    kn: ['ಬೈ! ಕೀಪರ್ ಮಿಸ್ ಮಾಡಿದ್ರು!'],
  },
  freeHit: {
    en: ['Free hit!', 'Free hit! Hodi maga!', 'Free hit! No TDS on this shot!', 'Free hit! The crowd wants a six!'],
    kn: ['ಫ್ರೀ ಹಿಟ್!', 'ಫ್ರೀ ಹಿಟ್ ಮಗಾ! ಹೊಡಿ!', 'ಫ್ರೀ ಹಿಟ್! ಟ್ಯಾಕ್ಸ್ ಫ್ರೀ ಚಾನ್ಸ್ ಗುರು!'],
  },
  twoInTwo: {
    en: ['Back to back!', 'Another one! {b} is on fire!', 'Back to back! Double billing today!', 'Back to back! The bowler needs a hug!'],
    kn: ['ಬ್ಯಾಕ್ ಟು ಬ್ಯಾಕ್ ಮಗಾ!', 'ಬಿಡ್ತಾನೇ ಇಲ್ಲ ಗುರು!'],
  },
  bowled: {
    en: ['Bowled him!', 'Timber!', 'Clean bowled! The stumps have closed the audit!', 'Bowled! The pavilion is that way!', 'Bowled! No appeal against this assessment!'],
    kn: ['ಕ್ಲೀನ್ ಬೌಲ್ಡ್!', 'ಬೌಲ್ಡ್! ಆಡಿಟ್ ಕ್ಲೋಸ್ ಗುರು!', 'ಬೌಲ್ಡ್! ಸ್ಟಂಪ್ ಹಾರೋಯ್ತು!'],
  },
  caught: {
    en: ['Caught!', 'Caught by {f}!', 'Taken! What a catch!', 'Safe hands, like a bank locker!'],
    kn: ['ಕ್ಯಾಚ್! ಔಟ್!', 'ಸಕ್ಕತ್ ಕ್ಯಾಚ್ ಗುರು!', 'ಕ್ಯಾಚ್ ಹಿಡಿದ್ರು! ಬೋನಸ್ ಕೊಡ್ಬೇಕು!'],
  },
  lbw: {
    en: ['L B W!', 'L B W! The appeal has been accepted!'],
    kn: ['ಎಲ್ ಬಿ ಡಬ್ಲ್ಯೂ! ಔಟ್!'],
  },
  runout: {
    en: ['Run out!', 'Run out! Yes, no, sorry! Classic!', 'Run out! Communication failed like a client follow-up!'],
    kn: ['ರನ್ ಔಟ್!', 'ಅಯ್ಯೋ ಶಿವನೇ! ರನ್ ಔಟ್!'],
  },
  stumped: {
    en: ['Stumped!', 'Stumped! No extension granted!'],
    kn: ['ಸ್ಟಂಪ್ ಔಟ್!'],
  },
  out: {
    en: ['Out!', 'Gone! Walk back, boss!', 'Wicket! The audit has found an exception!'],
    kn: ['ಔಟ್!', 'ಔಟ್ ಗುರು! ಹೋಗಿ ಕೂತ್ಕೊಳ್ಳಿ!'],
  },
  hattrick: {
    en: ['Hat-trick! Unbelievable!', 'Hat-trick! Triple entry performance!'],
    kn: ['ಹ್ಯಾಟ್ರಿಕ್! ನಂಬಕ್ಕಾಗ್ತಿಲ್ಲ ಗುರು!'],
  },
  wide: {
    en: ['Wide!', 'Ayyo! Wide!', 'Wide! That was going to Mysore!', 'Wide! The ball has gone to another branch!', 'Wide! Free run, no invoice required!', 'Wide again? Aim for the stumps please!'],
    kn: ['ವೈಡ್!', 'ಅಯ್ಯೋ! ವೈಡ್!', 'ವೈಡ್ ಗುರು! ಬಾಲ್ ಬೇರೆ ಬ್ರಾಂಚ್‌ಗೆ ಹೋಯ್ತು!', 'ಮತ್ತೆ ವೈಡಾ?'],
  },
  noball: {
    en: ['No ball!', 'Overstepped! No ball!', 'No ball! That is a non-compliant delivery!', 'No ball! The umpire has issued a show cause notice!'],
    kn: ['ನೋ ಬಾಲ್!', 'ನೋ ಬಾಲ್! ಕಾಲು ಲೈನ್ ದಾಟ್ತು ಗುರು!'],
  },
  dots: {
    en: ['Three dots in a row!', 'Pressure building! The cooker is about to whistle!', 'Three dots! Please escalate to the partner!'],
    kn: ['ಮೂರ್ ಡಾಟ್ ಬಾಲ್!', 'ಮೂರ್ ಡಾಟ್, ಮೂರ್ ಕೆಲ್ಸ ಬಾಕಿ!'],
  },
  maiden: {
    en: ['Maiden over! Zero revenue, perfect control!'],
    kn: ['ಮೇಡನ್ ಓವರ್ ಗುರು!'],
  },
  overEnd: {
    en: ['End of the over.', 'That is the over.', 'Over closed! Books temporarily balanced!'],
    kn: ['ಓವರ್ ಮುಗೀತು.', 'ಓವರ್ ಮುಗೀತು, ಫೈಲ್ ಕ್ಲೋಸ್!'],
  },
  overBig: {
    en: ['Expensive over! The budget has exploded!', 'Expensive over!'],
    kn: ['ದುಬಾರಿ ಓವರ್! ಬಜೆಟ್ ಮೀರೋಯ್ತು!'],
  },
  overTight: {
    en: ['Tight over! Bombat bowling!', 'Cheap over! The finance department is very happy!'],
    kn: ['ಸಕ್ಕತ್ ಬೌಲಿಂಗ್ ಗುರು!'],
  },
  overWicket: {
    en: ['Great over from {w}!', 'Wicket over! Great bowling!'],
    kn: ['ಸಕ್ಕತ್ ಓವರ್!'],
  },
  needs: {
    en: ['{need} needed off {left}.', '{need} to win.'],
    kn: ['{left} ಬಾಲ್‌ಗೆ {need} ರನ್ ಬೇಕು.', '{need} ರನ್ ಬೇಕು.'],
  },
  lastOver: {
    en: ['Last over! {need} needed!', 'Final over! Final audit! Final verdict!'],
    kn: ['ಲಾಸ್ಟ್ ಓವರ್! {need} ರನ್ ಬೇಕು!', 'ಫುಲ್ ಟೆನ್ಶನ್ ಮಗಾ! ಲಾಸ್ಟ್ ಓವರ್!'],
  },
  walkin: {
    en: ['Here comes {b}!', 'New batter walks in! The appraisal starts now!'],
    kn: ['ಹೊಸ ಬ್ಯಾಟರ್ ಬಂದ್ರು!'],
  },
  nearFifty: {
    en: ['Fifty is close!'],
    kn: ['ಫಿಫ್ಟಿ ಹತ್ರ ಬಂತು!'],
  },
  partnership: {
    en: ['{n} run partnership!'],
    kn: ['{n} ರನ್ ಪಾರ್ಟ್ನರ್‌ಶಿಪ್!'],
  },
  twentyfive: {
    en: ['{b} moves to 25!', 'Quarter century! Better than our quarterly results!'],
    kn: ['ಇಪ್ಪತ್ತೈದ್ ರನ್!'],
  },
  fifty: {
    en: ['Fifty for {b}! Take a bow!', 'Half century! Half-year appraisal done!'],
    kn: ['ಫಿಫ್ಟಿ! ಚಿಂದಿ ಬ್ಯಾಟಿಂಗ್ ಗುರು!'],
  },
  twoWkts: {
    en: ['Two for {w}!', 'Two wickets now!'],
    kn: ['ಎರಡ್ ವಿಕೆಟ್!'],
  },
  threeWkts: {
    en: ['Three for {w}! Superb!'],
    kn: ['ಮೂರ್ ವಿಕೆಟ್! ಸೂಪರ್!'],
  },
  innings: {
    en: ['End of the innings. Target {target}!', 'Innings over! Big chase coming up!'],
    kn: ['ಇನ್ನಿಂಗ್ಸ್ ಮುಗೀತು. ಗೆಲ್ಲಕ್ಕೆ {target} ರನ್ ಬೇಕು.', 'ಇನ್ನಿಂಗ್ಸ್ ಮುಗೀತು!'],
  },
  gamePoint: {
    en: ['Game point!', 'Game point {t}!'],
    kn: ['ಗೇಮ್ ಪಾಯಿಂಟ್!'],
  },
  matchPoint: {
    en: ['Match point!', 'Match point {t}!'],
    kn: ['ಮ್ಯಾಚ್ ಪಾಯಿಂಟ್!'],
  },
  kickoff: {
    en: ['{tA} versus {tB}. Let us play!', '{game} is live!'],
    kn: ['{gameKn} ಶುರು ಆಯ್ತು!'],
  },
  kickoffCricket: {
    en: ['Welcome to the biggest office cricket showdown!', 'Forget Form 16! Today it is sixes and wickets!', 'Today the only deadline is six overs!'],
    kn: ['ಇವತ್ತು ಆಡಿಟ್ ಇಲ್ಲ, ಕ್ರಿಕೆಟ್ ಮಾತ್ರ ಗುರು!', 'ಡೆಡ್‌ಲೈನ್ ಬಿಡಿ, ಸಿಕ್ಸ್ ಹೊಡಿಯೋ ಟೈಮ್!'],
  },
  win: {
    en: ['{t} win! Well played!', '{t} win it! Party tonight maga!', '{t} have closed the books in style!'],
    kn: ['{tk} ಗೆದ್ರು! ಸಕ್ಕತ್!', '{tk}ಕ್ಕೆ ಜೋರಾಗಿ ಚಪ್ಪಾಳೆ!'],
  },
  draw: {
    en: ['It is a draw!', 'Match tied! Even the auditor needs clarification!'],
    kn: ['ಮ್ಯಾಚ್ ಡ್ರಾ!', 'ಟೈ ಆಯ್ತು! ಲೆಕ್ಕ ಬ್ಯಾಲೆನ್ಸ್ ಗುರು!'],
  },
  champion: {
    en: ['{t} are the {game} champions!'],
    kn: ['{tk} {gameKn} ಚಾಂಪಿಯನ್ಸ್!'],
  },
  overall: {
    en: ['{t} are the overall champions! What a day!'],
    kn: ['{tk} ಓವರಾಲ್ ಚಾಂಪಿಯನ್ಸ್!'],
  },
};
// A different line every time: never the same one twice in a row.
const lastLine = {};
function pickLine(key, lang) {
  const list = LINES[key]?.[lang] || [];
  if (!list.length) return '';
  const k = `${key}.${lang}`;
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === lastLine[k]) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  lastLine[k] = i;
  return list[i];
}
const fill = (text, v) => text.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
const scorerScreen = () => where().section === 'score';
// The next ball's likely lines are picked and loaded in advance (prepBall), then used here.
const prepped = new Map();
const prepSig = (key, lang, v) => `${key}.${lang}|${v.b}|${v.w}|${v.n ?? ''}`;
function cheer(key, vars = {}, opts = {}) {
  if (scorerScreen() && !opts.force) return;
  const pick = (lang) => { const k = prepSig(key, lang, vars); const t = prepped.get(k); prepped.delete(k); return t || voiceLine(key, lang, vars); };
  sfx.call(pick('en'), pick('kn'), opts);
}
let prepKey = '';
function prepBall(matches) {
  if (!sfx.on || sfx.crLang === 'off' || scorerScreen()) return;
  const m = (matches || []).find((x) => x.game === 'Cricket' && x.status === 'live' && x.sheet?.setup?.bat);
  if (!m) return;
  const c = cricket(m), inn = c.cur;
  if (!inn?.s || !inn.bowler) return;
  const sig = `${m.id}|${inn.s}|${inn.bowler}|${m.sheet.ev.length}`;
  if (sig === prepKey) return;
  prepKey = sig;
  prepped.clear();
  const v = { b: first(inn.s), w: first(inn.bowler), f: 'the fielder', t: enTeam(m[inn.side]), tk: knTeam(m[inn.side]) };
  const keys = [['dot', v], ['one', { ...v, n: 1, s: '' }], ['two', { ...v, n: 2, s: 's' }], ['four', v], ['six', v], ['wide', v], ['noball', v], ['bowled', v], ['out', v]];
  for (const [key, vars] of keys) {
    for (const lang of ['en', 'kn']) {
      const text = voiceLine(key, lang, vars);
      if (text) { prepped.set(prepSig(key, lang, vars), text); sfx.preload(text, lang); }
    }
  }
}
// A line that has a recorded (natural) voice clip, tried in random order, never the same twice in a row.
function voiceLine(key, lang, vars = {}) {
  const list = LINES[key]?.[lang] || [];
  const k = `${key}.${lang}`;
  const start = Math.floor(Math.random() * list.length);
  for (let j = 0; j < list.length; j++) {
    const i = (start + j) % list.length;
    if (list.length > 1 && i === lastLine[k] && j < list.length - 1) continue;
    const text = fill(list[i], vars);
    if (sfx.hasClip(text, lang)) { lastLine[k] = i; return text; }
  }
  return '';
}
const call = (en, kn, opts) => { if (!scorerScreen()) sfx.call(en, kn, opts); };

const alertSeen = new Map();
function cricketAlerts(matches) {
  let flash = null;
  (matches || []).forEach((m) => {
    if (!m.sheet?.setup) return;
    const n = m.sheet.ev?.length || 0;
    const seen = alertSeen.get(m.id);
    alertSeen.set(m.id, n);
    if (seen === undefined || n <= seen || m.status !== 'live') return;
    if (m.game === 'Badminton') {
      const r = rally(m);
      const last = m.sheet.ev[n - 1];
      if (r.point && last?.t === 'pt' && r.point.side === last.w) cheer(r.point.match ? 'matchPoint' : 'gamePoint', { t: enTeam(m[r.point.side]) }, { interrupt: true, big: r.point.match });
      return;
    }
    if (m.game !== 'Cricket' || !m.sheet.setup.bat) return;
    const c = cricket(m);
    const last = m.sheet.ev[n - 1];
    const overs = c.setup.overs || 6;
    // a new batter walks in after a wicket
    if (last?.t === 'bat') {
      const inn = c.cur;
      if (inn.balls || inn.wkts) { sfx.play('walkin'); cheer('walkin', { b: first(last.id) }); }
      return;
    }
    if (last?.t !== 'ball') return;
    const inn = [...c.inns].reverse().find((x) => x.log.some((e) => e.t === 'ball'));
    if (!inn) return;
    const chase = inn === c.inns[1];
    const balls = inn.log.filter((e) => e.t === 'ball');
    const e = balls[balls.length - 1];
    const prev = balls[balls.length - 2];
    const v = { b: first(e.bat), w: first(e.bowler), f: e.f ? first(e.f) : 'the fielder', t: enTeam(m[inn.side]), tk: knTeam(m[inn.side]) };
    const boundary = (x) => x && !x.x && !x.w && (x.r === 4 || x.r === 6);
    const dot = (x) => x && !x.x && !x.w && !x.r;
    let kind = null;
    let spoke = false;
    if (e.w) {
      kind = 'wicket';
      sfx.play('wicket');
      const mine = balls.filter((x) => x.bowler === e.bowler && !x.x);
      const hat = mine.length >= 3 && mine.slice(-3).every((x) => x.w && ['bowled', 'caught', 'lbw', 'stumped', 'hitwicket'].includes(x.w));
      v.b = first(e.out);
      if (hat) {
        kind = 'hattrick';
        setTimeout(() => sfx.play('milestone'), 600);
        cheer('hattrick', v, { interrupt: true, big: true, delay: 450 });
      } else cheer(LINES[e.w] ? e.w : 'out', v, { interrupt: true, big: true, delay: 300 });
      spoke = true;
      const bw = inn.bowl.find((x) => x.id === e.bowler);
      if (!hat && bw && [2, 3].includes(bw.w) && ['bowled', 'caught', 'lbw', 'stumped', 'hitwicket'].includes(e.w)) {
        if (bw.w === 3) setTimeout(() => sfx.play('milestone'), 1800);
        cheer(bw.w === 3 ? 'threeWkts' : 'twoWkts', v, { big: bw.w === 3 });
      }
    } else if (e.x === 'wd' || e.x === 'nb') {
      sfx.play(e.x === 'wd' ? 'wide' : 'noball');
      cheer(e.x === 'wd' ? 'wide' : 'noball', v, { interrupt: true, delay: e.x === 'wd' ? 300 : 450 }); // after the buzzer / siren starts
      if (e.x === 'nb') { // the next ball is a free hit
        setTimeout(() => sfx.play('freehit'), 1700);
        cheer('freeHit', v, { big: true });
        flash = { kind: 'freehit', e, inn, m };
      }
      spoke = true;
    } else if (e.r === 6 || e.r === 4) {
      kind = e.r === 6 ? 'six' : 'four';
      sfx.play(kind);
      if (boundary(prev)) { setTimeout(() => sfx.play('streak'), 1400); cheer('twoInTwo', v, { interrupt: true, big: true, delay: 250 }); } else cheer(kind, v, { interrupt: true, big: kind === 'six', delay: 250 });
      spoke = true;
    } else {
      sfx.play(dot(e) ? 'dot' : 'bat'); // a funny sound for every dot ball
      const d = balls.slice(-4);
      if (dot(e) && d.length >= 3 && d.slice(-3).every(dot) && !(d.length === 4 && dot(d[0]))) { sfx.play('streak'); cheer('dots', v, { interrupt: true, delay: 250 }); } else {
        const runs = e.x ? (e.xr || 0) : e.r;
        const key = e.x === 'b' || e.x === 'lb' ? 'byes' : dot(e) ? 'dot' : runs === 1 ? 'one' : runs === 2 ? 'two' : runs === 3 ? 'three' : 'two';
        cheer(key, { ...v, n: runs, s: runs === 1 ? '' : 's' }, { interrupt: true, delay: key === 'dot' ? 300 : 80 }); // a beat after the sound
      }
      spoke = true;
    }
    // batter milestones with this ball
    const b = inn.bat.find((x) => x.id === e.bat);
    if (b && !e.x && !e.w) {
      if (b.r >= 50 && b.r - e.r < 50) { setTimeout(() => sfx.play('milestone'), 900); cheer('fifty', v, { big: true }); spoke = true; kind = kind === 'six' || kind === 'four' || !kind ? 'fifty' : kind; } else if (b.r >= 25 && b.r - e.r < 25) { cheer('twentyfive', v); spoke = true; } else if (b.r >= 40 && b.r < 50 && b.r - e.r < 40) cheer('nearFifty', { ...v, k: 50 - b.r });
    }
    if (!e.w && inn.s && inn.n) { // partnership milestones
      const pr = inn.part.r, before = pr - (e.total || 0);
      const mark = [50, 25].find((k) => pr >= k && before < k);
      if (mark) cheer('partnership', { b: first(inn.s), b2: first(inn.n), n: mark });
    }
    const left = overs * 6 - inn.balls;
    const need = chase ? Math.max(0, inn.target - inn.runs) : 0;
    const overDone = !e.x && inn.balls % 6 === 0 && inn.balls > 0;
    // the first innings ends with this ball
    if (inn === c.inns[0] && inn.closed && !c.done) {
      const t2 = m[c.inns[1].side];
      cheer('innings', { t: enTeam(m[inn.side]), r: inn.runs, wk: inn.wkts, t2: enTeam(t2), tk2: knTeam(t2), target: inn.runs + 1, overs }, { big: true });
    } else if (overDone && !inn.closed) {
      const po = inn.perOver[Math.floor((inn.balls - 1) / 6)];
      const maiden = po && po.r === 0 && inn.overs[inn.overs.length - 1]?.balls.length === 6;
      // one line for the whole over: how it went and the score (or what is needed)
      if (maiden) { sfx.play('streak'); cheer('maiden', v); } else if (po) {
        const bwr = inn.bowl.find((x) => x.id === e.bowler);
        const ov = { t: v.t, tk: v.tk, r: inn.runs, wk: inn.wkts, off: po.r, w: v.w, wk2: bwr?.w || 0 };
        cheer(po.r >= 14 ? 'overBig' : ov.wk2 && po.r <= 10 ? 'overWicket' : po.r <= 4 ? 'overTight' : 'overEnd', ov);
      }
      if (chase && left === 6 && need > 0) {
        setTimeout(() => sfx.play('tension'), 900);
        cheer('lastOver', { t: v.t, need, left }, { big: true });
      } else if (chase && need > 0) cheer('needs', { t: v.t, need, left, rrr: (need * 6 / left).toFixed(1) });
    } else if (chase && !inn.closed && left <= 6 && need > 0 && need <= 24 && !kind) {
      // last over of a chase: the equation after every ball
      cheer('needs', { t: v.t, need, left, rrr: (need * 6 / left).toFixed(1) });
    }
    if (kind) flash = { kind, e, inn, m };
  });
  if (!flash || scorerScreen()) return; // animations are for viewers, never the scorer's phone
  playAnim(flash);
}

// ── Viewer animations with the players' photos ─────
const HOW_SHORT = { bowled: 'bowled', caught: 'caught', lbw: 'LBW', runout: 'run out', stumped: 'stumped', hitwicket: 'hit wicket' };
const photo = (id, cls = '') => avatar(playerById(id), `anim-photo ${cls}`);
const rnd = (a, b) => a + Math.random() * (b - a);
const stumps = (cls = '', delay = 0) => `<div class="stumps ${cls}" style="animation-delay:${delay}s">
  <i class="st s1"></i><i class="st s2"></i><i class="st s3"></i><i class="bail b1" style="animation-delay:${delay + 0.25}s"></i><i class="bail b2" style="animation-delay:${delay + 0.25}s"></i></div>`;
const BUZZ = { six: [90, 60, 90, 60, 250], four: [120, 60, 120], wicket: [300, 120, 300], hattrick: [300, 100, 300, 100, 300], fifty: [80, 50, 80, 50, 80, 50, 300], freehit: [60, 40, 60] };
function playAnim(a) {
  if (matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(BUZZ[a.kind] || 100); // the phone buzzes (Android)
  const batT = teamById(a.m[a.inn.side]);
  const bowlT = teamById(a.m[a.inn.side === 'a' ? 'b' : 'a']);
  const e = a.e;
  const score = `Team ${esc(batT?.name)} ${e.runs}/${e.wkts}`;
  let html = '';
  let ms = 3200;
  let vars = batT ? teamVars(batT) : '';
  if (a.kind === 'six') {
    ms = 3800;
    const rain = Array.from({ length: 34 }, (_, i) => {
      const ball = i % 3 === 0;
      return `<span class="drop ${ball ? 'ball-r' : 'six-d'}" style="left:${rnd(0, 98).toFixed(1)}%;animation-delay:${rnd(0, 1.4).toFixed(2)}s;animation-duration:${rnd(1.6, 2.8).toFixed(2)}s;font-size:${rnd(28, 72).toFixed(0)}px;--rot:${(ball ? rnd(-300, 300) : rnd(-45, 45)).toFixed(0)}deg">${ball ? '' : '6'}</span>`;
    }).join('');
    html = `<div class="rain">${rain}</div>
      <div class="anim-center">${photo(e.bat, 'dance')}<div class="crf-big">SIX!</div><div class="crf-who">${esc(pname(e.bat))}</div><div class="crf-sc">${score}</div></div>`;
  } else if (a.kind === 'four') {
    html = `<div class="rope"></div><div class="streak"><span class="ball-r"></span></div>
      <div class="anim-center slide-in">${photo(e.bat, 'pop')}<div class="crf-big">FOUR!</div><div class="crf-who">${esc(pname(e.bat))}</div><div class="crf-sc">${score}</div></div>`;
  } else if (a.kind === 'wicket' || a.kind === 'hattrick') {
    ms = 3800;
    vars = bowlT ? teamVars(bowlT) : vars;
    const hat = a.kind === 'hattrick';
    html = `<div class="anim-center">
        <div class="stumps-row">${hat ? stumps('', 0) + stumps('', 0.45) + stumps('', 0.9) : stumps('', 0)}</div>
        <div class="wk-pair">
          <div class="wk-out">${photo(e.out, 'falling')}<div class="wk-name">${esc(first(e.out))} · ${HOW_SHORT[e.w] || 'out'}</div></div>
          <div class="wk-bowler">${photo(e.bowler, 'dance')}<div class="wk-name">${esc(first(e.bowler))}${hat ? ' · 3 in 3!' : ''}</div></div>
        </div>
        <div class="crf-big">${hat ? 'HAT-TRICK!' : 'WICKET!'}</div><div class="crf-sc">${score}</div></div>`;
    if (hat) setTimeout(() => confetti([bowlT?.color || '#C29537', '#C29537', '#ffffff']), 1300);
  } else if (a.kind === 'fifty') {
    ms = 3800;
    html = `<div class="anim-center">${photo(e.bat, 'dance glow')}<div class="crf-big fifty-n">50</div><div class="crf-who">Fifty for ${esc(pname(e.bat))}!</div><div class="crf-sc">${score}</div></div>`;
    setTimeout(() => confetti([batT?.color || '#C29537', '#C29537', '#ffffff']), 200);
  } else if (a.kind === 'freehit') {
    html = `<svg class="bolt" viewBox="0 0 64 120" aria-hidden="true"><path d="M38 0 6 70h24l-8 50 36-76H34z" fill="#F5C518" stroke="#112424" stroke-width="3"/></svg>
      <div class="anim-center"><div class="crf-big">FREE HIT!</div><div class="crf-who">No ball by ${esc(pname(e.bowler))}</div><div class="crf-sc">Next ball: only a run out counts</div></div>`;
  }
  document.getElementById('cr-flash')?.remove();
  const el = document.createElement('div');
  el.id = 'cr-flash';
  el.className = a.kind;
  el.style.cssText = vars;
  el.innerHTML = html;
  document.body.append(el);
  setTimeout(() => el.remove(), ms);
}

// ── Rules of every game (from the Sports Rules 2027, Chess and Carrom documents) ──
const GAME_RULES = {
  Chess: {
    when: 'Wed 6 Jan · from 6:00 pm · MCA Office',
    blocks: [
      ['Format', [
        '4 teams with 5 players each (20 players in all).',
        'A league of 10 matches (see Fixtures), then a 3rd-place match and the Final.',
        'Each player plays one game in the league.',
      ]],
      ['Scoring', [
        'Win = 1 point, draw = ½ point, loss = 0.',
        'The two teams with the highest total score play the Final; the other two play for 3rd place.',
      ]],
      ['Tie-breaks', [
        'Two teams level: each team nominates one player for a tie-break game.',
        'Three teams level: each plays the other two (5 minutes per player); the top two go through. Repeat until two teams qualify.',
        'No player plays a second tie-break game until all 5 players of the team have played.',
      ]],
      ['Final & 3rd place', [
        'A draw: the team with the higher league score wins.',
        'If the league scores are also equal: one more game, 5 minutes per player.',
      ]],
      ['Time & toss', [
        '10 minutes per player for league games, the 3rd-place match and the Final.',
        'Toss to choose the colour, or to know the opponent who will play.',
      ]],
    ],
  },
  Carrom: {
    when: 'Thu 7 Jan · from 6:00 pm · MCA Office',
    blocks: [
      ['Format', [
        'Doubles: 2 players from each team play together.',
        'Each team plays 10 players. A league of 10 matches (round robin, see Fixtures), then 3rd/4th place and the Final.',
        'No player plays more than 1 league match; teams rotate so all 10 players play. Line-ups are free in the Final and tie-breaks.',
      ]],
      ['Scoring', [
        'White coin = 2 points, black coin = 1 point.',
        'Queen + cover = 5 points, plus the points of the covering coin.',
        'Each match lasts 15 minutes: the team with the higher score at the end wins.',
        'Scores level: the queen and a follow-up coin are placed; the team that pockets both wins.',
      ]],
      ['League table', [
        'Win = 2 points.',
        'Teams level on points: the coin score difference (scored minus conceded) decides.',
        'Still level: a tie-break match; if three teams are level, a mini league between them.',
        'The top 2 play the Final.',
      ]],
      ['Play', [
        'No side and back hits.',
        'The striker must be kept within the line (no half lines).',
        'Toss to choose the first strike, or to know the opponents who will play.',
      ]],
    ],
  },
  Badminton: {
    when: 'Fri 8 Jan · Playsmart Fitness Academy',
    blocks: [
      ['Format', [
        'Doubles, in any combination (men, women or mixed).',
        'Two league rounds: every team plays every other team twice (12 matches), then the 2nd Runner-up match (3rd v 4th) and the Final (1st v 2nd).',
        'Every player must play at least one league match (round 1 or 2).',
      ]],
      ['Scoring', [
        'League matches: one game to 21 points, with deuce and advantage.',
        'Final: 3 sets of 11 points.',
      ]],
      ['Service', [
        'The first serve is from the player on the right side of the court.',
        'Even score: serve from the right. Odd score: serve from the left.',
        'Always a cross-serve.',
        'Toss to choose the side and first service, or to know the opposite pair.',
      ]],
      ['League table', [
        'Ranked by matches won.',
        'Teams level on wins: the points difference over all matches decides.',
        'Still level: a qualifying match of 21 points.',
        'A team whose player is absent (not for an unavoidable reason) loses that match, and the walkover does not count towards points difference.',
      ]],
      ['Extra matches', [
        'If a team is short of players, one player may play a maximum of 2 league matches (not the Final or a qualifying match).',
        'Only one player per team may play twice, and only after every team member has played at least once.',
        'Player names, once given, cannot be changed. The umpire\'s decision is final.',
      ]],
    ],
  },
  Cricket: {
    when: 'Fri 8 Jan · Playsmart Fitness Academy',
    blocks: [
      ['Format', [
        'Semi-final 1: Yellow v Purple (A v C). Semi-final 2: Red v Blue (B v D).',
        'Then the 2nd Runner-up match and the Final.',
        '6 overs a side. A tie is decided by a super over.',
      ]],
      ['Batting', [
        '10 wickets for each batting team; with fewer players, only the available players bat and field.',
        'No player bats twice in a match, except in a super over.',
        'Injured: retire hurt and come back at the fall of a wicket or after a player retires out. A player who retires out cannot bat again.',
      ]],
      ['Bowling', [
        'Bowling action: 1-step stand and throw. Fast bowling is not allowed.',
        'One bouncer per over.',
        'Each player bowls only once in a match (a full over or a baby over), except in a super over.',
        'A baby over (3 balls) may be shared by 2 players in an over.',
        'At least 1 over must be bowled by a female player.',
      ]],
      ['Extras & appeals', [
        'All extras count: byes, leg byes, overthrows, wides and no balls.',
        'A free hit follows every no ball.',
        'The batter can appeal for a fast ball; if the umpire agrees it is a no ball with a free hit. After 3 disallowed appeals a team loses the right to appeal in that match (the umpire may still call it).',
        'A maximum of 11 players may field.',
      ]],
    ],
  },
};
const COMMON_RULES = [
  'If a registered player is absent for an unavoidable reason, other players of the team can play in their place (as each game\'s rules allow).',
  'Any ambiguity is decided by the captains together or by a vote; if the votes are equal, CODE decides.',
  'The umpire\'s or referee\'s decision on the field is final.',
];

// Two pages share one menu item: a switch at the top moves between them.
function pairSwitch(r, sub) {
  const g = gameFromSlug(sub) ? '/' + sub : '';
  const pairs = {
    fixtures: [['fixtures' + g, '📅 Fixtures'], ['results' + g, '🏆 Results']],
    results: [['fixtures' + g, '📅 Fixtures'], ['results' + g, '🏆 Results']],
    leaders: [['leaders', '📊 Leaderboards'], ['awards', '🎖️ Awards']],
    awards: [['leaders', '📊 Leaderboards'], ['awards', '🎖️ Awards']],
  }[r];
  if (!pairs) return '';
  return `<div class="pair-switch">${pairs.map(([href, label]) => `<a href="#/${href}" class="${href.split('/')[0] === r ? 'on' : ''}">${label}</a>`).join('')}</div>`;
}
function gameRulesView(sub) {
  const game = gameFromSlug(sub);
  const nav = subnav('rules', GAME_TABS(['all', '📜 All games']), game ? slug(game) : 'all');
  const card = (g) => {
    const r = GAME_RULES[g];
    return `<section class="card rules-card" id="rules-${slug(g)}">
      <div class="rules-band"><span class="rules-icon">${GAME_ICON[g]}</span><div><h2>${g}</h2><span class="rules-when">📅 ${esc(r.when)}</span></div></div>
      <div class="rules-rows">${r.blocks.map(([h, list], i) => `<div class="rules-row"><div class="rules-label"><span class="rules-num">${i + 1}</span>${esc(h)}</div><ul>${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>
    </section>`;
  };
  return `${nav}
    <div class="page-head">
      <div><div class="kicker">${esc(eventName())}</div><h1>📜 ${game ? `${game} rules` : 'Rules of the games'}</h1></div>
      <div class="row"><a class="btn ghost sm" href="#/points">🏅 Overall points rules</a></div>
    </div>
    ${(game ? [game] : GAMES).map(card).join('')}
    <section class="card panel"><h2>For every game</h2><ul class="rules-common">${COMMON_RULES.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
}

// ── Leaderboards ───────────────────────────────────
function leadersView() {
  const { players, pairs } = playerStats(S);
  const team = ui.lbTeam || '';
  const sport = ui.lbSport || 'All';
  const all = [...players.values()].filter((x) => !team || x.team === team);
  const show = (g) => sport === 'All' || sport === g;
  const cr = all.filter((x) => x.cr.inn || x.cr.bb);
  const top = (list, n = 10) => list.slice(0, n);
  const sr = (x) => (x.cr.b ? (x.cr.r * 100 / x.cr.b).toFixed(1) : '–');
  const econ = (x) => (x.cr.bb ? (x.cr.rc * 6 / x.cr.bb).toFixed(2) : '–');
  const avg = (x) => (x.cr.outs ? (x.cr.r / x.cr.outs).toFixed(1) : x.cr.r ? `${x.cr.r}*` : '–');
  const P = (h, v, num = true) => ({ h, v, num });
  const pl = { h: 'Player', v: (x) => whoCell(x.id) };
  const pm = (x) => `${x.pf - x.pa > 0 ? '+' : ''}${x.pf - x.pa}`;
  const teamTotals = S.teams.filter((t) => !team || t.id === team).map((t) => {
    const xs = [...players.values()].filter((x) => x.team === t.id);
    return { t, f4: xs.reduce((n, x) => n + x.cr.f4, 0), f6: xs.reduce((n, x) => n + x.cr.f6, 0) };
  });
  const maxB = Math.max(1, ...teamTotals.map((x) => x.f4 + x.f6));
  const sports = ['All', ...GAMES];
  const blocks = [];
  if (show('Cricket')) {
    blocks.push(`<h2 class="section-title">🏏 Cricket</h2>
      <div class="aw-grid">
        ${leaders('Most runs', '<span class="cap orange"></span>', top(cr.filter((x) => x.cr.r).sort((a, b) => b.cr.r - a.cr.r || a.cr.b - b.cr.b)), [pl, P('R', (x) => `<b>${x.cr.r}</b>`), P('B', (x) => x.cr.b), P('Avg', avg), P('SR', sr), P('HS', (x) => `${x.cr.hs}${x.cr.hsNo ? '*' : ''}`)], 'No runs yet.')}
        ${leaders('Most wickets', '<span class="cap purple"></span>', top(cr.filter((x) => x.cr.wk).sort((a, b) => b.cr.wk - a.cr.wk || a.cr.rc / a.cr.bb - b.cr.rc / b.cr.bb)), [pl, P('W', (x) => `<b>${x.cr.wk}</b>`), P('O', (x) => oversText(x.cr.bb)), P('R', (x) => x.cr.rc), P('Econ', econ), P('Best', (x) => (x.cr.best ? `${x.cr.best.w}/${x.cr.best.r}` : '–'))], 'No wickets yet.')}
        ${leaders('Most sixes', '💥', top(cr.filter((x) => x.cr.f6).sort((a, b) => b.cr.f6 - a.cr.f6 || b.cr.f4 - a.cr.f4)), [pl, P('6s', (x) => `<b>${x.cr.f6}</b>`), P('4s', (x) => x.cr.f4), P('R', (x) => x.cr.r)], 'No sixes yet.')}
        ${leaders('Most fours', '🎯', top(cr.filter((x) => x.cr.f4).sort((a, b) => b.cr.f4 - a.cr.f4 || b.cr.f6 - a.cr.f6)), [pl, P('4s', (x) => `<b>${x.cr.f4}</b>`), P('6s', (x) => x.cr.f6), P('R', (x) => x.cr.r)], 'No fours yet.')}
        ${leaders('Best strike rate', '⚡', top(cr.filter((x) => x.cr.b >= 6).sort((a, b) => b.cr.r / b.cr.b - a.cr.r / a.cr.b)), [pl, P('SR', (x) => `<b>${sr(x)}</b>`), P('R', (x) => x.cr.r), P('B', (x) => x.cr.b)], 'Needs at least 6 balls faced.')}
        ${leaders('Best economy', '🧊', top(cr.filter((x) => x.cr.bb >= 6).sort((a, b) => a.cr.rc / a.cr.bb - b.cr.rc / b.cr.bb)), [pl, P('Econ', (x) => `<b>${econ(x)}</b>`), P('O', (x) => oversText(x.cr.bb)), P('W', (x) => x.cr.wk)], 'Needs at least 1 over bowled.')}
        ${leaders('Best fielder', '🧤', top(cr.filter((x) => x.cr.ct + x.cr.st + x.cr.ro).sort((a, b) => (b.cr.ct + b.cr.st + b.cr.ro) - (a.cr.ct + a.cr.st + a.cr.ro))), [pl, P('Ct', (x) => `<b>${x.cr.ct}</b>`), P('St', (x) => x.cr.st), P('RO', (x) => x.cr.ro)], 'No catches or run-outs yet.')}
        ${leaders('Impact points', '🌟', top(cr.filter((x) => x.cr.impact).sort((a, b) => b.cr.impact - a.cr.impact)), [pl, P('Pts', (x) => `<b>${x.cr.impact}</b>`), P('R', (x) => x.cr.r), P('W', (x) => x.cr.wk)], 'Player of the series race: 1 per run, 20 per wicket, 10 per catch or run-out.')}
      </div>`);
  }
  if (show('Badminton')) {
    blocks.push(`<h2 class="section-title">🏸 Badminton</h2><div class="aw-grid">
      ${leaders('Most wins', '🏸', top(all.filter((x) => x.bad.p).sort((a, b) => b.bad.w - a.bad.w || (b.bad.pf - b.bad.pa) - (a.bad.pf - a.bad.pa))), [pl, P('P', (x) => x.bad.p), P('W', (x) => `<b>${x.bad.w}</b>`), P('L', (x) => x.bad.l), P('+/−', (x) => pm(x.bad))], 'No badminton results yet.')}
      ${leaders('Best pairs', '🤝', top([...pairs.Badminton.values()].filter((x) => !team || x.team === team).sort((a, b) => b.w - a.w || (b.pf - b.pa) - (a.pf - a.pa))), [{ h: 'Pair', v: pairCell }, P('W', (x) => `<b>${x.w}</b>`), P('L', (x) => x.l), P('+/−', pm)], 'No doubles results yet.')}
    </div>`);
  }
  if (show('Chess')) {
    blocks.push(`<h2 class="section-title">♞ Chess</h2><div class="aw-grid">
      ${leaders('Points', '♞', top(all.filter((x) => x.chess.p).sort((a, b) => b.chess.pts - a.chess.pts || b.chess.w - a.chess.w)), [pl, P('P', (x) => x.chess.p), P('W', (x) => x.chess.w), P('D', (x) => x.chess.d), P('L', (x) => x.chess.l), P('Pts', (x) => `<b>${String(x.chess.pts).replace('.5', '½')}</b>`)], 'No chess results yet.')}
    </div>`);
  }
  if (show('Carrom')) {
    blocks.push(`<h2 class="section-title">◎ Carrom</h2><div class="aw-grid">
      ${leaders('Best duos', '◎', top([...pairs.Carrom.values()].filter((x) => !team || x.team === team).sort((a, b) => b.w - a.w || (b.pf - b.pa) - (a.pf - a.pa))), [{ h: 'Pair', v: pairCell }, P('W', (x) => `<b>${x.w}</b>`), P('L', (x) => x.l), P('Points', (x) => `${x.pf}–${x.pa}`)], 'No carrom results yet.')}
      ${leaders('Most wins', '◎', top(all.filter((x) => x.carrom.p).sort((a, b) => b.carrom.w - a.carrom.w || (b.carrom.pf - b.carrom.pa) - (a.carrom.pf - a.carrom.pa))), [pl, P('P', (x) => x.carrom.p), P('W', (x) => `<b>${x.carrom.w}</b>`), P('+/−', (x) => pm(x.carrom))], 'No carrom results yet.')}
    </div>`);
  }
  if (sport === 'All') {
    blocks.unshift(`<div class="aw-grid">${leaders('MPL27 MVP', '⭐', top(all.filter((x) => x.mvp).sort((a, b) => b.mvp - a.mvp), 15), [pl, { h: 'Sports', v: (x) => x.played.map((g) => GAME_ICON[g]).join(' ') }, P('Wins', (x) => x.chess.w + x.carrom.w + x.bad.w), P('Runs', (x) => x.cr.r), P('Wkts', (x) => x.cr.wk), P('Pts', (x) => `<b>${x.mvp}</b>`)], 'The MVP race starts with the first result.')}</div>`);
  }
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(eventName())}</div><h1>📊 Leaderboards</h1></div>
      <div class="row"><button class="btn ghost sm" data-act="projector">⛶ Projector mode</button></div>
    </div>
    <div class="lb-filters">
      <div class="tabs sub" role="tablist">${sports.map((g) => `<button role="tab" data-ui="lbSport:${g}" class="${g === sport ? 'active' : ''}">${g === 'All' ? '⭐ All' : `${GAME_ICON[g]} ${g}`}</button>`).join('')}</div>
      <div class="chips">${[{ id: '', name: 'All teams' }, ...S.teams].map((t) => `<button class="chip ${t.id === team ? 'on' : ''}" data-ui="lbTeam:${t.id}" style="${t.color ? teamVars(t) : ''}">${t.color ? '<span class="swatch"></span> ' : ''}${esc(t.name)}</button>`).join('')}</div>
    </div>
    ${blocks.join('')}`;
}

// ── Shareable image cards (WhatsApp) ───────────────
const CARD_W = 1080, CARD_H = 1350;
const loadImg = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
function cardBase(ctx, kicker) {
  const g = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  g.addColorStop(0, '#04707F'); g.addColorStop(0.55, '#004D59'); g.addColorStop(1, '#0B2B2E');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CARD_W, CARD_H);
  // floodlight glow
  const r = ctx.createRadialGradient(CARD_W / 2, 120, 10, CARD_W / 2, 120, 700);
  r.addColorStop(0, 'rgba(224,181,90,0.30)'); r.addColorStop(1, 'rgba(224,181,90,0)');
  ctx.fillStyle = r; ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = '#C29537'; ctx.lineWidth = 6; ctx.strokeRect(28, 28, CARD_W - 56, CARD_H - 56);
  ctx.lineWidth = 2; ctx.strokeRect(44, 44, CARD_W - 88, CARD_H - 88);
  ctx.textAlign = 'center'; ctx.fillStyle = '#E0B55A';
  ctx.font = '800 34px Urbanist'; ctx.fillText('MCA SPORTS DAY 2027', CARD_W / 2, 120);
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '600 30px Urbanist'; ctx.fillText(kicker, CARD_W / 2, 168);
  ctx.fillStyle = '#E0B55A'; ctx.font = '700 28px Urbanist'; ctx.fillText('#MCASportsDay2027', CARD_W / 2, CARD_H - 82);
}
function fitText(ctx, text, max, size, weight = 900) {
  let s = size;
  do { ctx.font = `${weight} ${s}px Urbanist`; s -= 4; } while (ctx.measureText(text).width > max && s > 20);
}
function ribbon(ctx, text, y, color = '#C29537', ink = '#112424') {
  ctx.font = '900 40px Urbanist';
  const w = ctx.measureText(text).width + 90;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(CARD_W / 2 - w / 2, y - 38); ctx.lineTo(CARD_W / 2 + w / 2, y - 38); ctx.lineTo(CARD_W / 2 + w / 2 - 20, y + 16); ctx.lineTo(CARD_W / 2 - w / 2 + 20, y + 16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = ink; ctx.fillText(text, CARD_W / 2, y + 2);
}
async function photoCircle(ctx, id, cx, cy, rad, ring) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, rad + 14, 0, Math.PI * 2); ctx.fillStyle = ring; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, rad + 5, 0, Math.PI * 2); ctx.fillStyle = '#E0B55A'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.clip();
  const src = store.photos?.[id];
  const img = src ? await loadImg(src) : null;
  if (img) {
    const k = Math.max((rad * 2) / img.width, (rad * 2) / img.height);
    const h = img.height * k, w = img.width * k;
    ctx.drawImage(img, cx - w / 2, h > w ? cy - rad - (h - rad * 2) * 0.22 : cy - h / 2, w, h);
  } else {
    ctx.fillStyle = '#025B6A'; ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    ctx.fillStyle = '#fff'; ctx.font = `900 ${rad * 0.8}px Urbanist`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(initials(pname(id)), cx, cy + 4); ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}

async function playerCard(id, title, stat, sub) {
  const c = document.createElement('canvas'); c.width = CARD_W; c.height = CARD_H;
  const ctx = c.getContext('2d');
  const p = playerById(id); const t = teamById(p?.team);
  cardBase(ctx, sub);
  ribbon(ctx, title, 270);
  await photoCircle(ctx, id, CARD_W / 2, 620, 250, t?.color || '#C29537');
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
  fitText(ctx, p?.name || '', CARD_W - 160, 86);
  ctx.fillText(p?.name || '', CARD_W / 2, 1010);
  if (t) {
    ctx.font = '800 40px Urbanist';
    const label = `TEAM ${t.name.toUpperCase()}`;
    const w = ctx.measureText(label).width + 60;
    ctx.fillStyle = t.color; ctx.beginPath(); ctx.roundRect(CARD_W / 2 - w / 2, 1040, w, 62, 31); ctx.fill();
    ctx.fillStyle = onColor(t.color); ctx.fillText(label, CARD_W / 2, 1084);
  }
  ctx.fillStyle = '#E0B55A'; fitText(ctx, stat, CARD_W - 160, 64, 900);
  ctx.fillText(stat, CARD_W / 2, 1185);
  return c;
}

async function resultCard(m) {
  // A clean match card: the two teams side by side in their colours, the players' photos,
  // the score, a winners ribbon and the result. Every block has its own space: nothing overlaps.
  const c = document.createElement('canvas'); c.width = CARD_W; c.height = CARD_H;
  const ctx = c.getContext('2d');
  const W = CARD_W, H = CARD_H, mid = W / 2;
  const T = { a: teamById(m.a), b: teamById(m.b) };
  const col = (s) => T[s]?.color || (s === 'a' ? '#025B6A' : '#C29537');
  const draw = m.winner === 'draw';
  const won = (s) => m.winner === s;

  // background: the two team colours meeting on a slanted gold seam
  ctx.fillStyle = '#071d20'; ctx.fillRect(0, 0, W, H);
  const half = (s) => {
    const g = ctx.createLinearGradient(s === 'a' ? 0 : W, 0, mid, H);
    g.addColorStop(0, col(s)); g.addColorStop(1, shade(col(s), -0.55));
    ctx.fillStyle = g;
    ctx.beginPath();
    if (s === 'a') { ctx.moveTo(0, 0); ctx.lineTo(mid + 70, 0); ctx.lineTo(mid - 70, H); ctx.lineTo(0, H); } else { ctx.moveTo(mid + 70, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H); ctx.lineTo(mid - 70, H); }
    ctx.closePath(); ctx.fill();
  };
  half('a'); half('b');
  ctx.strokeStyle = '#E0B55A'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(mid + 70, 0); ctx.lineTo(mid - 70, H); ctx.stroke();
  // darken top and bottom so the text reads
  const shadeTop = ctx.createLinearGradient(0, 0, 0, 240); shadeTop.addColorStop(0, 'rgba(4,20,22,0.85)'); shadeTop.addColorStop(1, 'rgba(4,20,22,0)');
  ctx.fillStyle = shadeTop; ctx.fillRect(0, 0, W, 240);
  const shadeBot = ctx.createLinearGradient(0, H - 470, 0, H); shadeBot.addColorStop(0, 'rgba(4,20,22,0)'); shadeBot.addColorStop(0.35, 'rgba(4,20,22,0.88)'); shadeBot.addColorStop(1, 'rgba(4,20,22,0.96)');
  ctx.fillStyle = shadeBot; ctx.fillRect(0, H - 470, W, 470);
  // the losing side a little dimmer
  if (!draw && m.winner) {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    if (m.winner === 'b') { ctx.moveTo(0, 0); ctx.lineTo(mid + 70, 0); ctx.lineTo(mid - 70, H); ctx.lineTo(0, H); } else { ctx.moveTo(mid + 70, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H); ctx.lineTo(mid - 70, H); }
    ctx.closePath(); ctx.fill();
  }

  // header (y 40-190)
  ctx.textAlign = 'center';
  ctx.fillStyle = '#E0B55A'; ctx.font = '900 40px Urbanist'; ctx.fillText('MCA SPORTS DAY 2027', mid, 92);
  ctx.fillStyle = '#ffffff'; ctx.font = '700 30px Urbanist';
  ctx.fillText(`${m.game.toUpperCase()}  ·  ${matchTitle(m).toUpperCase()}`, mid, 140);

  // the players to show for each side
  const imp = m.game === 'Cricket' ? cricketImpact(m) : null;
  const people = (s) => {
    const ids = m.sheet?.setup?.[s] || [];
    if (m.game === 'Cricket') return ids.slice().sort((x, y) => (imp.get(y) || 0) - (imp.get(x) || 0)).slice(0, 1);
    return ids.slice(0, 2);
  };
  const statFor = (id) => (m.game === 'Cricket' ? cricketLine(m, id) : '');

  // each side: winners ribbon (y 205), team pill (y 250), photos (centre y 470), names (y 650), score (y 790)
  const cx = { a: 265, b: W - 265 };
  for (const s of ['a', 'b']) {
    const x = cx[s];
    if (won(s)) {
      ctx.fillStyle = '#E0B55A';
      roundRect(ctx, x - 150, 186, 300, 54, 27); ctx.fill();
      ctx.fillStyle = '#112424'; ctx.font = '900 30px Urbanist'; ctx.fillText('🏆  WINNERS', x, 224);
    }
    // team name pill
    const name = `TEAM ${(T[s]?.name || '').toUpperCase()}`;
    ctx.font = '900 38px Urbanist';
    const pw = Math.min(440, ctx.measureText(name).width + 60);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    roundRect(ctx, x - pw / 2, 256, pw, 60, 30); ctx.fill();
    ctx.fillStyle = shade(col(s), -0.35); fitText(ctx, name, pw - 40, 38); ctx.fillText(name, x, 298);
    // photos
    const ids = people(s);
    const ring = won(s) ? '#E0B55A' : '#ffffff';
    if (ids.length === 2) {
      await photoCircle(ctx, ids[0], x - 72, 470, 100, ring);
      await photoCircle(ctx, ids[1], x + 72, 470, 100, ring);
    } else if (ids.length === 1) await photoCircle(ctx, ids[0], x, 470, 135, ring);
    else {
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.arc(x, 470, 120, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '900 110px Urbanist'; ctx.fillText(T[s]?.name?.[0] || '?', x, 508);
    }
    // names (one line each, never wider than the column)
    ctx.fillStyle = '#ffffff';
    const names = ids.map((id) => first(id)).join(' & ');
    if (names) { fitText(ctx, names, 440, 36, 800); ctx.fillText(names, x, 660); }
    const stat = ids.length === 1 ? statFor(ids[0]) : '';
    if (stat) { ctx.fillStyle = '#E0B55A'; fitText(ctx, stat, 440, 30, 800); ctx.fillText(stat, x, 702); }
    // score
    const score = String(s === 'a' ? m.scoreA : m.scoreB);
    ctx.fillStyle = '#ffffff'; fitText(ctx, score, 440, m.game === 'Cricket' ? 76 : 120, 900);
    ctx.fillText(score, x, 830);
  }

  // VS medallion on the seam, between the two photo columns
  ctx.fillStyle = '#071d20'; ctx.beginPath(); ctx.arc(mid, 470, 58, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#E0B55A'; ctx.lineWidth = 6; ctx.stroke();
  ctx.fillStyle = '#E0B55A'; ctx.font = '900 44px Urbanist'; ctx.fillText('VS', mid, 486);

  // the result (y 900-1010)
  const winName = draw ? '' : `Team ${T[m.winner]?.name || ''}`;
  const sa = Number(m.scoreA), sb = Number(m.scoreB);
  const byPts = m.game === 'Badminton' && !/^won /.test(m.note || '') && Number.isFinite(sa) && Number.isFinite(sb) && sa !== sb && Math.max(sa, sb) > 5 ? `won by ${Math.abs(sa - sb)} point${Math.abs(sa - sb) === 1 ? '' : 's'}` : '';
  const headline = draw ? 'Honours even! It is a draw' : /^won /.test(m.note || '') ? `${winName} ${m.note}` : byPts ? `${winName} ${byPts}` : `${winName} win!`;
  ctx.fillStyle = 'rgba(255,255,255,0.08)'; roundRect(ctx, 70, 900, W - 140, 104, 24); ctx.fill();
  ctx.strokeStyle = 'rgba(224,181,90,0.7)'; ctx.lineWidth = 3; roundRect(ctx, 70, 900, W - 140, 104, 24); ctx.stroke();
  ctx.fillStyle = '#ffffff'; fitText(ctx, headline, W - 200, 50, 900); ctx.fillText(headline, mid, 968);
  const detail = m.note && !/^won /.test(m.note) ? m.note : '';
  if (detail) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; fitText(ctx, detail, W - 200, 30, 600); ctx.fillText(detail, mid, 1050); }

  // no player of the match: when and where, and the points difference (y 1090-1210)
  if (!m.mom) {
    const pd = m.pts ? m.pts.a - m.pts.b : Number.isFinite(sa) && Number.isFinite(sb) && ['Badminton', 'Carrom'].includes(m.game) ? sa - sb : null;
    const chips = [m.date ? `📅 ${fmtDate(m.date)}` : '', m.venue ? `📍 ${m.venue}` : '', pd ? `Points difference ${pd > 0 ? '+' : '−'}${Math.abs(pd)}` : ''].filter(Boolean);
    let y = 1110;
    for (const t of chips) {
      ctx.font = '700 30px Urbanist';
      const w = Math.min(W - 200, ctx.measureText(t).width + 60);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; roundRect(ctx, mid - w / 2, y - 38, w, 54, 27); ctx.fill();
      ctx.fillStyle = '#ffffff'; fitText(ctx, t, w - 40, 30, 700); ctx.fillText(t, mid, y - 2);
      y += 66;
    }
  }
  // player of the match (y 1080-1220)
  if (m.mom) {
    const y = 1150;
    await photoCircle(ctx, m.mom, 220, y, 62, '#E0B55A');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#E0B55A'; ctx.font = '900 28px Urbanist'; ctx.fillText('⭐ PLAYER OF THE MATCH', 320, y - 18);
    ctx.fillStyle = '#ffffff'; fitText(ctx, pname(m.mom), 640, 46, 900); ctx.fillText(pname(m.mom), 320, y + 32);
    ctx.textAlign = 'center';
  }

  // footer
  ctx.fillStyle = '#E0B55A'; ctx.font = '800 28px Urbanist'; ctx.fillText('#MCASportsDay2027', mid, H - 40);
  return c;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
// a colour made darker (k < 0) or lighter (k > 0)
function shade(hex, k) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const f = (v) => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

async function shareCanvas(c, name, text) {
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
  const file = new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Card downloaded: share it on WhatsApp');
}

function cricketLine(m, id) {
  const c = cricket(m);
  const bat = [], bowl = [];
  c.inns.forEach((inn) => {
    const x = inn.bat.find((p) => p.id === id);
    if (x && (x.b || x.r)) bat.push(`${x.r}${x.out ? '' : '*'} (${x.b})`);
    const w = inn.bowl.find((p) => p.id === id);
    if (w && w.balls) bowl.push(`${w.w}/${w.r}`);
  });
  return [...bat, ...bowl].join(' · ');
}

async function shareCard(kind, id) {
  try {
    await document.fonts.load('900 60px Urbanist');
    toast('Making the card…');
    if (kind === 'result') {
      const m = matchById(id);
      return shareCanvas(await resultCard(m), `${m.game}-${matchTitle(m)}`.replace(/\W+/g, '-'), `${m.game} · ${matchTitle(m)} · ${eventName()}`);
    }
    if (kind === 'mom') {
      const m = matchById(id);
      const stat = m.game === 'Cricket' ? cricketLine(m, m.mom) : `${teamById(m[m.winner])?.name} won`;
      return shareCanvas(await playerCard(m.mom, '⭐ PLAYER OF THE MATCH', stat, `${m.game.toUpperCase()} · ${matchTitle(m).toUpperCase()}`), `Player-of-the-match-${pname(m.mom)}`.replace(/\W+/g, '-'), `Player of the match: ${pname(m.mom)}`);
    }
    const { players } = playerStats(S);
    const list = [...players.values()];
    const leader = {
      orange: () => list.filter((x) => x.cr.r).sort((a, b) => b.cr.r - a.cr.r || a.cr.b - b.cr.b)[0],
      purple: () => list.filter((x) => x.cr.wk).sort((a, b) => b.cr.wk - a.cr.wk || a.cr.rc / a.cr.bb - b.cr.rc / b.cr.bb)[0],
      mvp: () => list.filter((x) => x.mvp).sort((a, b) => b.mvp - a.mvp)[0],
    }[kind]();
    if (!leader) return toast('Nobody to show yet', 'error');
    const info = {
      orange: ['🟠 ORANGE CAP', `${leader.cr.r} RUNS · SR ${leader.cr.b ? (leader.cr.r * 100 / leader.cr.b).toFixed(0) : 0}`, 'MOST RUNS IN CRICKET'],
      purple: ['🟣 PURPLE CAP', `${leader.cr.wk} WICKETS · ECON ${(leader.cr.rc * 6 / leader.cr.bb).toFixed(2)}`, 'MOST WICKETS IN CRICKET'],
      mvp: ['⭐ SPORTS DAY MVP', `${leader.mvp} MVP POINTS`, 'MOST VALUABLE PLAYER'],
    }[kind];
    return shareCanvas(await playerCard(leader.id, info[0], info[1], info[2]), `${kind}-${pname(leader.id)}`.replace(/\W+/g, '-'), `${info[0]}: ${pname(leader.id)}`);
  } catch (e) {
    toast(`Could not make the card: ${e.message}`, 'error');
  }
}

function cricketTabs(m) {
  const tab = ['scorecard', 'commentary', 'graphs'].includes(ui.mcTab) ? ui.mcTab : 'scorecard';
  const f = ui.cmFilter || 'all';
  const tabs = [['scorecard', '📋 Scorecard'], ['commentary', '🎙️ Commentary'], ['graphs', '📈 Graphs']];
  const inner = tab === 'scorecard' ? cricketScorecard(m)
    : tab === 'graphs' ? `<section class="card panel">${graphsPanel(m)}</section>`
      : `<section class="card panel"><div class="chips cm-filter">${[['all', 'All balls'], ['bd', '4s &amp; 6s'], ['wk', 'Wickets']].map(([k, l]) => `<button class="chip ${k === f ? 'on' : ''}" data-ui="cmFilter:${k}">${l}</button>`).join('')}</div>${commentary(m, f)}</section>`;
  const latest = m.status === 'live' ? `<section class="card panel"><h2 class="latest-h">🎙️ Latest</h2>${recentBalls(m) || '<p class="muted" style="margin:0">Waiting for the first ball…</p>'}</section>` : '';
  return `${latest}<div class="tabs sub" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-ui="mcTab:${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div>${inner}`;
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
  'preview-cr': (el) => {
    const k = el.dataset.k;
    const v = { b: 'Arjun', w: 'Akhil', f: 'Ahamed', t: 'Team Blue', tk: 'ನೀಲಿ ತಂಡ', need: 9, left: 6, r: 42, wk: 3 };
    const key = { four: 'four', six: 'six', wicket: 'bowled', wide: 'wide', noball: 'noball', freehit: 'freeHit', milestone: 'fifty', tension: 'lastOver', walkin: 'walkin', streak: 'dots' }[k];
    sfx.preview(k);
    if (key) sfx.call(voiceLine(key, 'en', v), voiceLine(key, 'kn', v), { interrupt: true, force: true, big: ['milestone', 'tension'].includes(k), delay: k === 'tension' ? 2600 : 0 });
  },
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

  // live scoring
  'share-card': (el) => shareCard(el.dataset.kind, el.dataset.id),
  'fx-official': () => confirmModal('Apply the official fixtures?', 'Chess and Carrom get the documents\' 10 league matches (6 and 7 Jan, from 6 pm) plus 3rd place and Final; Badminton and Cricket get the documents\' pairings (times kept). Any game with a match already started is not changed.', 'Apply fixtures', async () => {
    let r;
    await run((s) => { r = fixtureActions.applyOfficial(s); return r.done.length; }, () => `Done: ${r.done.join(', ') || 'nothing'}${r.skipped.length ? ` · left alone (already under way): ${r.skipped.join(', ')}` : ''}`);
  }),
  'sq-left': (el) => {
    const p = playerById(el.dataset.id);
    confirmModal(`${esc(p.name)} has left the team?`, `${esc(p.name)} comes off Team ${esc(teamById(p.team)?.name)}'s squad and the scorers' pick lists. Matches already played still count. You can undo this.`, 'Mark as left', () => run((s) => squadActions.markLeft(s, p.id), `${p.name} marked as left`));
  },
  'sq-rejoin': (el) => run((s) => squadActions.rejoin(s, el.dataset.id), 'Back in the team'),
  'sc-logout': () => { store.scorerLogout(); toast('Signed out'); render(); },
  'sc-start': async (el) => {
    const m = matchById(el.dataset.id);
    const ok = await scoreAct({ matchId: m.id, op: 'start', a: sideTeam(S, m, 'a'), b: sideTeam(S, m, 'b') }, 'Match is live');
    if (ok && !location.hash.includes(m.id)) location.hash = `#/score/${m.id}`;
  },
  'sc-unstart': (el) => confirmModal('Back to upcoming?', 'The match stops showing as live. The score so far is kept.', 'Back to upcoming', () => run((s) => fixtureActions.unstart(s, el.dataset.id), 'Moved back to upcoming')),
  'sc-edit': (el) => { ui.scEdit = el.dataset.id; render(); },
  'sc-edit-cancel': () => { ui.scEdit = ''; render(); },
  'sc-pt': (el) => tap(matchById(el.dataset.id), { t: 'pt', w: el.dataset.w }),
  'sc-run': (el) => tap(matchById(el.dataset.id), { t: 'ball', r: Number(el.dataset.r) }),
  'sc-run5': (el) => tap(matchById(el.dataset.id), { t: 'ball', r: 5 }),
  'sc-bat': (el) => tap(matchById(el.dataset.id), { t: 'bat', id: el.dataset.p }),
  'sc-bowl': (el) => { const baby = !!el.dataset.baby; babyNext = false; return tap(matchById(el.dataset.id), { t: 'bowl', id: el.dataset.p, ...(baby ? { baby: true } : {}) }); },
  'sc-baby': () => { babyNext = !babyNext; render(); },
  'sc-cr': (el) => tap(matchById(el.dataset.id), JSON.parse(el.dataset.e)),
  'sc-extra': (el) => extraModal(matchById(el.dataset.id), el.dataset.x),
  'sc-wicket': (el) => wicketModal(matchById(el.dataset.id)),
  'sc-undo': (el) => { const m = matchById(el.dataset.id); scoreAct({ matchId: m.id, op: 'undo', n: evCount(m) }, false); },
  'sc-retire': (el) => {
    const m = matchById(el.dataset.id);
    const inn = cricket(m).cur;
    openModal(`<h2>Retire a batter</h2><p class="muted">Not out; they can come back later.</p><div class="checks">${[inn.s, inn.n].filter(Boolean).map((id) => `<label class="check"><input type="radio" name="id" value="${id}" required> ${esc(pname(id))}</label>`).join('')}</div>
      <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Retire</button></div>`, (fd) => { tap(m, { t: 'retire', id: fd.get('id') }); });
  },
  'sc-end-inn': (el) => confirmModal('End this innings?', 'Use this only if the innings closes early (e.g. the team runs out of batters). Innings also end by themselves after the last over, when all out, or when the target is reached.', 'End innings', () => { tap(matchById(el.dataset.id), { t: 'end' }); }),
  'sc-coin': (el) => { const m = matchById(el.dataset.id); navigator.vibrate?.(15); tap(m, { t: 'coin', s: el.dataset.s, c: el.dataset.c, p: el.dataset.p }); },
  'sc-foul': (el) => { const m = matchById(el.dataset.id); navigator.vibrate?.([30, 40, 30]); tap(m, { t: 'foul', s: el.dataset.s, p: el.dataset.p }); },
  'sc-qback': (el) => { const m = matchById(el.dataset.id); tap(m, { t: 'qback' }); },
  'sc-bend': (el) => { const m = matchById(el.dataset.id); tap(m, { t: 'bend' }); },
  'cc-open': (el) => chessClock.open(matchById(el.dataset.id)),
  'sc-chess': (el) => {
    const m = matchById(el.dataset.id);
    const w = el.dataset.w;
    const text = w === 'd' ? 'The game is drawn.' : `${esc(pname(m.sheet.setup[w][0]))} (Team ${esc(teamById(m[w])?.name)}) wins.`;
    confirmModal('Save this result?', text, 'Save result', async () => {
      if (await tap(m, { t: 'res', w })) await scoreAct({ matchId: m.id, op: 'finish' }, 'Result saved');
    });
  },
  'sc-finish': (el) => {
    const m = matchById(el.dataset.id);
    const mom = document.getElementById(`mom-${m.id}`)?.value || '';
    if (m.game === 'Cricket' && cricket(m).tie) {
      return openModal(`<h2>Tied! Who won the super over?</h2><div class="checks">${['a', 'b'].map((x) => `<label class="check" style="${teamVars(teamById(m[x]))}"><input type="radio" name="winner" value="${x}" required> 🏆 Team ${esc(teamById(m[x])?.name)}</label>`).join('')}${m.stage === 'league' ? '<label class="check"><input type="radio" name="winner" value="draw"> 🤝 Leave it tied</label>' : ''}</div>
        <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Save result</button></div>`,
      (fd) => scoreAct({ matchId: m.id, op: 'finish', winner: fd.get('winner'), mom }, 'Result saved'));
    }
    scoreAct({ matchId: m.id, op: 'finish', mom }, 'Result saved');
  },
  'sc-reset': (el) => {
    const m = matchById(el.dataset.id);
    confirmModal(`Reset ${esc(m.label)}?`, `The match goes back to <b>upcoming</b>: ${m.status === 'done' ? 'the result, ' : ''}the players picked and every ${m.game === 'Cricket' ? 'ball' : m.game === 'Carrom' ? 'board' : 'point'} scored are deleted. This cannot be undone.`, 'Reset match',
      () => scoreAct({ matchId: m.id, op: 'reset' }));
  },
  'sc-carrom-end': (el) => {
    const m = matchById(el.dataset.id);
    const t = carrom(m).tot;
    if (t.a !== t.b) return confirmModal('Time up: save the result?', `Team ${esc(teamById(m[t.a > t.b ? 'a' : 'b'])?.name)} win ${Math.max(t.a, t.b)}–${Math.min(t.a, t.b)}.`, 'Save result', () => scoreAct({ matchId: m.id, op: 'finish' }, 'Result saved'));
    openModal(`<h2>Scores level: tie-break</h2><p class="muted">Place the queen and a follow-up coin. Who pocketed both?</p><div class="checks">${['a', 'b'].map((x) => `<label class="check" style="${teamVars(teamById(m[x]))}"><input type="radio" name="winner" value="${x}" required> 🏆 Team ${esc(teamById(m[x])?.name)}</label>`).join('')}</div>
      <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">Save result</button></div>`, (fd) => scoreAct({ matchId: m.id, op: 'finish', winner: fd.get('winner'), note: 'Tie-break' }, 'Result saved'));
  },
  'sc-finish-early': (el) => finishEarlyModal(matchById(el.dataset.id)),
  'sc-reopen': (el) => confirmModal('Reopen this match?', 'The result is taken away and the match goes back to live, so the score can be corrected. Matches that already used this result must be cleared first.', 'Reopen',
    () => scoreAct({ matchId: el.dataset.id, op: 'reopen' }, 'Match reopened')),
  'sc-copy-link': async () => { try { await navigator.clipboard.writeText(scorerUrl()); toast('Scorer link copied'); } catch { prompt('Copy this link:', scorerUrl()); } },
  'sc-copy-msg': async (el) => {
    const text = scorerMessage(el.dataset.game, scorersData?.pins?.[el.dataset.game] || '');
    try { await navigator.clipboard.writeText(text); toast('Message copied: paste it into WhatsApp'); } catch { prompt('Copy this message:', text); }
  },
  'sc-new-pins': () => {
    const used = new Set();
    document.querySelectorAll('form[data-form="sc-pins"] input.pin').forEach((inp) => {
      let p;
      do { p = String(Math.floor(1000 + Math.random() * 9000)); } while (used.has(p));
      used.add(p);
      inp.value = p;
    });
    toast('New PINs filled in: press Save PINs');
  },
  'sc-stop-repeat': (el) => run((s) => scoringActions.stopRepeat(s, { game: el.dataset.game, player: el.dataset.id }), 'Removed'),
  'sc-del-award': (el) => run((s) => scoringActions.deleteAward(s, el.dataset.id), 'Award removed'),
  'fx-reset-sheet': (el) => confirmModal('Reset the live scoring?', 'Every point, board or ball scored for this match is deleted, and the players have to be picked again.', 'Reset scoring',
    () => run((s) => scoringActions.clearSheet(s, el.dataset.id), 'Scoring reset')),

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
  'px-add': () => {
    const game = document.getElementById('px-game')?.value || 'Cricket';
    return run((s) => { fixtureActions.addPractice(s, game); }, `${game} practice match added: start it from Scoring`);
  },
  'px-add-all': () => run((s) => { GAMES.forEach((g) => fixtureActions.addPractice(s, g)); }, 'Practice matches added for all 4 sports: start them from Scoring'),
  'px-toggle': () => run((s) => fixtureActions.setPractice(s, !!s.practiceOff), S.practiceOff ? 'Practice matches shown' : 'Practice matches hidden'),
  'px-clear': () => confirmModal('Delete all practice matches?', 'Every practice match and its scores are deleted. Real fixtures are not touched.', 'Delete practice',
    () => run((s) => fixtureActions.clearPractice(s), 'Practice matches deleted')),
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
  if (e.target.dataset.actChange === 'sc-mom') {
    const m = matchById(e.target.dataset.id);
    if (m?.status === 'done') scoreAct({ matchId: m.id, op: 'mom', mom: e.target.value });
  }
  if (e.target.id === 'cr-lang') { sfx.setCrLang(e.target.value); render(); }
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
    } else if (form.dataset.form === 'sc-login') {
      const game = await store.scorerLogin(fd.get('pin'));
      toast(`Signed in: ${game === 'All' ? 'all games' : game} scorer`);
      render();
    } else if (form.dataset.form === 'sc-setup') {
      const m = matchById(form.dataset.id);
      const setup = { ...Object.fromEntries(fd), a: fd.getAll('a'), b: fd.getAll('b') };
      if (await scoreAct({ matchId: m.id, op: 'setup', setup }, 'Players saved')) { ui.scEdit = ''; render(); }
    } else if (form.dataset.form === 'sc-board') {
      const m = matchById(form.dataset.id);
      if (await tap(m, { t: 'board', pa: Number(fd.get('pa') || 0), pb: Number(fd.get('pb') || 0), q: fd.get('q') || '' })) form.reset();
    } else if (form.dataset.form === 'sc-pins') {
      scorersData = await store.scorers({ pins: Object.fromEntries(fd) });
      toast('Scorer PINs saved');
      render();
    } else if (form.dataset.form === 'sc-rules') {
      await run((s) => scoringActions.saveRules(s, Object.fromEntries(fd)), 'Match rules saved');
    } else if (form.dataset.form === 'sq-add') {
      const data = Object.fromEntries(fd);
      if (await run((s) => squadActions.addLate(s, data), `${data.name} added to Team ${teamById(data.team)?.name}`)) form.reset();
    } else if (form.dataset.form === 'sc-repeat') {
      const data = Object.fromEntries(fd);
      if (await run((s) => scoringActions.allowRepeat(s, data), `${pname(data.player)} can play a second ${data.game} match`)) form.reset();
    } else if (form.dataset.form === 'sc-award') {
      const data = Object.fromEntries(fd);
      if (await run((s) => scoringActions.addAward(s, data), 'Award added')) form.reset();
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

  const fn = { home: homeView, auction: auctionView, sports: sportsView, fixtures: fixturesView, results: resultsView, points: pointsView, awards: awardsView, leaders: leadersView, rules: gameRulesView, match: matchView, score: scoreView, admin: adminView }[r] || homeView;
  view.innerHTML = pairSwitch(r, sub) + fn(sub);
  liveBar(r, sub);
  keepAwake(r, sub);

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
  const A = sideTeam(S, m, 'a'), B = sideTeam(S, m, 'b');
  const W = m[m.winner] || sideTeam(S, m, m.winner);
  const gv = { game: m.game, label: m.label, gameKn: KN_GAME[m.game] || '' };
  if (event.type === 'kickoff') cheer(m.game === 'Cricket' && Math.random() < 0.7 ? 'kickoffCricket' : 'kickoff', { ...gv, tA: enTeam(A), tB: enTeam(B), tkA: knTeam(A), tkB: knTeam(B) }, { delay: 300 });
  if (event.type === 'result') cheer(m.winner === 'draw' ? 'draw' : 'win', { ...gv, t: enTeam(W), tk: knTeam(W) }, { big: true });
  if (event.type === 'champion') cheer('champion', { ...gv, t: enTeam(event.team), tk: knTeam(event.team) }, { big: true });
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
  cricketAlerts(S.matches);
  prepBall(S.matches);
  prevMatches = structuredClone(S.matches || []);
  if (crowned) {
    sfx.play('overall');
    cheer('overall', { t: enTeam(overall), tk: knTeam(overall) }, { delay: 1900, interrupt: true, big: true });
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
  // Commentary voice on/off, separate from the sound effects (many phones in one place).
  const voiceBtn = document.getElementById('voice');
  const showVoice = () => {
    const on = sfx.crLang !== 'off';
    voiceBtn.classList.toggle('off', !on);
    voiceBtn.title = on ? 'Commentary voice on (tap to mute the voice, keep the sounds)' : 'Commentary voice off (tap to turn on)';
    voiceBtn.setAttribute('aria-pressed', String(on));
    voiceBtn.hidden = !sfx.canSpeak;
  };
  voiceBtn.addEventListener('click', () => {
    const on = sfx.crLang !== 'off';
    let back = 'mix';
    try { if (on) localStorage.setItem('sd2027_voice_back', sfx.crLang); else back = localStorage.getItem('sd2027_voice_back') || 'mix'; } catch { /* private mode */ }
    sfx.setCrLang(on ? 'off' : back);
    toast(on ? '🎙️ Commentary voice off: sounds stay on' : '🎙️ Commentary voice on');
  });
  sfx.onChange(showVoice);
  showVoice();
  // the computer's voices arrive a moment after the page loads: refresh the voice list
  window.speechSynthesis?.addEventListener?.('voiceschanged', () => { if (route() === 'admin' && ui.adminSection === 'data') render(); });
  // Browsers stay silent until someone clicks the page once: say so on the audience screens.
  if (sfx.on && !SCORER_APP && !navigator.userActivation?.hasBeenActive) {
    const tip = document.createElement('button');
    tip.type = 'button';
    tip.className = 'sound-tip';
    tip.textContent = matchMedia('(pointer: coarse)').matches ? '🔊 Tap here for sounds & live commentary' : '🔊 Click anywhere to turn on sound & the announcer';
    document.body.append(tip);
    const gone = () => { tip.remove(); ['pointerdown', 'keydown'].forEach((ev) => window.removeEventListener(ev, gone, true)); };
    ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, gone, true));
  }
  document.getElementById('nav').addEventListener('click', (e) => {
    const adminLink = e.target.closest('.nav-admin');
    if (!adminLink) return;
    if (adminLink.dataset.area === 'auction') ui.adminSection = 'fixtures';
    if (adminLink.dataset.area === 'sports' && !['fixtures', 'points'].includes(ui.adminSection)) ui.adminSection = 'fixtures';
  });
  store.onAuth(render);
  store.subscribe(onState);
  setupInstall();
  window.addEventListener('hashchange', () => {
    render();
    view.classList.remove('enter');
    void view.offsetWidth; // restart the animation
    view.classList.add('enter');
    view.focus({ preventScroll: true });
    scrollTo(0, 0);
  });
})();

// ── Phone app: install to the home screen ──────────
let installEvt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const INSTALL_KEY = SCORER_APP ? 'sd2027_install_hide_scorer' : 'sd2027_install_hide';
const APP_NAME = SCORER_APP ? 'MPL27 Scorer' : 'MPL27';
const installHidden = () => { try { return localStorage.getItem(INSTALL_KEY) === '1'; } catch { return false; } };
function setupInstall() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (standalone() || SCREEN_NAME) return;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; installPill(); });
  window.addEventListener('appinstalled', () => { installEvt = null; document.getElementById('install-pill')?.remove(); toast(`Installed: open ${APP_NAME} from your home screen`); });
  if (isIOS()) installPill();
  scorerTab();
}
// A small tab on the right edge of the main app opens the separate scorer app.
function scorerTab() {
  if (SCORER_APP || SCREEN_NAME || document.body.classList.contains('projector') || document.getElementById('scorer-tab')) return;
  const a = document.createElement('a');
  a.id = 'scorer-tab';
  a.href = 'scorer.html#/score';
  a.title = 'Scorer app';
  a.setAttribute('aria-label', 'Open the MPL27 Scorer app');
  a.innerHTML = '<span aria-hidden="true">🎯</span>';
  document.body.append(a);
}
function installPill() {
  if (document.getElementById('install-pill') || standalone() || installHidden()) return;
  const el = document.createElement('div');
  el.id = 'install-pill';
  el.innerHTML = `<button type="button" class="ip-go">📲 Install the ${APP_NAME} app</button><button type="button" class="ip-x" aria-label="Hide">✕</button>`;
  el.querySelector('.ip-go').addEventListener('click', installApp);
  el.querySelector('.ip-x').addEventListener('click', () => { try { localStorage.setItem(INSTALL_KEY, '1'); } catch { /* private mode */ } el.remove(); });
  document.body.append(el);
}
async function installApp() {
  if (installEvt) {
    installEvt.prompt();
    const { outcome } = await installEvt.userChoice;
    if (outcome === 'accepted') document.getElementById('install-pill')?.remove();
    installEvt = null;
    return;
  }
  const steps = isIOS()
    ? '<ol class="ip-steps"><li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button <span class="ip-ico">⬆︎</span> at the bottom.</li><li>Scroll and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>'
    : '<ol class="ip-steps"><li>Open this page in <b>Chrome</b>.</li><li>Tap the menu <span class="ip-ico">⋮</span> at the top right.</li><li>Tap <b>Install app</b> (or <b>Add to Home screen</b>), then <b>Install</b>.</li></ol>';
  openModal(`<h2>📲 Install the ${APP_NAME} app</h2>
    <p class="muted" style="margin-top:0">Live scores, fixtures, leaderboards and the scorer screen, opening full screen from your home screen. Free, nothing to download from a store.</p>
    ${steps}
    <div class="foot"><button type="button" class="btn gold" data-close>Got it</button></div>`, () => {});
}

// ── Keep every open screen on the latest version ───
// A screen left open (projector, OBS, scorers' phones) keeps running the code it opened with.
// Once a minute it checks whether a new version is out and reloads itself when nothing is in progress.
const APP_V = new URL(import.meta.url).searchParams.get('v') || '';
let newV = '';
async function checkVersion() {
  if (!APP_V || newV || !location.protocol.startsWith('http')) return;
  try {
    const html = await (await fetch(`./?vcheck=${Date.now()}`, { cache: 'no-store' })).text();
    const m = html.match(/js\/app\.js\?v=([\w-]+)/);
    if (m && m[1] !== APP_V) { newV = m[1]; reloadWhenSafe(); }
  } catch { /* offline: try again later */ }
}
function reloadWhenSafe() {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  const busy = modalRoot.innerHTML || typing || document.getElementById('cr-flash') || document.getElementById('sold-flash') || store.scoring || store.busy;
  if (busy) { setTimeout(reloadWhenSafe, 5000); return; }
  try { sessionStorage.setItem('sd2027_updated', '1'); } catch { /* private mode */ }
  const url = new URL(location.href);
  if (document.body.classList.contains('projector')) url.searchParams.set('projector', ''); // stay in projector layout
  location.replace(url.toString());
}
setTimeout(checkVersion, 20000);
setInterval(checkVersion, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
try { if (sessionStorage.getItem('sd2027_updated')) { sessionStorage.removeItem('sd2027_updated'); setTimeout(() => toast('Updated to the latest version'), 1200); } } catch { /* private mode */ }


// ── Phones: a Live-now bar on every page, and the screen kept awake while watching ──
function liveBar(r, sub) {
  let bar = document.getElementById('live-bar');
  const live = (S.matches || []).filter((m) => m.status === 'live' && !(isPractice(m) && S.practiceOff)).sort(byTime);
  const show = live.filter((m) => !(r === 'match' && sub === m.id));
  if (!show.length || ['score', 'admin'].includes(r) || document.body.classList.contains('projector')) { bar?.remove(); return; }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'live-bar';
    document.querySelector('.topbar')?.after(bar);
  }
  bar.innerHTML = show.slice(0, 3).map((m) => {
    const A = sideTeamOf(m, 'a'), B = sideTeamOf(m, 'b');
    const line = `${courtOf(m) ? `${courtOf(m)} · ` : ''}${m.sheet?.setup ? liveLine(m, sideName(m)) : 'Starting now'}`;
    return `<a class="lb-item" href="#/match/${m.id}"><span class="pulse"></span><b>LIVE</b><span>${GAME_ICON[m.game]} ${esc(A?.name || '')} vs ${esc(B?.name || '')}</span><span class="lb-line">${esc(line)}</span><span class="lb-go">Watch ›</span></a>`;
  }).join('');
}
let wakeLock = null;
async function keepAwake(r, sub) {
  const want = r === 'match' && matchById(sub)?.status === 'live' && !document.hidden;
  try {
    if (want && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* not allowed: fine */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && S) { const w = where(); keepAwake(w.section, w.sub); } });
