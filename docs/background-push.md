# Background alerts

From server/ run npm ci, npm run migrate, then node scripts/setup-push.js you@example.org using your contact email. Run setup once per deployment. Keep root .env private and preserve the VAPID keys across restarts. Run npm run dev. Check for Background push enabled. The server needs outbound internet access. Use localhost or HTTPS. Every developer running a separate deployment needs their own setup.

On the hospital and trusted contact dashboards open Alert settings and enable background alerts separately. Allow site and operating system notifications. Use separate regular browser profiles for testing. Close dashboard tabs without signing out. Leave the browser running. Send a new demo SOS and check both devices. Click a notification to open the correct dashboard. Sign in again if prompted. Repeat with a simulated flagged reading. Check an unrelated account receives nothing. Disable alerts and test again. Use a personal browser profile. Explicit sign-out attempts to unregister the browser. If offline, revoke browser permission on shared devices.

Only new emergency events are eligible. Eligibility is checked against current contacts and hospital assignment. No historical replay for newly enrolled devices. Location refreshes do not trigger alerts. Push sends a generic message without medical details. Browser providers still process routing metadata. Protect the subscription database. The dashboard remains the source for case status. An alert already in transit may arrive after resolution.

For diagnostics run this in psql

    SELECT event_id, state, attempts, due FROM push_jobs ORDER BY event_id DESC LIMIT 15;
    SELECT role,count(*) FROM push_devices GROUP BY role;

Accepted means the push provider accepted a request. It does not prove display, receipt or staff response. Waiting means queued or retrying. Temporary failures get up to four attempts within five minutes. Expired endpoints are removed. Jobs age out after one day. Stale or inaccessible jobs can remain listed until cleanup. Notifications may be delayed, suppressed or duplicated. Do not rely on this prototype for emergency dispatch.

Use Chrome or Firefox desktop for the first test. Other platforms need separate testing. If permission is blocked, reset site permissions. If keys change, disable and re-enable subscriptions. No subscription credentials should be posted in logs or screenshots.

Run npm test in server/. Optional isolated SQL checks use @electric-sql/pglite installed separately, then node scripts/check-push.cjs.
