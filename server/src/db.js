// Database connection. Shared file: ask the project lead before changing.
// Usage in a route:  const db = require('../db');  const { rows } = await db.query('SELECT ...', [value]);
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
};
