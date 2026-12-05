// Writes demo data. Run only against an isolated, seeded test server.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = process.env.BASE_URL || 'http://localhost:3000';
const tokens = {};
async function call(user, path, body, expected = 200) {
  const r = await fetch(base + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tokens[user] },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (expected === null) return r.status;
  assert.equal(r.status, expected, JSON.stringify(data));
  return data;
}
for (const u of [
  'patient',
  'staff1',
  'staff3',
  'staff5',
  'caregiver1',
  'caregiver2',
  'caregiver3',
]) {
  tokens[u] = (await call(u, 'auth/login', { email: u + '@demo.com', password: 'demo123' })).token;
}
const feed = (u) => call(u, 'emergencies');
const read = (spo2) =>
  call('patient', 'readings', { type: 'spo2', spo2, pulse: 81, source: 'manual' }, 201);
const before = await feed('patient');
await read(98);
assert.deepEqual((await feed('patient')).map(c=>[c.id,c.version,c.status]),before.map(c=>[c.id,c.version,c.status]));
await read(89);
const first = (await feed('patient'))[0];
assert.equal(first.spo2, 89);
assert.equal(first.status, 'pending');
const id = first.id;
const view = async (u) => (await feed(u)).find((c) => c.id === id);
const act = (u, a, c, code) => call(u, 'emergencies/' + id + '/' + a, c, code);
for (const u of ['staff5', 'caregiver3']) assert.equal(await view(u), undefined);
assert.ok(await view('caregiver2'));
await act('caregiver1', 'ack', first);
assert.equal((await view('patient')).seen, '1');
assert.equal((await view('patient')).status, 'pending');
assert.equal((await view('caregiver2')).acknowledged_at, null);
assert.equal((await view('staff1')).family, undefined);
assert.equal((await view('staff1')).seen, undefined);
const key = randomUUID();
const sos = () => call('patient', 'emergencies/sos', { key });
for (const c of await Promise.all([sos(), sos()])) assert.equal(c.id, id);
assert.equal((await view('patient')).seen, '0');
const staff = ['staff1', 'staff3'];
const cards = await Promise.all(staff.map(view));
await act('staff5', 'claim', cards[0], 409);
await act('caregiver1', 'claim', cards[0], 403);
const results = await Promise.all(staff.map((u, i) => act(u, 'claim', cards[i], null)));
assert.deepEqual([...results].sort(), [200, 409]);
const w = results.indexOf(200);
await act(staff[1 - w], 'resolve', cards[1 - w], 409);
await read(88);
await act(staff[w], 'resolve', cards[w], 409);
const current = await view(staff[w]);
assert.equal(current.spo2, 88);
assert.ok(current.sos);
await act(staff[w], 'resolve', current);
assert.equal((await view('caregiver1')).status, 'resolved');
for (const action of ['release', 'resolve']) await act('caregiver1', action, current, 403);
await act('caregiver1', 'ack', current);
await act('caregiver2', 'ack', current);
const closed = await view('patient');
assert.equal(closed.status, 'resolved');
assert.equal(closed.owner, current.owner);
assert.equal(closed.family.filter((f) => f.seen).length, 2);
console.log('PASS independent family receipts before acceptance and after resolution');
assert.equal((await sos()).id, id);
console.log(
  'PASS routing, normal/red readings, acknowledgement, retries, concurrent claims, stale resolution and ownership',
);
const contacts = await call('patient', 'contacts');
const ids = contacts.hospitals.filter((h) => h.selected).map((h) => h.id);
const set = (ids, status) => call('patient', 'contacts', { action: 'hospitals', ids }, status);
await set([]);
const next = (await call('patient', 'emergencies/sos', { key: randomUUID() })).id;
assert.notEqual(next, id);
const latest = async (u) => (await feed(u)).find((c) => c.id === next);
assert.equal((await latest('patient')).hospitals, '0');
await set([ids[0]]);
assert.ok(await latest('staff1'));
assert.equal(await latest('staff3'), undefined);
await call('patient', 'contacts', {
  action: 'invite',
  email: 'caregiver3@demo.com',
  relationship: 'Mother',
});
assert.equal(await latest('caregiver3'), undefined);
const link = (await call('caregiver3', 'contacts')).find((x) => x.status === 'pending');
await call('caregiver3', 'contacts', { action: 'accept', id: link.id });
assert.ok(await latest('caregiver3'));
assert.ok((await latest('patient')).family.some((f) => f.relationship === 'Mother'));
await call('caregiver3', 'contacts', { action: 'decline', id: link.id });
assert.equal(await latest('caregiver3'), undefined);
await set(ids);
const change = async (u, action, status) =>
  call(u, 'emergencies/' + next + '/' + action, await latest(u), status);
await change('staff1', 'claim');
await set([], 409);
await change('staff3', 'release', 409);
await change('staff1', 'release');
await change('staff3', 'claim');
assert.ok((await latest('patient')).timeline.some((t) => t.detail.includes('released')));
await change('staff3', 'resolve');
console.log(
  'PASS selection, zero recipients, invitations, withdrawal, owner protection, release and reassignment',
);
