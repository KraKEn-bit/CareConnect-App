# API contract

Base URL: `http://localhost:3000/api`. All bodies are JSON. Protected endpoints need the header `Authorization: Bearer <token>`.

Errors always look like: `{ "error": "message" }` with a 4xx/5xx status.

## Health (done in setup)
`GET /api/health` → `200 { "status": "ok", "db": "ok" }`

## Auth (Member 2)
### `POST /api/auth/login`
Request: `{ "email": "doctor@demo.com", "password": "demo123" }`
Response `200`:
```json
{ "token": "eyJ...", "user": { "id": 1, "name": "Dr. Hasan", "role": "doctor" } }
```
Wrong email or password → `401 { "error": "Invalid email or password" }`

### `POST /api/auth/signup`
Request: `{ "name", "email", "password" (6–128 chars), "role": "patient" | "doctor" }`.
Patients may also send `date_of_birth` (YYYY-MM-DD), `sex`, `phone`, `emergency_contact`, and **`doctor_id`** (from `GET /api/auth/doctors`) to be assigned to that doctor. Doctors may send `specialty`, `phone`.
Response `201`: same shape as login. Email already used → `409`.

### `GET /api/auth/doctors` (public)
`[ { "id": 9, "name": "Dr. Hasan", "specialty": "Internal Medicine" } ]` for the sign-up doctor picker.

### `GET /api/auth/me` (any logged-in user)
Response `200`: `{ "id": 1, "name": "Dr. Hasan", "role": "doctor" }`

## Readings (Member 2)
### `POST /api/readings` (role: patient)
Request:
```json
{ "type": "spo2", "spo2": 97, "pulse": 82, "measured_at": "2026-12-05T07:30:00+06:00", "source": "manual" }
```
- `type`: only `"spo2"` for this milestone
- `spo2`: integer 50–100, `pulse`: integer 20–250
- `measured_at`: optional, defaults to now
- `source`: `"manual"`, `"photo"`, or `"health_connect"`

Response `201`:
```json
{ "id": 42, "type": "spo2", "spo2": 97, "pulse": 82, "measured_at": "...", "source": "manual",
  "flag": { "level": "green", "reason": "SpO2 in normal range" } }
```
Invalid values → `400 { "error": "spo2 must be between 50 and 100" }`

### `GET /api/readings/mine?days=30` (role: patient)
Response `200`: array of readings (same shape as above, newest first). Each reading also has `reviewed_at` and `reviewed_by` (doctor name) or `null`.

## Patient (role: patient)
### `GET /api/patient/summary`
```json
{ "doctor": { "id": 9, "name": "Dr. Hasan", "specialty": "Internal Medicine", "phone": "..." },
  "unread_notes": 1,
  "attention": { ...same as below... } }
```
### `GET /api/patient/notes`
Doctor's advice, newest first: `[ { "id", "message", "created_at", "read_at", "doctor", "reading_id" } ]`
### `POST /api/patient/notes/read`
Marks all advice as read → `{ "marked": 1 }`

## Doctor (Member 2)
### `GET /api/doctor/patients` (role: doctor)
Only patients assigned to this doctor. Sorted red first, then yellow, then green.
```json
[
  { "id": 3, "name": "Rahim Uddin", "age": 62,
    "latest": { "spo2": 89, "pulse": 104, "measured_at": "...", "source": "photo" },
    "flag": { "level": "red", "reason": "SpO2 below 92%" } }
]
```
`latest` and `flag` are `null` if the patient has no readings.

Each patient also has `attention`:
```json
{ "level": "red", "needs_action": true, "unreviewed": 5,
  "reasons": ["Latest SpO₂ 89% (below 92%)", "Falling: down 4 points over the last 6 readings", "9 points below their usual 98%"],
  "trend": { "direction": "falling" | "rising" | "stable" | "unknown", "change": -4, "readings": 6, "message": "..." },
  "baseline": { "usual": 98, "difference": -9, "below_usual": true },
  "last_reading_at": "..." }
```
`needs_action` is true while the level is not green and something is unreviewed (or readings stopped). Reviewing or sending advice clears it.

### `GET /api/doctor/patients/:id/readings?days=30` (role: doctor)
Only if the patient is assigned to this doctor, else `403`.
```json
{ "patient": { "id": 3, "name": "Rahim Uddin", "age": 62 },
  "readings": [ { "id": 40, "spo2": 89, "pulse": 104, "measured_at": "...", "source": "photo",
                  "flag": { "level": "red", "reason": "SpO2 below 92%" } } ] }
```
Readings are newest first. The response also has `profile` (`sex`, `phone`, `emergency_contact`) and `attention` (as above); each reading has `reviewed_at` and `reviewed_by`.

### `POST /api/doctor/readings/:id/review`
Marks one reading as reviewed → the reading.
### `POST /api/doctor/patients/:id/review`
Marks all of a patient's readings as reviewed → `{ "reviewed": 5 }`.
### `GET /api/doctor/patients/:id/notes`
Advice sent to this patient, newest first.
### `POST /api/doctor/patients/:id/notes`
Request `{ "message": "Rest and measure again in 1 hour", "reading_id": 42 }` (`reading_id` optional) → `201` note. Also marks the patient's readings as reviewed.
### `GET /api/doctor/alerts`
Unreviewed readings below 95% from your patients, sorted by urgency (red / lowest SpO₂ first), then newest (max 50):
`[ { "id", "patient": { "id", "name" }, "spo2", "pulse", "measured_at", "received_at", "source", "flag" } ]`

## Flag levels
`green` = normal, `yellow` = watch, `red` = needs attention. Rules live in `server/src/rules/spo2.js` (flag) and `server/src/rules/trend.js` (falling/rising, usual level). Default thresholds are placeholders for screening and must be confirmed by a doctor.
