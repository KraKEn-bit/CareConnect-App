# Task 2: Backend API (Node.js + Express)

**Branch:** `backend`
**You own:** `server/src/routes/auth.js`, `server/src/routes/readings.js`, `server/src/routes/doctor.js`, everything in `server/src/middleware/` and `server/src/rules/`, and tests in `server/test/`
**Do not edit:** `server/src/app.js`, `db.js`, `index.js`, `errors.js`, `routes/health.js`, `package.json` (ask the project lead if you need a new package)

## What you are building
The endpoints in `docs/API.md`: login, saving a reading, a patient's own readings, and the doctor's patient list. Plus the rule that colours each SpO₂ reading green, yellow or red.

Read first: `docs/API.md` (the exact JSON you must return) and `docs/DATA-MODEL.md` (the tables).

### How routes are loaded
You never touch `app.js`. Any file in `server/src/routes/` that ends like this is loaded automatically:
```js
module.exports = { path: '/readings', router };
```
Look at `routes/health.js` as the example.

## Steps and commits

### Commit 1: `Add SpO2 flag rule`
`server/src/rules/spo2.js`:
```js
function flagSpo2(spo2) { /* returns { level: 'green'|'yellow'|'red', reason: '...' } */ }
module.exports = { flagSpo2 };
```
Default thresholds (placeholders until a doctor confirms): `>= 95` green, `92–94` yellow, `< 92` red. Put the numbers in constants at the top of the file, not inside the `if`s.

Test it with Node's built-in test runner, `server/test/spo2.test.js`:
```js
const test = require('node:test');
const assert = require('node:assert');
const { flagSpo2 } = require('../src/rules/spo2');
test('95 is green', () => assert.strictEqual(flagSpo2(95).level, 'green'));
// add: 94 yellow, 92 yellow, 91 red, 100 green
```
Run `npm test`. This commit needs no database, so you can start on day 1.

### Commit 2: `Add login and auth middleware`
- `server/src/middleware/auth.js`: `requireAuth(...roles)` reads `Authorization: Bearer <token>`, verifies it with `jsonwebtoken` and `process.env.JWT_SECRET`, puts `{ id, role, name }` on `req.user`. Wrong or missing token → 401. Wrong role → 403.
- `server/src/routes/auth.js` (`path: '/auth'`):
  - `POST /login`: find user by lowercase email, compare with `bcryptjs.compare`, return `{ token, user }`. Token expires in 7 days. Same 401 message for wrong email and wrong password.
  - `GET /me`: `requireAuth()` then return `req.user`.

Use `throw httpError(401, '...')` from `../errors` for clean errors. Wrap async handlers so errors reach Express (Express 4 needs `.catch(next)`, or a small `asyncHandler` helper in your middleware folder).

Test with the demo account `doctor@demo.com` / `demo123` (Member 1's seed). Use Thunder Client / Postman, or:
```
curl -X POST http://localhost:3000/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"doctor@demo.com\",\"password\":\"demo123\"}"
```

### Commit 3: `Add readings endpoints`
`server/src/routes/readings.js` (`path: '/readings'`), role `patient`:
- `POST /`: validate (`type` must be `spo2`; `spo2` integer 50–100; `pulse` integer 20–250; `source` `manual` or `photo`), insert, return 201 with the reading **and** `flag` from `flagSpo2`.
- If the same reading already exists (Postgres error code `23505`), return the existing row with 200 instead of an error.
- `GET /mine?days=30`: the logged-in patient's readings, newest first, each with `flag`.

**Always use `$1, $2` parameters in SQL. Never build SQL by joining strings.**

### Commit 4: `Add doctor endpoints`
`server/src/routes/doctor.js` (`path: '/doctor'`), role `doctor`:
- `GET /patients`: only patients in `care_assignments` for `req.user.id`. Each with name, age (from `date_of_birth`), latest SpO₂ reading and its flag. Sort red, yellow, green. One SQL query with `DISTINCT ON` or `LEFT JOIN LATERAL`, not one query per patient.
- `GET /patients/:id/readings?days=30`: check the assignment first; if not assigned → 403.

### Commit 5: `Add API tests` (stretch)
`server/test/api.test.js` that logs in, posts a reading, and checks that a low SpO₂ comes back red. Needs the database running.

## Done when
- `npm test` passes
- Every endpoint in `docs/API.md` returns exactly the documented JSON
- The patient page and doctor page work with the real server (no `?mock=1`)
- A patient token on `/api/doctor/patients` gets 403

## Help
- Express routing, `pg` parameterised queries, `jsonwebtoken`, `bcryptjs` docs
- Ask Claude: "Review my readings route" or "Why do I get 500 on …"
