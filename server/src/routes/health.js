// GET /api/health  (setup, done)
const express = require('express');
const db = require('../db');

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok' });
  } catch (e) {
    res.status(503).json({ status: 'ok', db: 'unreachable', error: e.message });
  }
});

module.exports = { path: '/health', router };
