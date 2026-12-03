// Fails a pull request that changes files outside the member's own area.
// Usage (CI): node scripts/check-ownership.js <branch-name> <base-ref>
// Owner: project lead.
const { execSync } = require('child_process');

const [branch, base = 'origin/main'] = process.argv.slice(2);

// Branch name -> paths that member may change. Must match docs/CONTRIBUTING.md.
const OWNERS = {
  database: ['database/migrations/', 'database/seed/'],
  backend: [
    'server/src/routes/auth.js', 'server/src/routes/readings.js', 'server/src/routes/doctor.js',
    'server/src/routes/patient.js', 'server/src/middleware/', 'server/src/rules/', 'server/src/services/',
    'server/test/',
  ],
  'doctor-dashboard': ['web/doctor/'],
  dashboard: ['web/doctor/'], // the branch was created with this shorter name
  'patient-app': ['web/patient/'],
};
const LOCKED = ['database/migrations/001_extensions.sql'];

const allowed = OWNERS[branch];
if (!allowed) {
  console.log(`Branch "${branch}" is not a member branch: treated as project lead, all files allowed.`);
  process.exit(0);
}

const diff = (filter) => execSync(`git diff --name-only --diff-filter=${filter} ${base}...HEAD`, { encoding: 'utf8' })
  .split('\n').map((s) => s.trim()).filter(Boolean);
const changed = diff('ACDMRT');
const modifiedOld = diff('MD');

const problems = [];
for (const f of changed) {
  if (LOCKED.includes(f)) problems.push(`${f} is a shared setup file`);
  else if (!allowed.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p))) problems.push(`${f} is outside your area`);
}
for (const f of modifiedOld) {
  if (f.startsWith('database/migrations/')) problems.push(`${f} is already merged: add a new migration instead of editing it`);
}

console.log(`Branch "${branch}" may change: ${allowed.join(', ')}`);
console.log(`Changed files:\n  ${changed.join('\n  ') || '(none)'}`);
if (problems.length) {
  console.error('\nOwnership check FAILED:\n  ' + problems.join('\n  '));
  console.error('\nAsk the owner of those files (see README) to make the change, or move your change into your own files.');
  process.exit(1);
}
console.log('\nOwnership check passed.');
