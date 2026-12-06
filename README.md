# CareConnect

A remote health monitoring system. Patients take a reading at home (oximeter, BP cuff, glucometer, thermometer), CareConnect collects it, checks it against simple rules, and shows it to their doctor.

**Current milestone (partial demo):** SpO₂ + pulse from a JPD-500D oximeter, entered by typing or photo-scan, saved on the server, flagged by rules, and shown on the doctor dashboard.

## Project structure (who owns what)

| Folder / file | Owner | What it is |
|---|---|---|
| `database/migrations/002+`, `database/seed/` | Member 1 (Database) | Tables and demo data |
| `server/src/routes/` (except `health.js`), `server/src/middleware/`, `server/src/rules/`, `server/src/services/` | Member 2 (Backend) | API endpoints, login, flag and trend rules, patient insights |
| `web/doctor/` | Member 3 (Doctor dashboard) | Doctor website |
| `web/patient/` | Member 4 (Patient app) | Patient mobile web app, typing + photo-scan |
| Everything else (`server/src/app.js`, `server/src/db.js`, `server/scripts/`, `web/shared/`, `docs/`, `tests/contract/`, `scripts/`, `.github/`, root files) | Project lead | Shared setup, automatic checks, reviews and merges. **Ask before changing.** |

Each member's instructions are in [`tasks/`](tasks). Team rules are in [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md); the lead reviews with [`docs/REVIEW-CHECKLIST.md`](docs/REVIEW-CHECKLIST.md). The API every part agrees on is in [`docs/API.md`](docs/API.md), and the tables are in [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md).

## Run it on your laptop (Windows)

You need **Node.js 20+** and **PostgreSQL 16** (or Docker Desktop).

1. Start the database, either way:
   - Docker: `docker compose up -d`
   - Or install PostgreSQL, then create a database: `createdb -U postgres careconnect`
2. Copy the settings file: `copy .env.example .env` and edit `DATABASE_URL` if your password differs.
3. Install and prepare:
   ```
   cd server
   npm install
   npm run migrate
   npm run seed
   ```
4. Start: `npm run dev` — the terminal prints a **phone URL** when Wi‑Fi is connected.
5. **Laptop + phone demo**
   - **Doctor (laptop):** http://localhost:3000/doctor/ → `doctor@demo.com` / `demo123`
   - **Patient (phone):** same Wi‑Fi → open the `http://192.168.x.x:3000/patient/` URL from the terminal (or http://localhost:3000/demo.html) → `patient@demo.com` / `demo123`
   - If the phone cannot connect: run `scripts/allow-careconnect-firewall.ps1` once **as Administrator**, or `cd server && npm run phone-url`

### Working before the backend is ready
The web pages can run on **mock data**: open `http://localhost:3000/doctor/?mock=1` or `/patient/?mock=1`. Mock data lives in `web/shared/mock-data.js`.

## Tech
Node.js + Express · PostgreSQL · plain HTML/CSS/JavaScript (no build step) · built-in SVG charts (work offline) · Tesseract.js for photo-scan (needs internet).

Demo walkthrough: [`docs/DEMO-SCRIPT.md`](docs/DEMO-SCRIPT.md).

Health data shown here is **synthetic test data**. Flag rules are for screening only, not diagnosis; thresholds must be confirmed by a doctor.
