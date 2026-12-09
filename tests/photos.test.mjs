import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handle, fileStorage } from '../lib/core.js';

const dir = await mkdtemp(join(tmpdir(), 'sd27-photos-'));
const store = fileStorage(dir);
const call = (method, route, body = {}, headers = {}) => handle({ method, route, body, headers }, store);
const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

try {
  // No photos yet: the state says rev 0
  assert.equal((await call('GET', 'state')).json.photosRev, 0);
  assert.deepEqual((await call('GET', 'photos')).json.photos, {});

  // Only the admin can save
  const { token } = (await call('POST', 'setup', { password: 'secret123' })).json;
  assert.equal((await call('PUT', 'photos', { set: { p1: jpeg } })).status, 401);
  const admin = { 'x-admin-token': token };

  // Save, then the rev changes and anyone can read them
  const r = await call('PUT', 'photos', { set: { p1: jpeg, p2: jpeg } }, admin);
  assert.equal(r.status, 200);
  assert.equal((await call('GET', 'state')).json.photosRev, r.json.rev);
  assert.deepEqual(Object.keys((await call('GET', 'photos')).json.photos).sort(), ['p1', 'p2']);

  // Remove one; bad data is refused
  await call('PUT', 'photos', { set: { p2: null } }, admin);
  assert.deepEqual(Object.keys((await call('GET', 'photos')).json.photos), ['p1']);
  assert.equal((await call('PUT', 'photos', { set: { p3: 'javascript:alert(1)' } }, admin)).status, 400);
  assert.equal((await call('PUT', 'photos', { set: { p3: 'data:image/svg+xml;base64,PHN2Zz4=' } }, admin)).status, 400);
  assert.equal((await call('PUT', 'photos', { set: { p3: jpeg + 'A'.repeat(200000) } }, admin)).status, 400);
  assert.equal((await call('PUT', 'photos', { set: { '../x': jpeg } }, admin)).status, 400);
  // ── Player forms ──
  await store.set('sd2027:state', JSON.stringify({ players: [{ id: 'p1', name: 'Asha' }, { id: 'p9', name: 'Bina' }], teams: [] }));
  assert.equal((await call('GET', 'forms')).status, 401);
  let f = (await call('PUT', 'forms', { ensure: ['p1', 'p9', 'ghost'], emails: { p1: 'asha@example.com' } }, admin)).json;
  assert.deepEqual(Object.keys(f.links).sort(), ['p1', 'p9']);
  assert.equal(f.emails.p1, 'asha@example.com');
  const link = f.links.p9;
  f = (await call('PUT', 'forms', { ensure: ['p9'] }, admin)).json;
  assert.equal(f.links.p9, link, 'existing links never change');
  assert.equal((await call('PUT', 'forms', { emails: { p9: 'not an email' } }, admin)).status, 400);
  // e-mails and links never appear in public data
  assert.ok(!JSON.stringify((await call('GET', 'state')).json).includes('asha@example.com'));
  assert.ok(!JSON.stringify((await call('GET', 'photos')).json).includes(link));

  assert.equal((await call('POST', 'form', { token: 'x'.repeat(24) })).status, 404);
  const loaded = (await call('POST', 'form', { token: link })).json;
  assert.equal(loaded.name, 'Bina');
  assert.equal(loaded.profile, null);
  const answers = { name: 'Bina K', levels: { Chess: 'Pro', Carrom: 'Beginner', Badminton: 'Intermediate', Cricket: 'Beginner' }, favourite: 'Chess', achievements: 'District chess runner-up', jerseyName: 'bina', jerseyNumber: '07' };
  let r2 = await call('POST', 'form', { token: link, answers });
  assert.match(r2.json.error, /photo/, 'photo is compulsory');
  r2 = await call('POST', 'form', { token: link, answers: { ...answers, levels: { ...answers.levels, Cricket: '' } }, photo: jpeg });
  assert.match(r2.json.error, /Cricket/);
  r2 = await call('POST', 'form', { token: link, answers: { ...answers, achievements: ' ' }, photo: jpeg });
  assert.match(r2.json.error, /achievements/);
  r2 = await call('POST', 'form', { token: link, answers: { ...answers, jerseyName: '' }, photo: jpeg });
  assert.match(r2.json.error, /jersey/i);
  r2 = await call('POST', 'form', { token: link, answers: { ...answers, jerseyNumber: '100' }, photo: jpeg });
  assert.match(r2.json.error, /jersey number/i);
  // two players at the same moment: both answers kept
  await call('PUT', 'forms', { ensure: ['p1'] }, admin);
  const both = await Promise.all([
    call('POST', 'form', { token: link, answers, photo: jpeg }),
    call('POST', 'form', { token: f.links.p1, answers: { ...answers, name: 'Asha' }, photo: jpeg }),
  ]);
  both.forEach((x) => assert.equal(x.status, 200));
  const pub = (await call('GET', 'photos')).json;
  assert.equal(pub.profiles.p9.name, 'Bina K');
  assert.equal(pub.profiles.p9.jerseyName, 'BINA');
  assert.equal(pub.profiles.p9.jerseyNumber, '7');
  assert.equal(pub.profiles.p1.name, 'Asha');
  assert.ok(pub.photos.p9 && pub.photos.p1);
  // sending again keeps the photo already on file
  assert.equal((await call('POST', 'form', { token: link, answers: { ...answers, favourite: 'Cricket' } })).status, 200);
  assert.equal((await call('GET', 'photos')).json.profiles.p9.favourite, 'Cricket');
  // ── Common link: pick your name, confirm your e-mail ──
  const names = (await call('POST', 'form', { list: true })).json.players;
  assert.deepEqual(names.map((p) => p.name), ['Asha', 'Bina']);
  assert.ok(!JSON.stringify(names).includes('@'), 'no e-mails in the public list');
  assert.equal((await call('POST', 'form', { pick: 'p1', email: 'someone@example.com' })).status, 403, 'e-mail on file must match');
  let c = await call('POST', 'form', { pick: 'p1', email: ' ASHA@example.com ' });
  assert.equal(c.status, 200);
  assert.equal((await call('POST', 'form', { token: c.json.token })).json.name, 'Asha');
  assert.equal((await call('POST', 'form', { token: c.json.token.replace(/.$/, (x) => (x === 'A' ? 'B' : 'A')) })).status, 404, 'forged code refused');
  assert.equal((await call('POST', 'form', { token: c.json.token.replace('.p1.', '.p9.') })).status, 404, 'code only works for its own player');
  // a player with no e-mail on file: the first e-mail is saved, then it must match
  await store.set('sd2027:state', JSON.stringify({ players: [{ id: 'p1', name: 'Asha' }, { id: 'p9', name: 'Bina' }, { id: 'p5', name: 'Chetan' }], teams: [] }));
  assert.equal((await call('POST', 'form', { pick: 'p5', email: 'asha@example.com' })).status, 403, "can't use another player's e-mail");
  assert.equal((await call('POST', 'form', { pick: 'p5', email: 'nope' })).status, 400);
  c = await call('POST', 'form', { pick: 'p5', email: 'chetan@example.com' });
  assert.equal(c.status, 200);
  assert.equal((await call('POST', 'form', { pick: 'p5', email: 'other@example.com' })).status, 403);
  assert.equal((await call('POST', 'form', { token: c.json.token, answers, photo: jpeg })).status, 200);
  assert.equal((await call('GET', 'photos')).json.profiles.p5.jerseyName, 'BINA');
  assert.equal((await call('GET', 'forms', {}, admin)).json.emails.p5, 'chetan@example.com', 'admin sees the typed e-mail');
  console.log('ALL TESTS PASSED');
} finally {
  await rm(dir, { recursive: true, force: true });
}
