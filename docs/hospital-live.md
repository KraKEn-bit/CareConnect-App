# CareConnect hospital monitoring

Classroom prototype. Use fictional data and a local demo database. Nothing contacts emergency services.

## Start

Stop the existing server and run the bundled installer from the hospital-monitoring checkout. It preserves the root .env, checks changed files, applies missing migrations and starts the server. Use --seed only to add the demo accounts to a fresh local demo database. The installer never commits or pushes.

For manual setup, merge the update directory into the repository, then run these commands.

```powershell
cd server
npm.cmd run migrate
# Only for a new demo database
# npm.cmd run seed
npm.cmd run dev
```

Refresh existing tabs after installing. Doctor and patient sign-ins use separate browser storage keys. Sign in to the doctor workspace again after the upgrade.

## Interface checks

- Check the patient screen at phone width. Cancel the SOS confirmation, then send a simulated alert. Verify the hospital state and family receipts separately.
- Test manual entry and open the scan dialog. A flagged reading changes the whole latest-reading panel and has a text label.
- Open Alert settings to enable sound or browser notifications. Check Open and Resolved in the hospital queue, and Unseen and Seen in the family inbox.
- Open the doctor list in another tab. Select a name and switch the date range. The local chart uses actual measurement times. Select a point to inspect its value.
- Check keyboard navigation, large text, outdoor visibility and touch accuracy on the actual demo devices. Browser viewport tests alone cannot validate field usability.

## Demonstrate

Open separate tabs at localhost:3000. Each demo account uses demo123.

| Page | Account |
|---|---|
| /patient/ | patient@demo.com |
| /hospital/ | staff1@demo.com |
| /hospital/ | staff3@demo.com |
| /caregiver/ | caregiver1@demo.com and caregiver2@demo.com in separate tabs |
| /hospital/ (unselected control) | staff5@demo.com |

1. Under Manage hospitals and family, select A and B. Save. Invite caregiver3@demo.com if desired. Choose Join family updates in a separate caregiver tab. Use Edit relationship to label existing contacts. Refresh contacts on the patient page.
2. Enable sound on the monitoring tabs. Send a simulated SOS. A and B see one case. C stays excluded. Leave it pending for 60 seconds to show the unanswered warning.
3. Have one relative choose Mark as seen. Both hospitals can still accept. Accept from A and verify B can no longer claim the case. The second relative can mark it seen even after resolution. Check the separate family receipts on the patient page.
4. Enter a fictional red reading, for example 89 and 99. It updates the open case and requests fresh acknowledgement.
5. Release from A, accept from B and resolve. A fresh SOS creates another case.
6. Review Git changes before committing. The installer does not commit or push.

## Family updates

Family accounts see the latest alert per case and hospital progress. Each account has its own seen status. New SOS events and flagged readings in an open case reset those receipts. Family members never claim, release or resolve cases. Patients can invite existing caregiver accounts and edit relationship labels. Only the patient sees the family receipt list.

## Behavior and limits

- Routing uses all selected active hospitals simultaneously. Caregiver invitations require an existing account and acceptance. Selection changes affect open and future cases. Removal cuts off dashboard access. Release or resolve before removing the owner.
- One open case per patient through the API. A PostgreSQL transaction serializes creation, retries use request keys and only one hospital can own the case. Acceptance is separate from dispatch.
- An unlinked patient can still record an SOS. The screen warns if there are zero hospital recipients. Inbox counts do not prove anyone is online.
- Active tabs poll every three seconds. The one-minute reminder is a demo setting. Sound and optional browser alerts require opt-in per tab. Background throttling, permissions and closed tabs can prevent alerts. No SMS, guaranteed delivery, automatic ambulance dispatch or external escalation.
- All newly submitted red readings use the existing provisional demo rule, including historical imports. Check measurement times. Seed history is not replayed. Do not use for clinical decisions.
- Admin enrollment verification, auditing for production, offline delivery and recovery when an administrator disables an owning hospital are outside this demo.

## Regression check

Against a separate freshly seeded test database and running server, run
`node tests/live-alerts.mjs` from the repository root. It writes cases, readings and contact preferences. Set BASE_URL for a different port.
