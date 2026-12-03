# Demo script: SpO₂ with the JPD-500D oximeter (about 5 minutes)

## Before the demo (10 minutes earlier)
1. `cd server` → `npm run reset` → `npm run dev` (fresh demo data; do **not** run `npm test` afterwards, it adds test data)
2. Laptop: open http://localhost:3000/doctor/ and sign in as `doctor@demo.com` / `demo123`
3. Phone on the same Wi-Fi: open `http://<laptop-IP>:3000/patient/` (find the IP with `ipconfig`, "IPv4 Address") and sign in as `patient@demo.com` / `demo123` (Rahim Uddin)
4. Make sure there is internet: photo scanning downloads its reader the first time
5. Charge the oximeter; have a backup video ready

## 1. The problem (30 s)
"Patients measure at home, but the numbers stay on the device. The doctor only sees them at the next visit."

## 2. Doctor's morning (1 min), laptop
- Inbox shows only who needs attention: Rahim (red) and Farida (yellow); 4 others are stable and stay out of the way
- Open Rahim: chart falling over 5 days, **Why flagged**: below 92%, falling, 9 points below his usual 98%
- Point out: "Screening rules, not diagnosis. The doctor decides."

## 3. Live reading with the real oximeter (1.5 min), phone
- Put the JPD-500D on a finger, wait for steady numbers
- Phone: **Scan oximeter** → take a photo → app reads the numbers → patient checks → **Save**
- (If the photo is misread, correct it: "this is why the patient always confirms". Or use **Type it in**.)
- Laptop, within 10 s and without refreshing: toast "Rahim Uddin: SpO₂ …", bell count goes up, reading appears on his page

## 4. Doctor responds (1 min), laptop
- On Rahim's page tap the **Measure again** template → **Send advice**
- Inbox card disappears (reviewed); the reading shows "Reviewed"

## 5. Patient sees it (30 s), phone
- Within 10 s: "New message from Dr. Hasan" pops up, the status card says "Seen by Dr. Hasan"

## 6. Close (30 s)
- Sign-up: a new patient chooses their doctor, so their readings reach the right person
- Next sprints: Bluetooth BP cuff, more vitals, AI summary (show the backlog)

## If something fails
| Problem | Fix |
|---|---|
| Phone can't open the page | Same Wi-Fi? Windows firewall: allow Node.js on private networks |
| Photo scan says it needs internet | Use **Type it in**, then explain photo scan with the backup video |
| Login fails | Run `npm run reset` again |
