import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handle, fileStorage, parseDob } from '../lib/core.js';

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

  // ── Dates of birth ──
  assert.equal(parseDob('26-09-1999'), '1999-09-26');
  assert.equal(parseDob('26/9/1999'), '1999-09-26');
  assert.equal(parseDob('26.09.1999'), '1999-09-26');
  assert.equal(parseDob('26091999'), '1999-09-26');
  assert.equal(parseDob('1999-09-26'), '1999-09-26');
  assert.equal(parseDob('31-02-1999'), '', 'not a real date');
  assert.equal(parseDob('26-09-2999'), '', 'in the future');
  assert.equal(parseDob('hello'), '');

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
  // The date of birth is the password
  assert.equal((await call('POST', 'form', { token: link })).status, 403, 'no DOB set yet: form not open');
  assert.equal((await call('PUT', 'forms', { dobs: { p9: '31-02-1999' } }, admin)).status, 400, 'not a real date');
  f = (await call('PUT', 'forms', { dobs: { p9: '26-09-1999', p1: '01/01/2000', ghost: '01-01-2000' } }, admin)).json;
  assert.deepEqual(f.dobs, { p9: '1999-09-26', p1: '2000-01-01' });
  assert.ok(!JSON.stringify((await call('GET', 'state')).json).includes('1999-09-26'), 'DOBs never public');
  assert.ok(!JSON.stringify((await call('GET', 'photos')).json).includes('1999-09-26'), 'DOBs never public');
  const r1 = await call('POST', 'form', { token: link });
  assert.equal(r1.status, 401);
  assert.ok(r1.json.needDob);
  assert.equal(r1.json.name, 'Bina');
  assert.equal((await call('POST', 'form', { token: link, dob: '27-09-1999' })).status, 401, 'wrong DOB');
  const loaded = (await call('POST', 'form', { token: link, dob: '26-09-1999' })).json;
  assert.equal(loaded.name, 'Bina');
  assert.equal(loaded.profile, null);
  const dob9 = '26091999';
  const answers = { name: 'Bina K', levels: { Chess: 'Pro', Carrom: 'Beginner', Badminton: 'Intermediate', Cricket: 'Beginner' }, favourite: 'Chess', achievements: 'District chess runner-up', jerseyName: 'bina', jerseyNumber: '07' };
  assert.equal((await call('POST', 'form', { token: link, answers, photo: jpeg })).status, 401, 'saving needs the DOB too');
  let r2 = await call('POST', 'form', { token: link, dob: dob9, answers });
  assert.match(r2.json.error, /photo/, 'photo is compulsory');
  r2 = await call('POST', 'form', { token: link, dob: dob9, answers: { ...answers, levels: { ...answers.levels, Cricket: '' } }, photo: jpeg });
  assert.match(r2.json.error, /Cricket/);
  r2 = await call('POST', 'form', { token: link, dob: dob9, answers: { ...answers, favourite: '' }, photo: jpeg });
  assert.match(r2.json.error, /favourite/);
  r2 = await call('POST', 'form', { token: link, dob: dob9, answers: { ...answers, jerseyName: 'b@d' }, photo: jpeg });
  assert.match(r2.json.error, /jersey/i);
  r2 = await call('POST', 'form', { token: link, dob: dob9, answers: { ...answers, jerseyNumber: '100' }, photo: jpeg });
  assert.match(r2.json.error, /jersey number/i);
  // two players at the same moment: both answers kept
  await call('PUT', 'forms', { ensure: ['p1'] }, admin);
  const both = await Promise.all([
    call('POST', 'form', { token: link, dob: dob9, answers, photo: jpeg }),
    call('POST', 'form', { token: f.links.p1, dob: '01-01-2000', answers: { ...answers, name: 'Asha' }, photo: jpeg }),
  ]);
  both.forEach((x) => assert.equal(x.status, 200));
  const pub = (await call('GET', 'photos')).json;
  assert.equal(pub.profiles.p9.name, 'Bina K');
  assert.equal(pub.profiles.p9.jerseyName, 'BINA');
  // Jersey is optional for now (collected after the auction).
  { const { jerseyName, jerseyNumber, ...noJersey } = answers; const r3 = await call('POST', 'form', { token: link, dob: dob9, answers: noJersey, photo: jpeg }); assert.equal(r3.status, 200, JSON.stringify(r3.json)); }
  r2 = await call('POST', 'form', { token: link, dob: dob9, answers, photo: jpeg });
  assert.equal(pub.profiles.p9.jerseyNumber, '7');
  assert.equal(pub.profiles.p1.name, 'Asha');
  assert.ok(pub.photos.p9 && pub.photos.p1);
  // sending again keeps the photo already on file
  assert.equal((await call('POST', 'form', { token: link, dob: dob9, answers: { ...answers, favourite: 'Cricket' } })).status, 200);
  assert.equal((await call('GET', 'photos')).json.profiles.p9.favourite, 'Cricket');
  // several favourite sports, and achievements are optional
  assert.equal((await call('POST', 'form', { token: link, dob: dob9, answers: { ...answers, favourite: undefined, favourites: ['Cricket', 'Chess', 'Golf'], achievements: '' } })).status, 200);
  { const pr = (await call('GET', 'photos')).json.profiles.p9; assert.deepEqual(pr.favourites, ['Chess', 'Cricket']); assert.equal(pr.achievements, ''); }

  // ── Common link: pick your name, type your date of birth ──
  const names = (await call('POST', 'form', { list: true })).json.players;
  assert.deepEqual(names.map((p) => p.name), ['Asha', 'Bina']);
  assert.ok(!JSON.stringify(names).includes('@'), 'no e-mails in the public list');
  assert.ok(!JSON.stringify(names).includes('1999'), 'no DOBs in the public list');
  await store.set('sd2027:state', JSON.stringify({ players: [{ id: 'p1', name: 'Asha' }, { id: 'p9', name: 'Bina' }, { id: 'p5', name: 'Chetan' }], teams: [] }));
  assert.equal((await call('POST', 'form', { pick: 'ghost', dob: '01-01-2000' })).status, 404);
  assert.equal((await call('POST', 'form', { pick: 'p5', dob: '01-01-2000' })).status, 403, 'no DOB for Chetan yet');
  await call('PUT', 'forms', { dobs: { p5: '05-05-1995' } }, admin);
  assert.equal((await call('POST', 'form', { pick: 'p5' })).status, 401, 'DOB required');
  assert.equal((await call('POST', 'form', { pick: 'p5', dob: '01-01-2000' })).status, 401, 'wrong DOB refused');
  const c = await call('POST', 'form', { pick: 'p5', dob: '05-05-1995' });
  assert.equal(c.status, 200);
  assert.equal((await call('POST', 'form', { token: c.json.token })).json.name, 'Chetan');
  assert.equal((await call('POST', 'form', { token: c.json.token.replace(/.$/, (x) => (x === 'A' ? 'B' : 'A')) })).status, 404, 'forged code refused');
  assert.equal((await call('POST', 'form', { token: c.json.token.replace('.p5.', '.p9.') })).status, 404, 'code only works for its own player');
  assert.equal((await call('POST', 'form', { token: c.json.token, answers, photo: jpeg })).status, 200);
  assert.equal((await call('GET', 'photos')).json.profiles.p5.jerseyName, 'BINA');
  assert.equal((await call('POST', 'form', { pick: 'p5', dob: '05-05-1995' })).status, 200, 'a sent form can be reopened with the DOB');
  // changing the DOB cancels codes given out before
  await call('PUT', 'forms', { dobs: { p5: '06-05-1995' } }, admin);
  assert.equal((await call('POST', 'form', { token: c.json.token })).status, 404, 'old code stops working');
  // too many wrong dates: locked for a while, even for the right date
  for (let i = 0; i < 5; i++) await call('POST', 'form', { pick: 'p5', dob: '01-01-2001' });
  const locked = await call('POST', 'form', { pick: 'p5', dob: '06-05-1995' });
  assert.equal(locked.status, 429);
  assert.match(locked.json.error, /Too many/);
  await call('PUT', 'forms', { dobs: { p5: '06-05-1995' } }, admin); // the admin saving the DOB again unlocks it
  assert.equal((await call('POST', 'form', { pick: 'p5', dob: '06-05-1995' })).status, 200);

  // ── Clear all answers (test data) ──
  await call('PUT', 'photos', { set: { p7: jpeg } }, admin); // a photo the admin added, not from a form
  assert.equal((await call('PUT', 'forms', { clearAnswers: true })).status, 401);
  f = (await call('PUT', 'forms', { clearAnswers: true }, admin)).json;
  assert.deepEqual(f.profiles, {});
  const after = (await call('GET', 'photos')).json;
  assert.deepEqual(after.profiles, {});
  assert.deepEqual(Object.keys(after.photos), ['p7'], 'photos sent with forms removed, admin photo kept');
  assert.equal(f.dobs.p9, '1999-09-26', 'DOBs kept');
  assert.equal(f.links.p9, link, 'links kept');
  assert.equal(f.emails.p1, 'asha@example.com', 'e-mails kept');
  console.log('ALL TESTS PASSED');
} finally {
  await rm(dir, { recursive: true, force: true });
}
