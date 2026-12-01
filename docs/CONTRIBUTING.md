# How we work without merge conflicts

## 1. Stay inside your own files
Every member owns a set of folders (see the table in the README). **Only edit files you own.** If you need a change in someone else's file, or in a shared file, message them or the project lead instead of editing it.

Why this works: Git only conflicts when two people change the same lines of the same file. If nobody shares files, nobody conflicts.

## 2. One branch per member
```
git checkout main
git pull
git checkout -b database        # or backend / doctor-dashboard / patient-app
```
**Use exactly these branch names.** The automatic check reads the branch name to know which files you may change. A PR that changes files outside your area fails.
Work and commit on your branch. When a piece works:
```
git add <your files>
git commit -m "Add readings table"
git push -u origin database
```
Then open a **Pull Request** on GitHub into `main`. The project lead merges it.

Before starting each day:
```
git checkout main && git pull
git checkout <your-branch> && git merge main
```

## 3. Commit small and often
Good: `Add readings table`, `Add SpO2 entry form`, `Show patient list with flags`
Bad: one giant commit called `update`

Commit from **your own GitHub account** (`git config user.name` / `user.email` set to you), so your work shows under your name.

## 4. Never commit
- `.env` (passwords)
- `node_modules/`
- Real patient data

## 5. Shared contracts
- `docs/API.md`: the exact URLs and JSON for every endpoint. Frontend and backend both follow it. If it must change, the project lead updates it and tells everyone.
- `docs/DATA-MODEL.md`: the exact tables and columns. Database and backend both follow it.

## 6. What happens to your pull request
1. **Automatic checks (GitHub Actions)** run: files belong to you, every JavaScript file is valid, unit tests pass, the database builds from zero, and the API matches `docs/API.md`. A red check means fix it first.
2. **Fill in the PR template:** what it does, how you tested it, which AI tool you used.
3. **The project lead reviews** with `docs/REVIEW-CHECKLIST.md`, tries it, and merges or asks for changes.
