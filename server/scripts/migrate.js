// Runs every database/migrations/*.sql file once, in name order. Shared file.
//   npm run migrate          apply new migrations
//   npm run migrate -- --reset   drop everything first (DEMO DATA ONLY)
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

const dir = path.join(__dirname, '..', '..', 'database', 'migrations');

(async () => {
  const client = await pool.connect();
  try {
    if (process.argv.includes('--reset')) {
      await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
      console.log('Database reset.');
    }
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = fs.readFileSync(path.join(dir, f), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
        await client.query('COMMIT');
        console.log(`Applied ${f}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`${f} failed: ${e.message}`);
      }
    }
    console.log('Migrations up to date.');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
