# CareConnect Health Connect Sync (Android)

Native Kotlin companion app that reads **SpO₂** (`OxygenSaturationRecord`) and **Heart Rate** (`HeartRateRecord`) from Google Health Connect using incremental **Changes API** tokens + periodic **WorkManager** background sync (`READ_HEALTH_DATA_IN_BACKGROUND`) and uploads them to CareConnect (`POST /api/readings` with `source: "health_connect"`).

## How to Test End-to-End

### 1. Start the CareConnect Backend & Database
```bash
cd server
npm install
npm run reset    # runs migrations + seeds demo users and readings
npm run dev      # starts server on http://0.0.0.0:3000
```
Confirm `http://localhost:3000/api/health` returns `{"status":"ok","db":"ok"}`.

### 2. Build & Launch the Android App
1. Open `android/` in **Android Studio** (JDK 17, Android SDK 35) and let Gradle sync.
2. Run on an **Android 14+ emulator** or **physical Android phone** (min SDK 26):
   - **Emulator API URL:** `http://10.0.2.2:3000/api` (default)
   - **Physical phone on same Wi-Fi:** `http://<your-laptop-LAN-IP>:3000/api` (check your laptop IP with `ip addr` or `ipconfig`)
3. Sign in with a patient account (e.g., `patient@demo.com` / `demo123`, or an account created via signup).
4. Tap **Grant Health Connect Access** and allow **Oxygen saturation**, **Heart rate**, and (if shown) **Access data in the background**.

### 3. Feed Test Data into Health Connect
- **Option A — Without a smartwatch (recommended for quick testing):**
  1. Install Google's **Health Connect Toolbox** APK (or from Play Store / GitHub releases) on your emulator or phone.
  2. Insert a **Heart Rate** sample (e.g. `88 bpm`) and an **Oxygen Saturation** sample (e.g. `93%` or `89%`) at the **same timestamp** (or within 15 minutes of each other).
- **Option B — With a real smartwatch:**
  1. Open your watch app (Samsung Health / Fitbit / Zepp / Google Fit) → **Settings → Health Connect** → enable **Oxygen saturation** and **Heart rate**.
  2. Take an SpO₂ + heart rate measurement on the watch and wait for it to sync to the watch app.

### 4. Trigger & Verify Sync
1. Return to **CareConnect Health Sync** (it auto-syncs on open, or tap **Sync Readings Now**).
2. Confirm the log shows `Uploaded SpO2 ... [GREEN/YELLOW/RED] from ...`.
3. Verify in the web apps and database:
   - **Patient app** (`http://localhost:3000/patient/`): reading appears with source `Health Connect` and its flag.
   - **Doctor dashboard** (`http://localhost:3000/doctor/`, `doctor@demo.com` / `demo123`): assigned patient updates and sorts by flag (`red` → `yellow` → `green`).
   - **Tapping Sync again:** shows `0 uploaded, 1 already synced` (PostgreSQL `23505` + Changes API deduplication).
   - **Background sync check:** insert another SpO₂ + Heart Rate pair in Health Connect Toolbox; WorkManager runs every 15 minutes when connected to the network (you can also test it immediately via Android Studio **App Inspection → Background Task Inspector**).
