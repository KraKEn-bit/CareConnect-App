# Task 3: Doctor dashboard (web)

**Branch:** `doctor-dashboard`
**You own:** everything in `web/doctor/`
**Do not edit:** `web/shared/` (ask the project lead), other folders

## What you are building
The doctor's website: log in, see the patients who need attention first, open a patient to see their SpO₂ history as a chart.

Read first: `docs/API.md`, the "Auth" and "Doctor" sections. Those are the only endpoints you call.

## You can start today, without the backend
Open `http://localhost:3000/doctor/?mock=1`. With `?mock=1`, `CC.api(...)` answers from `web/shared/mock-data.js` instead of the server. When the backend is ready, remove `?mock=1` and the same code works for real.

Include these on every page, before your own script:
```html
<link rel="stylesheet" href="/shared/style.css">
<script src="/shared/mock-data.js"></script>
<script src="/shared/api.js"></script>
```
Then `await CC.api('GET', '/doctor/patients')` etc. Keep your own CSS and JS in your folder (`web/doctor/doctor.css`, `web/doctor/doctor.js`).

## Steps and commits

### Commit 1: `Add doctor login page`
Replace `web/doctor/index.html` with a login form (email, password, button). On submit:
```js
const { token, user } = await CC.api('POST', '/auth/login', { email, password });
if (user.role !== 'doctor') { /* show "This page is for doctors" */ }
CC.saveLogin(token, user);
location.href = 'patients.html' + location.search;   // keeps ?mock=1
```
Show errors in red under the form. Demo account: `doctor@demo.com` / `demo123`.

### Commit 2: `Add patient list with flags`
`web/doctor/patients.html` + `doctor.js`:
- If `CC.getLogin()` is empty → go back to `index.html`.
- `GET /doctor/patients` → a table: flag badge (`<span class="flag red">`), name, age, latest SpO₂ %, pulse, "2 hours ago", source (typed / photo).
- Top summary: "3 need attention · 1 to watch · 4 stable" (counts by flag level).
- Logout button (`CC.logout()`).
- Show a friendly message when the list is empty, and a loading state.

### Commit 3: `Add patient detail chart`
`web/doctor/patient.html?id=3`:
- `GET /doctor/patients/3/readings?days=30`
- Line chart of SpO₂ over time, with a shaded band 95–100 and dashed lines at 92 and 95. Use **Chart.js** from a CDN:
  `<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>`
- Under the chart, a table of readings with flag, value, time, source.
- Buttons for 7 / 30 days.
- "Back to patients" link.

### Commit 4: `Add summary sentence and polish`
- One plain sentence above the chart, worked out in JavaScript from the readings, e.g. *"SpO₂ below 95% in 4 of the last 6 readings."*
- Auto-refresh the patient list every 30 seconds, so a new patient reading appears during the live demo.
- Check it looks fine on a laptop and a 390 px wide phone.

## Done when
- Works with `?mock=1` and with the real server
- Red patients are at the top
- Opening a patient shows the chart and table
- A new reading added from the patient app shows up within 30 seconds

## Help
- Chart.js "line chart" and "annotation" examples; MDN `fetch`, `Intl.RelativeTimeFormat`
- Ask Claude: "Make this table look better" or "Why is my chart empty?"
