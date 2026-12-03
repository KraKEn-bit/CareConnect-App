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
Response `200`: array of readings (same shape as above, newest first).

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

### `GET /api/doctor/patients/:id/readings?days=30` (role: doctor)
Only if the patient is assigned to this doctor, else `403`.
```json
{ "patient": { "id": 3, "name": "Rahim Uddin", "age": 62 },
  "readings": [ { "id": 40, "spo2": 89, "pulse": 104, "measured_at": "...", "source": "photo",
                  "flag": { "level": "red", "reason": "SpO2 below 92%" } } ] }
```
Readings are newest first.

## Flag levels
`green` = normal, `yellow` = watch, `red` = needs attention. Rule lives in `server/src/rules/spo2.js`. Default thresholds are placeholders for screening and must be confirmed by a doctor.
