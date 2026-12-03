const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { httpError } = require('../errors');
const { asyncHandler } = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const TOKEN_TTL = '7d';

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      throw httpError(400, 'Email and password are required');
    }

    const normalizedEmail = email.trim().toLowerCase();
    const { rows } = await db.query(
      'SELECT id, name, role, password_hash FROM users WHERE email = $1',
      [normalizedEmail]
    );

    const row = rows[0];
    const valid = row ? await bcrypt.compare(password, row.password_hash) : false;
    if (!valid) {
      throw httpError(401, 'Invalid email or password');
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error('JWT_SECRET is not configured');
    }

    const user = { id: Number(row.id), name: row.name, role: row.role };
    const token = jwt.sign(user, secret, { expiresIn: TOKEN_TTL });
    res.json({ token, user });
  })
);

router.get('/me', requireAuth(), (req, res) => {
  res.json({ id: req.user.id, name: req.user.name, role: req.user.role });
});

module.exports = { path: '/auth', router };
