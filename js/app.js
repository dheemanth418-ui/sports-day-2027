import { createStore } from './store.js?v=20261203b';
import {
  GAMES, GAME_ICON, SAMPLE_PLAYERS, actions, teamStats, nextBid, checkBid, systemRules,
} from './auction.js?v=20261203b';

// ── Utilities ───────────────────────────────────────
const view = document.getElementById('view');
const modalRoot = document.getElementById('modal-root');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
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

let store;
let S; // current state
let lastResult; // last sold/unsold result id seen (for confetti)
let lastBidKey = '';
const ui = { search: '', status: 'all', game: 'all', team: 'all', adminTab: 'auction', adminSearch: '' };

const teamById = (id) => S.teams.find((t) => t.id === id);
const playerById = (id) => S.players.find((p) => p.id === id);
const route = () => (location.hash.replace(/^#\/?/, '') || 'live').split(/[/?]/)[0];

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
    return false;
  }
}

// ── Live auction view ───────────────────────────────
function liveView() {
  const a = S.auction;
  const p = playerById(a.playerId);
  const stats = teamStats(S);
  const leader = a.team ? teamById(a.team) : null;
  const sold = S.players.filter((x) => x.status === 'sold').length;
  const left = S.players.filter((x) => x.status !== 'sold').length;
  let stage;

  if (!p || a.status === 'idle') {
    stage = `
      <div class="stage card idle">
        <div class="kicker">${esc(S.settings.eventName)} · Player Auction</div>
        <h1>The auction floor<br><span>opens soon</span></h1>
        <p class="muted" style="font-size:18px;margin:0">Four teams. Four games. One overall champion.</p>
        <div class="counts">
          <div class="count"><b>${S.players.length}</b><span>Players</span></div>
          <div class="count"><b>${sold}</b><span>Sold</span></div>
          <div class="count"><b>${left}</b><span>Remaining</span></div>
          <div class="count"><b>${fmt(S.settings.purse)}</b><span>Purse / team</span></div>
        </div>
        <button class="btn ghost sm" data-act="projector">⛶ Projector mode</button>
      </div>`;
  } else {
    const stamp = a.status === 'sold' && leader
      ? `<div class="stamp" style="--c:${leader.color}">SOLD<span>to ${esc(leader.name)}</span></div>`
      : a.status === 'unsold' ? '<div class="stamp unsold">UNSOLD</div>' : '';
    const label = a.status === 'live'
      ? '<span class="pulse"></span> On the block'
      : a.status === 'sold' ? 'Sold' : 'Unsold: may return later';
    stage = `
      <div class="stage card ${a.status}" style="--lead:${leader?.color || 'var(--gold)'}">
        ${stamp}
        <div class="kicker">${label}</div>
        <div class="player-hero">
          <div class="avatar xl">${esc(initials(p.name))}</div>
          <div>
            <h1>${esc(p.name)}</h1>
            <div class="meta">${esc(p.dept || '—')}</div>
            ${gameChips(p.games)}
            <div class="base">Base price ${fmt(p.basePrice)} pts${p.note ? ` · ${esc(p.note)}` : ''}</div>
          </div>
        </div>
        <div class="bidbox">
          <div>
            <div class="label">${a.status === 'sold' ? 'Final price' : a.status === 'unsold' ? 'Base price' : 'Current bid'}</div>
            <div class="bid" id="bid-amount">${fmt(a.bid)}<small>pts</small></div>
          </div>
          <div class="leader">
            ${leader ? `${teamBadge(leader)} ${a.status === 'sold' ? 'wins' : 'leading'}` : `<span class="muted">${a.status === 'unsold' ? 'No bids' : 'Awaiting first bid…'}</span>`}
          </div>
        </div>
        ${a.bids.length ? `<ol class="bidlog">${a.bids.slice(-8).reverse().map((b) => {
          const t = teamById(b.team);
          return `<li style="--c:${t?.color}">${esc(t?.name)} · ${fmt(b.amount)}</li>`;
        }).join('')}</ol>` : ''}
        <button class="btn ghost sm" data-act="projector" style="align-self:flex-start">⛶ Projector mode</button>
      </div>`;
  }

  const purses = stats.map((t) => `
    <div class="purse card ${a.status === 'live' && a.team === t.id ? 'leading' : ''}" style="${teamVars(t)}">
      <div class="top"><span class="name">${esc(t.name)}</span><span class="left">${fmt(t.left)} <small>pts left</small></span></div>
      <div class="sub">${t.squad.length}/${S.settings.maxSquad} players · max bid ${fmt(t.maxBid)}</div>
      <div class="bar"><i style="width:${Math.max(0, (t.left / S.settings.purse) * 100)}%"></i></div>
    </div>`).join('');

  const recent = S.log.slice(0, 12).map((l) => {
    const pl = playerById(l.playerId);
    const t = teamById(l.team);
    return l.type === 'sold'
      ? `<div class="tick" style="--c:${t?.color}"><b>${esc(pl?.name)}</b><span>${esc(t?.name)} · ${fmt(l.price)} pts</span></div>`
      : `<div class="tick"><b>${esc(pl?.name)}</b><span>Unsold</span></div>`;
  }).join('');

  return `
    <div class="live-grid">
      ${stage}
      <aside class="purses"><h2>Team purses</h2>${purses}</aside>
    </div>
    <section class="recent card">
      <h2>Latest results</h2>
      ${recent ? `<div class="ticker">${recent}</div>` : '<p class="muted" style="margin:0">Results appear here as players are sold.</p>'}
    </section>`;
}

// ── Teams view ──────────────────────────────────────
function teamsView() {
  const cards = teamStats(S).map((t) => `
    <article class="team-card card" style="${teamVars(t)}">
      <div class="head">
        <h2>Team ${esc(t.name)}</h2>
        <p>${t.captain ? `Captain: ${esc(t.captain)}` : 'Captain to be announced'}</p>
      </div>
      <div class="nums">
        <div><b>${fmt(t.left)}</b><span>Purse left</span></div>
        <div><b>${t.squad.length}<small class="muted">/${S.settings.maxSquad}</small></b><span>Players</span></div>
        <div><b>${fmt(t.spent)}</b><span>Spent</span></div>
      </div>
      <div class="games chips">${GAMES.map((g) => `<span class="chip" title="${g} players">${GAME_ICON[g]} ${g} <b>${t.games[g]}</b></span>`).join('')}</div>
      ${t.squad.length ? `<ul class="squad">${[...t.squad].sort((x, y) => y.price - x.price).map((p) => `
        <li>
          <span class="avatar">${esc(initials(p.name))}</span>
          <span class="grow"><b>${esc(p.name)}</b><span>${(p.games || []).map((g) => GAME_ICON[g]).join(' ')} ${esc(p.dept)}</span></span>
          <span class="price">${fmt(p.price)}</span>
        </li>`).join('')}</ul>` : '<div class="empty">No players bought yet</div>'}
    </article>`).join('');
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>Teams &amp; squads</h1></div>
      <span class="muted">Purse ${fmt(S.settings.purse)} pts per team · squad of up to ${S.settings.maxSquad}</span>
    </div>
    <div class="teams-grid">${cards}</div>`;
}

// ── Players view ────────────────────────────────────
function filteredPlayers(search, status = 'all', game = 'all', team = 'all') {
  const q = search.trim().toLowerCase();
  return S.players.filter((p) =>
    (!q || p.name.toLowerCase().includes(q) || (p.dept || '').toLowerCase().includes(q))
    && (status === 'all' || p.status === status)
    && (game === 'all' || (p.games || []).includes(game))
    && (team === 'all' || p.team === team));
}

const statusLabel = { available: 'Yet to auction', sold: 'Sold', unsold: 'Unsold' };

function playersView() {
  const list = filteredPlayers(ui.search, ui.status, ui.game, ui.team);
  const cards = list.map((p) => {
    const t = teamById(p.team);
    return `
      <article class="pcard card">
        <div class="top">
          <span class="avatar">${esc(initials(p.name))}</span>
          <span class="grow"><b>${esc(p.name)}</b><span>${esc(p.dept || '—')}</span></span>
          <span class="status ${p.status}">${statusLabel[p.status]}</span>
        </div>
        ${gameChips(p.games)}
        <div class="bottom">
          <span class="muted">Base ${fmt(p.basePrice)}</span>
          ${p.status === 'sold' ? `<span>${teamBadge(t)} <b>${fmt(p.price)}</b></span>` : ''}
        </div>
      </article>`;
  }).join('');
  return `
    <div class="page-head">
      <div><div class="kicker">${esc(S.settings.eventName)}</div><h1>Player pool</h1></div>
      <span class="muted">${list.length} of ${S.players.length} players</span>
    </div>
    <div class="filters">
      <input class="input search" id="f-search" data-keep placeholder="Search name or department…" value="${esc(ui.search)}">
      <select class="input" id="f-status">
        ${[['all', 'All statuses'], ['available', 'Yet to auction'], ['sold', 'Sold'], ['unsold', 'Unsold']].map(([v, l]) => `<option value="${v}" ${ui.status === v ? 'selected' : ''}>${l}</option>`).join('')}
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
    ${cards ? `<div class="player-grid">${cards}</div>` : `<div class="card empty">${S.players.length ? 'No players match these filters.' : 'The player list will be published soon.'}</div>`}`;
}

// ── Rules view ──────────────────────────────────────
function rulesView() {
  const st = S.settings;
  const facts = [
    ['Purse per team', `${fmt(st.purse)} pts`],
    ['Default base price', `${fmt(st.basePrice)} pts`],
    ['Minimum raise', `${fmt(st.increment)} pts`],
    ['Max squad size', `${st.maxSquad} players`],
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
      <p class="muted" style="margin:12px 0 0">Games: ${GAMES.map((g) => `${GAME_ICON[g]} ${g}`).join(' · ')}. Overall Champions points system will be announced separately.</p>
    </section>`;
}

// ── Admin: login ───────────────────────────────────
function loginView() {
  if (store.needsSetup()) {
    return `
      <form class="login card" data-form="setup">
        <div class="kicker">First-time setup</div>
        <h1>Create the admin password</h1>
        <p class="muted" style="margin:0">Only the admin can run the auction. Everyone else can watch the Live Auction, Teams and Players pages.</p>
        <label class="field">New password<input class="input" type="password" name="pw" minlength="6" required autocomplete="new-password"></label>
        <label class="field">Confirm password<input class="input" type="password" name="pw2" minlength="6" required autocomplete="new-password"></label>
        <button class="btn gold lg">Create &amp; continue</button>
      </form>`;
  }
  const live = store.mode === 'live';
  return `
    <form class="login card" data-form="login">
      <div class="kicker">Admin only</div>
      <h1>Sign in to run the auction</h1>
      ${live ? '<label class="field">E-mail<input class="input" type="email" name="email" required autocomplete="username"></label>' : ''}
      <label class="field">Password<input class="input" type="password" name="pw" required autocomplete="current-password"></label>
      <button class="btn gold lg">Sign in</button>
      <a href="#/live" class="muted" style="text-align:center">← Back to Live Auction</a>
    </form>`;
}

// ── Admin: console ─────────────────────────────────
function adminView() {
  if (!store.isAdmin()) return loginView();
  const tabs = [['auction', '🔨 Auction'], ['players', '👥 Players'], ['teams', '⚖️ Teams & rules'], ['data', '💾 Data']];
  const body = { auction: adminAuction, players: adminPlayers, teams: adminTeams, data: adminData }[ui.adminTab]();
  return `
    <div class="page-head">
      <div><div class="kicker">Admin console</div><h1>${esc(S.settings.eventName)} auction</h1></div>
      <div class="row"><a class="btn sm" href="#/live" target="_blank">Open live screen ↗</a><button class="btn sm ghost" data-act="logout">Sign out</button></div>
    </div>
    ${store.mode === 'local' ? `<div class="notice"><b>Local demo mode.</b> Data is saved in this browser only. Open the Live Auction in another tab or on a projector from this computer. To let everyone follow along on their own phones, connect Firebase (see README → "Go live").${store.fallbackReason ? ` <br>Firebase error: ${esc(store.fallbackReason)}` : ''}</div>` : ''}
    <div class="tabs" role="tablist">${tabs.map(([id, l]) => `<button role="tab" data-tab="${id}" class="${ui.adminTab === id ? 'active' : ''}">${l}</button>`).join('')}</div>
    ${body}`;
}

function adminAuction() {
  const a = S.auction;
  const p = playerById(a.playerId);
  const stats = teamStats(S);
  const leader = a.team ? teamById(a.team) : null;
  const pool = S.players.filter((x) => x.status === 'available');
  const unsold = S.players.filter((x) => x.status === 'unsold');
  const live = a.status === 'live';
  const next = nextBid(S);

  const picker = `
    <div class="row">
      <select class="input" id="pick" data-keep style="flex:1;min-width:200px" ${live ? 'disabled' : ''}>
        <option value="">Choose a player…</option>
        ${pool.length ? `<optgroup label="Yet to auction (${pool.length})">${pool.map((x) => `<option value="${x.id}">${esc(x.name)} · base ${x.basePrice}</option>`).join('')}</optgroup>` : ''}
        ${unsold.length ? `<optgroup label="Unsold, bring back (${unsold.length})">${unsold.map((x) => `<option value="${x.id}">${esc(x.name)} · base ${x.basePrice}</option>`).join('')}</optgroup>` : ''}
      </select>
      <button class="btn teal" data-act="bring" ${live ? 'disabled' : ''}>Bring up</button>
      <button class="btn" data-act="random" ${live || !(pool.length + unsold.length) ? 'disabled' : ''}>🎲 Random</button>
    </div>`;

  let current = '<div class="ctl-current"><span class="muted">No player on the block. Choose one above, or press <b>Random</b>.</span></div>';
  if (p && a.status !== 'idle') {
    current = `
      <div class="ctl-current">
        <span class="avatar" style="width:60px;height:60px;font-size:22px">${esc(initials(p.name))}</span>
        <div class="grow"><h3>${esc(p.name)}</h3><span class="muted">${esc(p.dept || '')} · ${(p.games || []).join(', ') || 'no games'} · base ${p.basePrice}</span></div>
        <div style="text-align:right">
          <div class="big">${fmt(a.bid)}</div>
          <div>${leader ? `${teamBadge(leader)} ${a.status === 'sold' ? 'bought' : 'leading'}` : `<span class="muted">${a.status === 'unsold' ? 'Unsold' : 'No bids yet'}</span>`}</div>
        </div>
      </div>`;
  }

  const bidButtons = stats.map((t, i) => {
    const err = live ? checkBid(S, t.id, next) : 'No live player';
    return `
      <button class="team-bid" style="${teamVars(t)}" data-act="bid" data-team="${t.id}" ${err ? 'disabled' : ''} title="${esc(err || `Bid ${next} for ${t.name}`)}">
        <span class="t">${esc(t.name)} <kbd>${i + 1}</kbd></span>
        <span class="a">${live ? fmt(next) : '—'}</span>
        <span class="r">${live && err ? esc(err) : `max ${fmt(t.maxBid)}`}</span>
      </button>`;
  }).join('');

  const log = S.log.slice(0, 40).map((l) => {
    const pl = playerById(l.playerId);
    const t = teamById(l.team);
    return `<li>${l.type === 'sold' ? teamBadge(t) : '<span class="status unsold">Unsold</span>'}
      <span class="grow"><b>${esc(pl?.name || '?')}</b>${l.type === 'sold' ? ` · ${fmt(l.price)}` : ''}</span>
      <button class="btn sm ghost" data-act="revert" data-id="${l.playerId}" title="Put back into the pool">Undo</button></li>`;
  }).join('');

  return `
    <div class="admin-grid">
      <div>
        <section class="panel card">
          <h2>1 · Bring a player to the block</h2>
          ${picker}
          ${current}
        </section>
        <section class="panel card">
          <h2>2 · Record bids</h2>
          <div class="bid-buttons">${bidButtons}</div>
          <div class="row" style="margin-top:12px">
            <input class="input" id="custom-amt" data-keep type="number" min="0" step="${S.settings.increment}" placeholder="Custom amount" style="width:150px" ${live ? '' : 'disabled'}>
            <select class="input" id="custom-team" data-keep style="width:150px" ${live ? '' : 'disabled'}>
              ${S.teams.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}
            </select>
            <button class="btn" data-act="custom-bid" ${live ? '' : 'disabled'}>Place bid</button>
            <button class="btn ghost" data-act="undo-bid" ${live && a.bids.length ? '' : 'disabled'}>↶ Undo last bid</button>
          </div>
        </section>
        <section class="panel card">
          <h2>3 · Close the lot</h2>
          <div class="result-buttons">
            <button class="btn gold lg" data-act="sold" ${live && a.team ? '' : 'disabled'}>🔨 SOLD${leader && live ? ` to ${esc(leader.name)} for ${fmt(a.bid)}` : ''}</button>
            <button class="btn danger lg" data-act="unsold" ${live ? '' : 'disabled'}>Unsold</button>
          </div>
          <div class="row" style="margin-top:10px"><button class="btn sm ghost" data-act="clear" ${a.status === 'idle' ? 'disabled' : ''}>Clear the stage</button></div>
          <div class="kbd-help">Shortcuts: <kbd>1</kbd>–<kbd>4</kbd> bid for Red/Blue/Purple/Yellow · <kbd>S</kbd> sold · <kbd>U</kbd> unsold · <kbd>Z</kbd> undo bid · <kbd>R</kbd> random player</div>
        </section>
      </div>
      <aside>
        <section class="panel card">
          <h2>Purses</h2>
          ${stats.map((t) => `<div class="mini-purse">${teamBadge(t)}<span>${fmt(t.left)} left · ${t.squad.length}/${S.settings.maxSquad}</span></div>`).join('')}
        </section>
        <section class="panel card">
          <h2>Results log</h2>
          ${log ? `<ul class="loglist">${log}</ul>` : '<p class="muted" style="margin:0">Nothing sold yet.</p>'}
        </section>
      </aside>
    </div>`;
}

function adminPlayers() {
  const list = filteredPlayers(ui.adminSearch);
  const rows = list.map((p) => {
    const t = teamById(p.team);
    return `<tr>
      <td><b>${esc(p.name)}</b><div class="muted">${esc(p.dept || '')}</div></td>
      <td>${(p.games || []).map((g) => `${GAME_ICON[g]} ${g}`).join('<br>') || '<span class="muted">—</span>'}</td>
      <td>${fmt(p.basePrice)}</td>
      <td><span class="status ${p.status}">${statusLabel[p.status]}</span>${p.status === 'sold' ? `<div style="margin-top:4px">${teamBadge(t)} ${fmt(p.price)}</div>` : ''}</td>
      <td class="actions">
        <button class="btn sm" data-act="edit-player" data-id="${p.id}">Edit</button>
        ${p.status !== 'available' ? `<button class="btn sm ghost" data-act="revert" data-id="${p.id}">Back to pool</button>` : ''}
        <button class="btn sm danger" data-act="delete-player" data-id="${p.id}">Delete</button>
      </td></tr>`;
  }).join('');
  return `
    <section class="panel card">
      <div class="row" style="justify-content:space-between;margin-bottom:14px">
        <h2 style="margin:0">Players (${S.players.length})</h2>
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
        <label class="field">Default base price<input class="input" type="number" min="0" name="basePrice" value="${st.basePrice}" required></label>
        <label class="field">Bid increment<input class="input" type="number" min="1" name="increment" value="${st.increment}" required></label>
        <label class="field">Max squad size<input class="input" type="number" min="1" name="maxSquad" value="${st.maxSquad}" required></label>
        <label class="field">Price cap per player (0 = no cap)<input class="input" type="number" min="0" name="maxBidCap" value="${st.maxBidCap || 0}"></label>
      </div>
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
  return `
    <section class="panel card">
      <h2>Backup</h2>
      <p class="muted">Download a backup before the auction starts and after it ends.</p>
      <div class="row">
        <button class="btn teal" data-act="export">⬇ Download backup (JSON)</button>
        <button class="btn" data-act="export-csv">⬇ Squads (CSV for Excel)</button>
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
    <label class="field">Department / designation<input class="input" name="dept" value="${esc(p?.dept)}" placeholder="e.g. Direct Taxes"></label>
    <div class="field">Plays<div class="checks">${GAMES.map((g) => `<label class="check"><input type="checkbox" name="games" value="${g}" ${games.includes(g) ? 'checked' : ''}> ${GAME_ICON[g]} ${g}</label>`).join('')}</div></div>
    <div class="grid-2">
      <label class="field">Base price<input class="input" type="number" min="0" name="basePrice" value="${p?.basePrice ?? S.settings.basePrice}"></label>
      <label class="field">Note (optional)<input class="input" name="note" value="${esc(p?.note)}" placeholder="e.g. Left-arm spinner"></label>
    </div>
    <div class="foot"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn gold">${p ? 'Save' : 'Add player'}</button></div>`,
  (fd) => {
    const data = { name: fd.get('name'), dept: fd.get('dept'), games: fd.getAll('games'), basePrice: fd.get('basePrice'), note: fd.get('note') };
    return p
      ? run((s) => actions.updatePlayer(s, p.id, data), 'Player updated')
      : run((s) => actions.addPlayer(s, data), `${data.name} added`);
  });
}

function importModal() {
  openModal(`
    <h2>Import players</h2>
    <p class="muted" style="margin:0">One player per line: <b>Name, Department, Games, Base price</b>. Separate games with <b>;</b>. You can paste straight from Excel.</p>
    <textarea class="input" name="text" placeholder="Arjun Rao, Direct Taxes, Cricket;Badminton, 30&#10;Meera Iyer, Audit, Chess;Carrom, 20" required></textarea>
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

// ── Downloads ──────────────────────────────────────
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function squadsCsv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Team', 'Player', 'Department', 'Games', 'Base price', 'Sold price', 'Status'].map(q).join(',')];
  [...S.players].sort((a, b) => (a.team || 'zz').localeCompare(b.team || 'zz')).forEach((p) =>
    lines.push([teamById(p.team)?.name || '', p.name, p.dept, (p.games || []).join('; '), p.basePrice, p.price ?? '', statusLabel[p.status]].map(q).join(',')));
  return lines.join('\r\n');
}

// ── Actions (clicks) ───────────────────────────────
const handlers = {
  projector: () => {
    document.body.classList.toggle('projector');
    if (document.body.classList.contains('projector')) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen();
  },
  logout: async () => { await store.logout(); toast('Signed out'); },
  bring: () => {
    const id = document.getElementById('pick')?.value;
    if (!id) return toast('Choose a player first', 'error');
    run((s) => actions.bring(s, id));
  },
  random: () => run((s) => actions.random(s)),
  bid: (el) => run((s) => actions.bid(s, el.dataset.team)),
  'custom-bid': () => {
    const amt = parseInt(document.getElementById('custom-amt').value, 10);
    const team = document.getElementById('custom-team').value;
    run((s) => actions.bid(s, team, amt)).then((ok) => { if (ok) document.getElementById('custom-amt').value = ''; });
  },
  'undo-bid': () => run((s) => actions.undoBid(s)),
  sold: () => run((s) => actions.sold(s)),
  unsold: () => run((s) => actions.unsold(s)),
  clear: () => run((s) => actions.clearStage(s)),
  revert: (el) => {
    const p = playerById(el.dataset.id);
    confirmModal('Put back into the pool?', `${esc(p?.name)} will be marked "Yet to auction"${p?.status === 'sold' ? ` and ${fmt(p.price)} pts go back to Team ${esc(teamById(p.team)?.name)}` : ''}.`, 'Put back',
      () => run((s) => actions.revert(s, el.dataset.id), 'Moved back to the pool'));
  },
  'add-player': () => playerModal(null),
  'edit-player': (el) => playerModal(playerById(el.dataset.id)),
  'delete-player': (el) => {
    const p = playerById(el.dataset.id);
    confirmModal('Delete player?', `${esc(p?.name)} will be removed${p?.status === 'sold' ? ` and ${fmt(p.price)} pts refunded to Team ${esc(teamById(p.team)?.name)}` : ''}. This cannot be undone.`, 'Delete',
      () => run((s) => actions.deletePlayer(s, el.dataset.id), 'Player deleted'));
  },
  import: () => importModal(),
  sample: () => run((s) => actions.importPlayers(s, SAMPLE_PLAYERS), (r) => `${r.added.length} sample players added`),
  export: () => download(`sports-day-2027-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, JSON.stringify(S, null, 2), 'application/json'),
  'export-csv': () => download('sports-day-2027-squads.csv', '﻿' + squadsCsv(), 'text/csv'),
  'reset-auction': () => confirmModal('Restart the auction?', 'All sales are cleared and every player goes back to the pool. Players and team settings are kept.', 'Restart auction',
    () => run((s) => actions.resetAuction(s), 'Auction restarted')),
  'factory-reset': () => confirmModal('Erase everything?', 'Deletes all players, sales and settings. Download a backup first. This cannot be undone.', 'Erase everything',
    () => run((s) => actions.factoryReset(s), 'All data erased')),
};

view.addEventListener('click', (e) => {
  const tab = e.target.closest('[data-tab]');
  if (tab) { ui.adminTab = tab.dataset.tab; render(); return; }
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) handlers[el.dataset.act]?.(el);
});

view.addEventListener('input', (e) => {
  const map = { 'f-search': 'search', 'admin-search': 'adminSearch' };
  if (map[e.target.id]) { ui[map[e.target.id]] = e.target.value; render(); }
});
view.addEventListener('change', async (e) => {
  const map = { 'f-status': 'status', 'f-game': 'game', 'f-team': 'team' };
  if (map[e.target.id]) { ui[map[e.target.id]] = e.target.value; render(); }
  if (e.target.id === 'restore-file' && e.target.files[0]) {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      confirmModal('Restore this backup?', 'Everything currently in the app is replaced by the backup file.', 'Restore',
        () => run((s) => actions.restore(s, data), 'Backup restored'));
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
    }
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    if (btn?.isConnected) btn.disabled = false;
  }
});

// Keyboard shortcuts for the auctioneer
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { modalRoot.innerHTML = ''; if (document.body.classList.contains('projector')) handlers.projector(); return; }
  if (route() !== 'admin' || ui.adminTab !== 'auction' || !store?.isAdmin() || modalRoot.innerHTML) return;
  if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  const k = e.key.toLowerCase();
  if (/^[1-4]$/.test(k)) { const t = S.teams[+k - 1]; if (t) run((s) => actions.bid(s, t.id)); }
  else if (k === 's') run((s) => actions.sold(s));
  else if (k === 'u') run((s) => actions.unsold(s));
  else if (k === 'z') run((s) => actions.undoBid(s));
  else if (k === 'r') run((s) => actions.random(s));
});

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
  const r = route();
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === r));

  // keep typed values + focus across re-renders
  const kept = {};
  view.querySelectorAll('[data-keep]').forEach((el) => { kept[el.id] = el.value; });
  const focusId = document.activeElement?.id;
  const sel = document.activeElement?.selectionStart;

  const fn = { live: liveView, teams: teamsView, players: playersView, rules: rulesView, admin: adminView }[r] || liveView;
  view.innerHTML = fn();

  Object.entries(kept).forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (el && !el.disabled && [...(el.options || [{ value: v }])].some((o) => o.value === v)) el.value = v;
  });
  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) { el.focus(); if (sel != null && el.setSelectionRange) try { el.setSelectionRange(sel, sel); } catch { /* number inputs */ } }
  }

  // bid bump animation
  const bidKey = `${S.auction.playerId}:${S.auction.bids.length}`;
  if (bidKey !== lastBidKey && S.auction.bids.length) document.getElementById('bid-amount')?.classList.add('bump');
  lastBidKey = bidKey;
}

function onState(state) {
  const prev = lastResult;
  S = state;
  render();
  const a = S.auction;
  if (prev !== undefined && a.resultId && a.resultId !== prev && a.status === 'sold') {
    const t = teamById(a.team);
    confetti([t?.color || '#C29537', '#C29537', '#ffffff', '#025B6A']);
  }
  lastResult = a.resultId;
}

function setConn() {
  const el = document.getElementById('conn');
  if (store.mode === 'live') { el.className = 'conn live'; el.textContent = 'LIVE'; }
  else { el.className = 'conn local'; el.textContent = 'LOCAL DEMO'; el.title = 'Data is saved in this browser only'; }
}

(async function start() {
  store = await createStore();
  setConn();
  store.onAuth(render);
  store.subscribe(onState);
  window.addEventListener('hashchange', () => { render(); view.focus({ preventScroll: true }); scrollTo(0, 0); });
})();
