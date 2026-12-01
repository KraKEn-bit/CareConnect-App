# Task 4: Patient app (mobile web) with photo-scan

**Branch:** `patient-app`
**You own:** everything in `web/patient/`
**Do not edit:** `web/shared/` (ask the project lead), other folders

## What you are building
The page a patient opens on their phone: log in, add an SpO₂ reading by **typing** or by **taking a photo of the oximeter screen**, and see their recent readings. This is the live demo with our JPD-500D oximeter.

(The full Android app with Bluetooth comes in later sprints. For this milestone a mobile web page is faster and works on any phone.)

Read first: `docs/API.md`, the "Auth" and "Readings" sections.

## You can start today, without the backend
Open `http://localhost:3000/patient/?mock=1`. With `?mock=1`, `CC.api(...)` answers from fake data. Remove it when the backend is ready.

Include on every page, before your own script:
```html
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/shared/style.css">
<script src="/shared/mock-data.js"></script>
<script src="/shared/api.js"></script>
```
Keep your own files in `web/patient/` (`patient.css`, `patient.js`, `scan.js`).

## Steps and commits

### Commit 1: `Add patient login page`
Replace `web/patient/index.html`: big, simple login form. `POST /auth/login`, check `user.role === 'patient'`, `CC.saveLogin(...)`, go to `home.html` (keep `location.search` so `?mock=1` stays). Demo account: `patient@demo.com` / `demo123`.

### Commit 2: `Add home screen and manual SpO2 entry`
`web/patient/home.html`:
- Greeting with the patient's name, logout button.
- Card showing the latest reading: "SpO₂ 97% · Pulse 82 · today 7:30" with its flag.
- Two big buttons: **Type reading** and **Scan oximeter**.
- Type form: SpO₂ (50–100) and pulse (20–250) number inputs, check the range before sending, then:
  ```js
  const r = await CC.api('POST', '/readings', { type: 'spo2', spo2, pulse, source: 'manual' });
  ```
  Show the result with its flag and a calm message (green: "Looks good"; red: "This is lower than normal. Your doctor has been notified.").
- List of the last 10 readings (`GET /readings/mine?days=30`).

Design for older people: text at least 18px, buttons at least 48px tall, high contrast.

### Commit 3: `Add photo-scan of oximeter screen`
`web/patient/scan.js`, using **Tesseract.js** (free OCR that runs in the browser):
```html
<script src="https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js"></script>
<input type="file" accept="image/*" capture="environment" id="photo">
```
1. Patient takes a photo; show a preview.
2. Run OCR with digits only:
   ```js
   const { data } = await Tesseract.recognize(file, 'eng', {
     tessedit_char_whitelist: '0123456789',
   });
   ```
3. Find the numbers in `data.text`. Pick SpO₂ as the number between 70 and 100, pulse as a number between 30 and 200 that isn't the SpO₂.
4. **Always show a confirm screen** with the two numbers in editable inputs: "SpO₂ 97, Pulse 82. Correct?" The patient fixes anything wrong, then save with `source: 'photo'`.
5. If no numbers are found: "Couldn't read the screen. Try again closer, without glare, or type it."

Tips that help OCR: crop to the screen area before recognising (let the user drag a box, or crop the centre), convert to grayscale and increase contrast on a `<canvas>`. Test with **real photos of our JPD-500D**, in good and bad light, and write down how often it reads correctly. That number is useful in the demo.

### Commit 4: `Add mini chart and polish` (stretch)
- A small 7-day SpO₂ chart on the home screen (Chart.js, same as the doctor page).
- Loading spinner while OCR runs (it takes a few seconds).
- Test on a real phone over Wi-Fi: `http://<laptop-IP>:3000/patient/`

## Done when
- Typing a reading saves it and shows the right flag
- Photo of the JPD-500D gives the right numbers most of the time, and the patient can always correct them
- The new reading appears on the doctor dashboard
- Works on a phone screen

## Help
- Tesseract.js docs and examples; MDN `<input capture>`, canvas `getImageData`
- Ask Claude: "Improve OCR accuracy for 7-segment digits" or "Why does my form not submit?"
