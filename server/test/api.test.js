// End-to-end API tests against a running CareConnect server + seeded PostgreSQL DB.
// Skips cleanly when the server is not running (e.g., unit-test CI stage before DB seed).
const test = require('node:test');
const assert = require('node:assert');

const BASE = (process.env.BASE_URL || 'http://localhost:3000') + '/api';

async function api(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

test('Backend API integration flow', async (t) => {
  let health;
  try {
    health = await api('GET', '/health');
  } catch {
    return t.skip('server not running');
  }
  if (!health || health.status !== 200) {
    return t.skip('server or database not ready');
  }

  const docLogin = await api('POST', '/auth/login', {
    email: 'doctor@demo.com',
    password: 'demo123',
  });
  if (docLogin.status !== 200) {
    return t.skip('demo seed data not loaded');
  }

  const doctorToken = docLogin.data.token;
  assert.strictEqual(typeof doctorToken, 'string');
  assert.strictEqual(docLogin.data.user.role, 'doctor');

  const badLogin = await api('POST', '/auth/login', {
    email: 'doctor@demo.com',
    password: 'wrong-password',
  });
  assert.strictEqual(badLogin.status, 401);
  assert.strictEqual(badLogin.data.error, 'Invalid email or password');

  const me = await api('GET', '/auth/me', null, doctorToken);
  assert.strictEqual(me.status, 200);
  assert.strictEqual(me.data.id, docLogin.data.user.id);

  const patLogin = await api('POST', '/auth/login', {
    email: 'patient@demo.com',
    password: 'demo123',
  });
  assert.strictEqual(patLogin.status, 200);
  const patientToken = patLogin.data.token;

  const measuredAt = new Date().toISOString();
  const redReading = await api(
    'POST',
    '/readings',
    { type: 'spo2', spo2: 89, pulse: 102, measured_at: measuredAt, source: 'manual' },
    patientToken
  );
  assert.strictEqual(redReading.status, 201);
  assert.strictEqual(redReading.data.flag.level, 'red');

  const duplicateReading = await api(
    'POST',
    '/readings',
    { type: 'spo2', spo2: 89, pulse: 102, measured_at: measuredAt, source: 'manual' },
    patientToken
  );
  assert.strictEqual(duplicateReading.status, 200);
  assert.strictEqual(duplicateReading.data.id, redReading.data.id);

  const invalidSpo2 = await api(
    'POST',
    '/readings',
    { type: 'spo2', spo2: 120, pulse: 80, source: 'manual' },
    patientToken
  );
  assert.strictEqual(invalidSpo2.status, 400);

  const doctorPostingReading = await api(
    'POST',
    '/readings',
    { type: 'spo2', spo2: 96, pulse: 75, source: 'manual' },
    doctorToken
  );
  assert.strictEqual(doctorPostingReading.status, 403);

  const mine = await api('GET', '/readings/mine?days=30', null, patientToken);
  assert.strictEqual(mine.status, 200);
  assert.ok(Array.isArray(mine.data) && mine.data.length > 0);

  const patientOnDoctorRoute = await api('GET', '/doctor/patients', null, patientToken);
  assert.strictEqual(patientOnDoctorRoute.status, 403);

  const patients = await api('GET', '/doctor/patients', null, doctorToken);
  assert.strictEqual(patients.status, 200);
  assert.ok(Array.isArray(patients.data) && patients.data.length > 0);

  const detail = await api(
    'GET',
    `/doctor/patients/${patients.data[0].id}/readings?days=30`,
    null,
    doctorToken
  );
  assert.strictEqual(detail.status, 200);
  assert.strictEqual(detail.data.patient.id, patients.data[0].id);

  const unassigned = await api('GET', '/doctor/patients/999999/readings?days=30', null, doctorToken);
  assert.strictEqual(unassigned.status, 403);

  const uniqueTag = Date.now();
  const patientSignup = await api('POST', '/auth/signup', {
    name: 'New Test Patient',
    email: `newpatient.${uniqueTag}@demo.com`,
    password: 'password123',
    role: 'patient',
    date_of_birth: '1975-05-20',
    sex: 'female',
  });
  assert.strictEqual(patientSignup.status, 201);
  assert.strictEqual(patientSignup.data.user.role, 'patient');
  assert.strictEqual(typeof patientSignup.data.token, 'string');

  const newPatientReading = await api(
    'POST',
    '/readings',
    { type: 'spo2', spo2: 96, pulse: 78, source: 'manual' },
    patientSignup.data.token
  );
  assert.strictEqual(newPatientReading.status, 201);
  assert.strictEqual(newPatientReading.data.flag.level, 'green');

  const duplicateSignup = await api('POST', '/auth/signup', {
    name: 'Duplicate User',
    email: `NEWPATIENT.${uniqueTag}@demo.com`,
    password: 'password123',
    role: 'patient',
  });
  assert.strictEqual(duplicateSignup.status, 409);

  const doctorSignup = await api('POST', '/auth/signup', {
    name: 'Dr. New Test',
    email: `newdoctor.${uniqueTag}@demo.com`,
    password: 'password123',
    role: 'doctor',
    specialty: 'General Medicine',
  });
  assert.strictEqual(doctorSignup.status, 201);
  assert.strictEqual(doctorSignup.data.user.role, 'doctor');

  const newDoctorPatients = await api('GET', '/doctor/patients', null, doctorSignup.data.token);
  assert.strictEqual(newDoctorPatients.status, 200);
  assert.deepStrictEqual(newDoctorPatients.data, []);

  const badRoleSignup = await api('POST', '/auth/signup', {
    name: 'Admin Attempt',
    email: `badrole.${uniqueTag}@demo.com`,
    password: 'password123',
    role: 'admin',
  });
  assert.strictEqual(badRoleSignup.status, 400);

  const hcMeasuredAt = new Date().toISOString();
  const hcReading = await api(
    'POST',
    '/readings',
    { type: 'spo2', spo2: 94, pulse: 84, measured_at: hcMeasuredAt, source: 'health_connect' },
    patientToken
  );
  assert.strictEqual(hcReading.status, 201);
  assert.strictEqual(hcReading.data.source, 'health_connect');
  assert.strictEqual(hcReading.data.flag.level, 'yellow');

  const hcDuplicate = await api(
    'POST',
    '/readings',
    { type: 'spo2', spo2: 94, pulse: 84, measured_at: hcMeasuredAt, source: 'health_connect' },
    patientToken
  );
  assert.strictEqual(hcDuplicate.status, 200);
  assert.strictEqual(hcDuplicate.data.id, hcReading.data.id);
});
