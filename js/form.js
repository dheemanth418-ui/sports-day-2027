// A player's own form, opened from the common link (pick your name) or a personal e-mail link (form.html#<link code>).
// The player's date of birth is the password: it is asked every time the form is opened.
// Required: photo, name, level in each sport, favourite sports (one or more). Achievements are optional.
import { readPicture } from './picture.js?v=20261216cx';

const main = document.getElementById('main');
const who = document.getElementById('who');
let token = (location.hash.slice(1) || new URLSearchParams(location.search).get('t') || '').trim();
let dob = ''; // kept in memory only, never on the device
try { localStorage.removeItem('sd2027_form_codes'); } catch { /* codes from the old version, no longer used */ }
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = { Chess: '♞', Carrom: '◎', Badminton: '🏸', Cricket: '🏏' }; // same as the app

async function post(body) {
  const res = await fetch('api/form', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let json = {};
  try { json = await res.json(); } catch { /* empty */ }
  return { ok: res.ok, json };
}

// Shrink the picture to a 256px square JPEG (about 20 KB), keeping the face area.
async function photoData(file) {
  if (file.size > 40e6) throw new Error('This file is too big (over 40 MB). Please choose a smaller photo.');
  const img = await readPicture(file);
  const side = Math.min(img.width, img.height);
  if (!side) throw new Error('This picture is empty. Please choose another photo.');
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 3, side, side, 0, 0, 256, 256);
  return c.toDataURL('image/jpeg', 0.82);
}

const fail = (msg) => { who.textContent = 'Form not available'; main.innerHTML = `<div class="err">${esc(msg)}</div>`; };

// Date of birth box: digits only, the dashes are added as you type (DD-MM-YYYY).
const dobField = (id) => `
  <h2 style="margin-top:18px"><label for="${id}">Your date of birth <span class="req">*</span></label></h2>
  <p class="hint">This is the password for your form. Type it as DD-MM-YYYY, e.g. 26-09-1999.</p>
  <input id="${id}" type="text" inputmode="numeric" autocomplete="bday" maxlength="10" placeholder="DD-MM-YYYY" required>`;
function wireDob(input) {
  input.addEventListener('input', () => {
    const d = input.value.replace(/\D/g, '').slice(0, 8);
    const v = [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('-');
    if (v !== input.value) input.value = v;
  });
}
const dobOk = (v) => /^\d{2}-\d{2}-\d{4}$/.test(v);

// A private e-mail link: ask for the date of birth before showing the form.
function dobPrompt(name, error) {
  who.textContent = name ? `Hi ${name}, enter your date of birth to open your form.` : 'Enter your date of birth to open your form.';
  main.innerHTML = `
    <form id="unlock" class="card" novalidate>
      <div id="msg">${error ? `<div class="err">${esc(error)}</div>` : ''}</div>
      ${dobField('dob')}
      <button class="btn gold" id="go" style="margin-top:18px">Open my form</button>
    </form>`;
  const input = document.getElementById('dob');
  wireDob(input);
  input.focus();
  document.getElementById('unlock').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!dobOk(input.value)) { document.getElementById('msg').innerHTML = '<div class="err">Please enter your date of birth as DD-MM-YYYY.</div>'; return; }
    dob = input.value;
    main.innerHTML = '<div class="loading">Opening…</div>';
    start();
  });
}

async function chooser() {
  who.textContent = 'Find your name and enter your date of birth to open your form.';
  let r;
  try { r = await post({ list: true }); } catch { return fail('No internet connection. Please check it and open the link again.'); }
  if (!r.ok) return fail(r.json.error || 'The form could not be opened.');
  const players = r.json.players || [];
  if (!players.length) return fail('The player list is not ready yet. Please try again later.');
  main.innerHTML = `
    <form id="pick" class="card" novalidate>
      <div id="msg"></div>
      <h2><label for="who-sel">Your name <span class="req">*</span></label></h2>
      <p class="hint">Choose yourself from the list.</p>
      <input id="who-find" type="text" placeholder="🔍 Type to search…" autocomplete="off" style="margin-bottom:8px">
      <select id="who-sel" required><option value="">Choose your name…</option>${players.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
      ${dobField('who-dob')}
      <button class="btn gold" id="go" style="margin-top:18px">Open my form</button>
    </form>`;
  const sel = document.getElementById('who-sel');
  const find = document.getElementById('who-find');
  const dobIn = document.getElementById('who-dob');
  wireDob(dobIn);
  const msg = document.getElementById('msg');
  find.addEventListener('input', () => {
    const q = find.value.trim().toLowerCase();
    const hits = [];
    [...sel.options].forEach((o, i) => { const show = !i || !q || o.text.toLowerCase().includes(q); o.hidden = !show; if (show && i) hits.push(o); });
    if (hits.length === 1) sel.value = hits[0].value;
  });
  document.getElementById('pick').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!sel.value) { msg.innerHTML = '<div class="err">Please choose your name.</div>'; return; }
    if (!dobOk(dobIn.value)) { msg.innerHTML = '<div class="err">Please enter your date of birth as DD-MM-YYYY.</div>'; dobIn.focus(); return; }
    const btn = document.getElementById('go');
    btn.disabled = true;
    btn.textContent = 'Opening…';
    let r2;
    try { r2 = await post({ pick: sel.value, dob: dobIn.value }); } catch { r2 = { ok: false, json: { error: 'No internet connection. Please try again.' } }; }
    if (!r2.ok) {
      btn.disabled = false;
      btn.textContent = 'Open my form';
      msg.innerHTML = `<div class="err">${esc(r2.json.error || 'Could not open your form. Please try again.')}</div>`;
      return;
    }
    token = r2.json.token;
    main.innerHTML = '<div class="loading">Loading…</div>';
    window.scrollTo(0, 0);
    start();
  });
}

async function start() {
  if (!token) return chooser();
  let r;
  try { r = await post({ token, dob }); } catch { return fail('No internet connection. Please check it and open the link again.'); }
  if (!r.ok && r.json.needDob) return dobPrompt(r.json.name, dob ? r.json.error : '');
  if (!r.ok) return fail(r.json.error || 'This form could not be opened.');
  const { name, profile, photo, games, levels } = r.json;
  who.textContent = profile ? `Hi ${name}, you have already sent this form. You can change your answers and send it again.` : `Hi ${name}, please fill in the form. It takes about 2 minutes.`;
  let newPhoto = null;
  const p = profile || {};
  const favs = p.favourites || (p.favourite ? [p.favourite] : []);
  const radios = (group, values, current, cls = '') => `<div class="opts ${cls}" role="radiogroup">${values.map((v) => `
    <label><input type="radio" name="${group}" value="${v}" ${current === v ? 'checked' : ''} required><span>${group === 'favourite' ? `${ICON[v] || ''} ` : ''}${v}</span></label>`).join('')}</div>`;

  main.innerHTML = `
    <form id="f" novalidate>
      <div id="msg"></div>
      <section class="card" id="sec-photo">
        <h2>Your photo <span class="req">*</span></h2>
        <p class="hint">A clear photo of your face. It will be shown on the big screen during the auction.</p>
        <div class="photo">
          <div class="pic" id="pic" ${photo ? `style="background-image:url('${photo}')"` : ''}>${photo ? '' : 'No photo yet'}</div>
          <div>
            <label class="btn" for="file">📷 ${photo ? 'Change photo' : 'Choose photo'}</label>
            <input id="file" type="file" accept="image/*,.heic,.heif" hidden>
          </div>
        </div>
      </section>
      <section class="card" id="sec-name">
        <h2><label for="name">Your name <span class="req">*</span></label></h2>
        <p class="hint">As you would like it shown on the screen.</p>
        <input id="name" type="text" maxlength="80" autocomplete="name" value="${esc(p.name || name)}" required>
      </section>
      <section class="card" id="sec-levels">
        <h2>Your level in each sport <span class="req">*</span></h2>
        <p class="hint">Choose one for every sport.</p>
        ${games.map((g) => `<div class="sport" id="lvl-${g}"><b>${ICON[g] || ''} ${g}</b>${radios(`level-${g}`, levels, p.levels?.[g])}</div>`).join('')}
      </section>
      <section class="card" id="sec-fav">
        <h2>Favourite sport <span class="req">*</span></h2>
        <p class="hint">Choose one or more.</p>
        <div class="opts four">${games.map((g) => `
          <label><input type="checkbox" name="favourites" value="${g}" ${favs.includes(g) ? 'checked' : ''}><span>${ICON[g] || ''} ${g}</span></label>`).join('')}</div>
      </section>
      <section class="card" id="sec-ach">
        <h2><label for="ach">Previous achievements in sports <span class="opt">(optional)</span></label></h2>
        <p class="hint">Medals, tournaments, teams you played for.</p>
        <textarea id="ach" maxlength="600">${esc(p.achievements || '')}</textarea>
      </section>
      <button class="btn gold" id="send">${profile ? 'Send my updated form' : 'Send my form'}</button>
    </form>`;

  const form = document.getElementById('f');
  const msg = document.getElementById('msg');
  const pic = document.getElementById('pic');
  document.getElementById('file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    msg.innerHTML = '';
    pic.textContent = 'Reading photo…';
    try {
      newPhoto = await photoData(file);
      pic.style.backgroundImage = `url('${newPhoto}')`;
      pic.textContent = '';
      document.getElementById('sec-photo').classList.remove('missing');
    } catch (err) {
      pic.textContent = newPhoto || photo ? '' : 'No photo yet';
      msg.innerHTML = `<div class="err">${esc(err.message)}</div>`;
      msg.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    e.target.value = ''; // choosing the same file again still works
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    document.querySelectorAll('.missing').forEach((x) => x.classList.remove('missing'));
    const val = (n) => form.querySelector(`input[name="${n}"]:checked`)?.value || '';
    const answers = {
      name: document.getElementById('name').value.trim(),
      levels: Object.fromEntries(games.map((g) => [g, val(`level-${g}`)])),
      favourites: [...form.querySelectorAll('input[name="favourites"]:checked')].map((x) => x.value),
      achievements: document.getElementById('ach').value.trim(),
    };
    const missing = [];
    if (!newPhoto && !photo) missing.push(['sec-photo', 'your photo']);
    if (!answers.name) missing.push(['sec-name', 'your name']);
    games.forEach((g) => { if (!answers.levels[g]) missing.push([`lvl-${g}`, `your level in ${g}`]); });
    if (!answers.favourites.length) missing.push(['sec-fav', 'your favourite sport']);
    if (missing.length) {
      missing.forEach(([id]) => document.getElementById(id).classList.add('missing'));
      msg.innerHTML = `<div class="err">Please add ${missing.map(([, l]) => l).join(', ')}.</div>`;
      document.getElementById(missing[0][0]).scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const btn = document.getElementById('send');
    btn.disabled = true;
    btn.textContent = 'Sending…';
    let r2;
    try { r2 = await post({ token, dob, answers, photo: newPhoto }); } catch { r2 = { ok: false, json: { error: 'No internet connection. Please try again.' } }; }
    if (!r2.ok) {
      btn.disabled = false;
      btn.textContent = 'Send my form';
      msg.innerHTML = `<div class="err">${esc(r2.json.error || 'Not sent. Please try again.')}</div>`;
      msg.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    who.textContent = `Thank you, ${answers.name}!`;
    main.innerHTML = `<div class="card done"><div class="tick">✅</div><h2>Your form has been sent</h2>
      <p class="hint">See you at the auction! To change anything, open the link again and enter your date of birth.</p></div>`;
    window.scrollTo(0, 0);
  });
}

start();
