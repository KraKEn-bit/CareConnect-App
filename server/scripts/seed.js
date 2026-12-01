// Runs every database/seed/*.sql file in name order (demo data). Shared file.
// Seed files must be safe to run twice (use ON CONFLICT DO NOTHING).
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

const dir = path.join(__dirname, '..', '..', 'database', 'seed');

(async () => {
  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    if (!files.length) console.log('No seed files yet.');
    for (const f of files) {
      await pool.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      console.log(`Seeded ${f}`);
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
