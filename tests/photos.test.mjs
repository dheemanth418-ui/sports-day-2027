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
  console.log('ALL TESTS PASSED');
} finally {
  await rm(dir, { recursive: true, force: true });
}
