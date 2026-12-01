# Task 1: Database (PostgreSQL)

**Branch:** `database`
**You own:** `database/migrations/002_*.sql` and later, `database/seed/*.sql`
**Do not edit:** anything else (ask the project lead)

## What you are building
The tables that store users, patients, doctors, who-looks-after-whom, and every health reading. Plus demo data so the dashboard has something to show.

Read first: `docs/DATA-MODEL.md`. It lists every table and column. Build them **exactly** as written, because the backend member writes queries against those names.

## Steps and commits

### Commit 1: `Add core tables`
Create `database/migrations/002_core_tables.sql` with the `users`, `patients`, `doctors`, `care_assignments` tables from DATA-MODEL.md.
- Use `CHECK` constraints for the allowed `role` and `sex` values.
- Store emails in lowercase: add `CHECK (email = lower(email))`.

Test:
```
cd server
npm run migrate
```
You should see `Applied 002_core_tables.sql`. Check in psql: `\d users`.

### Commit 2: `Add readings table`
Create `database/migrations/003_readings.sql` with the `readings` table and its index.
- `CHECK (spo2 BETWEEN 50 AND 100)`, `CHECK (pulse BETWEEN 20 AND 250)`
- `UNIQUE (patient_id, type, measured_at)`: this stops the same reading being saved twice
- A `CHECK` that an `spo2` reading has a value: `CHECK (type <> 'spo2' OR spo2 IS NOT NULL)`

Never edit a migration after it is merged. If you need a change, add a new file (`004_...sql`).

### Commit 3: `Add demo users and assignments`
Create `database/seed/001_demo_users.sql`. Password for every demo account: `demo123`.
Make the hash in SQL (pgcrypto is already enabled by `001_extensions.sql`):
```sql
INSERT INTO users (name, email, password_hash, role)
VALUES ('Dr. Hasan', 'doctor@demo.com', crypt('demo123', gen_salt('bf')), 'doctor')
ON CONFLICT (email) DO NOTHING;
```
Create:
- 2 doctors: `doctor@demo.com`, `doctor2@demo.com`
- 8 patients: `patient@demo.com` and `patient2@demo.com` … `patient8@demo.com`, with realistic Bangladeshi names, birth dates (ages 40–75), sex, phone, emergency contact
- Assign 6 patients to Dr. Hasan and 2 to doctor2 in `care_assignments`

Use `ON CONFLICT DO NOTHING` everywhere so `npm run seed` can run twice. Look up ids with sub-queries (`(SELECT id FROM users WHERE email = 'patient@demo.com')`), never hard-code numbers.

### Commit 4: `Add 30 days of synthetic SpO2 readings`
Create `database/seed/002_demo_readings.sql`. For every patient, 2 readings a day for 30 days, with `is_synthetic = true` and `source` a mix of `manual` and `photo`.
Use `generate_series` so you don't type 480 rows:
```sql
INSERT INTO readings (patient_id, type, spo2, pulse, measured_at, source, is_synthetic)
SELECT p.user_id, 'spo2',
       LEAST(100, GREATEST(85, 97 + round(random()*2 - 1)::int)),
       70 + (random()*15)::int,
       date_trunc('hour', now()) - (n || ' hours')::interval,
       CASE WHEN n % 3 = 0 THEN 'photo' ELSE 'manual' END,
       true
FROM patients p, generate_series(0, 30*24, 12) AS n
ON CONFLICT DO NOTHING;
```
Then make **two patients worse** so the demo shows red/yellow: one whose SpO₂ drifts down to 88–91 over the last 5 days, one around 92–94.

### Commit 5: `Add useful views` (stretch)
`database/migrations/004_views.sql`: a view `latest_readings` with each patient's most recent SpO₂ reading (`DISTINCT ON (patient_id) ... ORDER BY patient_id, measured_at DESC`). Tell Member 2 it exists; it makes the doctor list query simple.

## Done when
- `npm run reset` (from `server/`) builds everything from zero without errors
- Running `npm run seed` a second time adds nothing and shows no errors
- `SELECT count(*) FROM readings;` shows about 480
- Inserting the same reading twice fails with a unique-violation error

## Help
- PostgreSQL docs: CREATE TABLE, CHECK constraints, generate_series
- Ask Claude: "Explain this SQL" or "Why does my migration fail with …"
