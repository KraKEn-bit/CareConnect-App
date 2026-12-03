// Contract tests: check that the running server returns exactly what docs/API.md promises.
// Owner: project lead. Run with the server running and demo data seeded:
//   node --test tests/contract/*.test.js
// Endpoints that are not built yet (404) are skipped, not failed.
const test = require('node:test');
const assert = require('node:assert');

const BASE = (process.env.BASE_URL || 'http://localhost:3000') + '/api';
const LEVELS = ['green', 'yellow', 'red'];

async function call(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* not json */ }
  return { status: res.status, data };
}
const isNotBuilt = (r) => r.status === 404 && r.data && r.data.error === 'Not found';

function assertFlag(flag) {
  assert.ok(flag && LEVELS.includes(flag.level), `flag.level must be one of ${LEVELS}`);
  assert.strictEqual(typeof flag.reason, 'string');
}
function assertReading(r) {
  for (const k of ['id', 'spo2', 'pulse', 'measured_at', 'source']) assert.ok(k in r, `reading missing "${k}"`);
  assert.strictEqual(typeof r.spo2, 'number', 'spo2 must be a number, not a string');
  assert.strictEqual(typeof r.pulse, 'number', 'pulse must be a number, not a string');
  assertFlag(r.flag);
}

test('GET /health', async () => {
  const r = await call('GET', '/health');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.data.status, 'ok');
});

test('API contract', async (t) => {
  const doctorLogin = await call('POST', '/auth/login', { email: 'doctor@demo.com', password: 'demo123' });
  if (isNotBuilt(doctorLogin)) return t.skip('auth not built yet');

  await t.test('login returns token and user', () => {
    assert.strictEqual(doctorLogin.status, 200);
    assert.strictEqual(typeof doctorLogin.data.token, 'string');
    const u = doctorLogin.data.user;
    assert.deepStrictEqual(Object.keys(u).sort(), ['id', 'name', 'role']);
    assert.strictEqual(u.role, 'doctor');
  });

  await t.test('wrong password is 401 with error', async () => {
    const r = await call('POST', '/auth/login', { email: 'doctor@demo.com', password: 'nope' });
    assert.strictEqual(r.status, 401);
    assert.strictEqual(typeof r.data.error, 'string');
  });

  const doctorToken = doctorLogin.data.token;
  const patientLogin = await call('POST', '/auth/login', { email: 'patient@demo.com', password: 'demo123' });
  const patientToken = patientLogin.data && patientLogin.data.token;

  await t.test('GET /auth/me', async () => {
    const r = await call('GET', '/auth/me', null, doctorToken);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.role, 'doctor');
    assert.strictEqual((await call('GET', '/auth/me')).status, 401, 'no token must be 401');
  });

  await t.test('POST /readings', async (t2) => {
    const r = await call('POST', '/readings', { type: 'spo2', spo2: 89, pulse: 101, source: 'manual' }, patientToken);
    if (isNotBuilt(r)) return t2.skip('readings not built yet');
    assert.ok([200, 201].includes(r.status), `expected 201, got ${r.status}`);
    assertReading(r.data);
    assert.strictEqual(r.data.flag.level, 'red', 'SpO2 89 must be red');

    const bad = await call('POST', '/readings', { type: 'spo2', spo2: 150, pulse: 80, source: 'manual' }, patientToken);
    assert.strictEqual(bad.status, 400, 'spo2 150 must be rejected');
    assert.strictEqual(typeof bad.data.error, 'string');
  });

  await t.test('GET /readings/mine', async (t2) => {
    const r = await call('GET', '/readings/mine?days=30', null, patientToken);
    if (isNotBuilt(r)) return t2.skip('readings not built yet');
    assert.strictEqual(r.status, 200);
    assert.ok(Array.isArray(r.data));
    if (r.data.length) assertReading(r.data[0]);
    for (let i = 1; i < r.data.length; i++) {
      assert.ok(new Date(r.data[i - 1].measured_at) >= new Date(r.data[i].measured_at), 'newest first');
    }
  });

  await t.test('GET /doctor/patients', async (t2) => {
    const r = await call('GET', '/doctor/patients', null, doctorToken);
    if (isNotBuilt(r)) return t2.skip('doctor endpoints not built yet');
    assert.strictEqual(r.status, 200);
    assert.ok(Array.isArray(r.data) && r.data.length > 0, 'demo doctor should have patients');
    let last = -1;
    for (const p of r.data) {
      for (const k of ['id', 'name', 'age', 'latest', 'flag']) assert.ok(k in p, `patient missing "${k}"`);
      if (p.flag) {
        assertFlag(p.flag);
        const rank = { red: 0, yellow: 1, green: 2 }[p.flag.level];
        assert.ok(rank >= last, 'must be sorted red, yellow, green');
        last = rank;
      }
    }
    const forbidden = await call('GET', '/doctor/patients', null, patientToken);
    assert.strictEqual(forbidden.status, 403, 'a patient must not see the doctor list');

    const detail = await call('GET', `/doctor/patients/${r.data[0].id}/readings?days=30`, null, doctorToken);
    assert.strictEqual(detail.status, 200);
    assert.ok(detail.data.patient && Array.isArray(detail.data.readings));
    if (detail.data.readings.length) assertReading(detail.data.readings[0]);
  });
});
