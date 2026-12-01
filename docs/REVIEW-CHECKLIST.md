# Review checklist (project lead)

Use this on every pull request before merging. Code from any AI tool is judged the same way.

## 1. Automatic checks (look at these first)
- [ ] CI is green: ownership, syntax, unit tests, migrations, contract tests
- If red: comment the failing step and send it back. No need to read further.

## 2. Does it do the job?
- [ ] Matches the "Done when" list in the member's `tasks/TASK-*.md`
- [ ] The PR description says how it was tested, with proof (command output or screenshot)
- [ ] I pulled the branch and tried it myself: `git fetch && git checkout <branch>`, run, click through

## 3. Does it respect the team rules?
- [ ] Only the member's own files changed
- [ ] Field names and JSON shapes exactly as in `docs/API.md` and `docs/DATA-MODEL.md`
- [ ] No new libraries without asking; no copied-in large files
- [ ] No secrets, `.env`, or real patient data

## 4. Is it safe?
- [ ] SQL uses `$1, $2` parameters, never strings joined together
- [ ] Endpoints check the user's role (patient vs doctor) and the doctor-patient assignment
- [ ] User input is validated (ranges for SpO2, pulse)
- [ ] Web pages put data on screen with `textContent`, not `innerHTML` with raw values

## 5. Is it readable?
- [ ] Clear names; no giant functions; no dead or commented-out code
- [ ] No duplicated logic that already exists in `web/shared/` or `server/src/`
- [ ] Style fits the rest of the project (an AI tool's different style is fine; mixing three styles in one file is not)

## Common AI-tool mistakes to watch for
- Renaming fields ("spO2", "oxygen", "heartRate") instead of the contract's `spo2`, `pulse`
- Adding a new framework (React, TypeScript, an ORM) for one small page
- Inventing endpoints that are not in `docs/API.md`
- Returning numbers as strings (PostgreSQL `NUMERIC` / `BIGINT` come back as strings in `pg`: convert them)
- Catching errors and hiding them, so the page shows nothing
- Placeholder code left in ("TODO: implement", fake data in real mode)

## Merge
- Use **Squash and merge** only if the member's commits are messy; otherwise **Create a merge commit** so each person's commits stay visible.
- After merging, pull `main`, run `npm run reset`, start the server and click through the whole demo once.
