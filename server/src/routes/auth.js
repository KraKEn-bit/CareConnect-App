const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { httpError } = require('../errors');
const { asyncHandler } = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const TOKEN_TTL = '7d';
const BCRYPT_ROUNDS = 10;
const PG_UNIQUE_VIOLATION = '23505';
const SIGNUP_ROLES = new Set(['patient', 'doctor']);
const ALLOWED_SEX = new Set(['male', 'female', 'other']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function optionalTrimmed(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function validateDateOfBirth(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !DATE_RE.test(raw.trim())) {
    throw httpError(400, 'date_of_birth must be YYYY-MM-DD');
  }
  const dateStr = raw.trim();
  const parsed = new Date(dateStr + 'T00:00:00Z');
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
    throw httpError(400, 'date_of_birth must be a valid calendar date');
  }
  if (parsed > new Date()) {
    throw httpError(400, 'date_of_birth cannot be in the future');
  }
  return dateStr;
}

function validateSignupInput(body) {
  const {
    name,
    email,
    password,
    role = 'patient',
    date_of_birth: rawDob,
    sex: rawSex,
    phone: rawPhone,
    emergency_contact: rawEmergencyContact,
    specialty: rawSpecialty,
    doctor_id: rawDoctorId,
  } = body || {};

  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
    throw httpError(400, 'Name is required (max 120 characters)');
  }
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
    throw httpError(400, 'Valid email is required');
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    throw httpError(400, 'Password must be between 6 and 128 characters');
  }
  if (!SIGNUP_ROLES.has(role)) {
    throw httpError(400, 'role must be patient or doctor');
  }

  const dob = role === 'patient' ? validateDateOfBirth(rawDob) : null;
  const sex = optionalTrimmed(rawSex);
  if (role === 'patient' && sex !== null && !ALLOWED_SEX.has(sex)) {
    throw httpError(400, 'sex must be male, female, or other');
  }

  let doctorId = null;
  if (role === 'patient' && rawDoctorId !== undefined && rawDoctorId !== null && rawDoctorId !== '') {
    doctorId = Number(rawDoctorId);
    if (!Number.isInteger(doctorId) || doctorId <= 0) throw httpError(400, 'doctor_id must be a doctor id');
  }

  return {
    doctorId,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    password,
    role,
    dob,
    sex: role === 'patient' ? sex : null,
    phone: optionalTrimmed(rawPhone),
    emergencyContact: role === 'patient' ? optionalTrimmed(rawEmergencyContact) : null,
    specialty: role === 'doctor' ? optionalTrimmed(rawSpecialty) : null,
  };
}

function signToken(user) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign(user, secret, { expiresIn: TOKEN_TTL });
}

router.post(
  '/signup',
  asyncHandler(async (req, res) => {
    const input = validateSignupInput(req.body);
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is not configured');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const client = await db.pool.connect();

    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, role`,
        [input.name, input.email, passwordHash, input.role]
      );
      const row = rows[0];

      if (input.role === 'patient') {
        await client.query(
          `INSERT INTO patients (user_id, date_of_birth, sex, phone, emergency_contact)
           VALUES ($1, $2, $3, $4, $5)`,
          [row.id, input.dob, input.sex, input.phone, input.emergencyContact]
        );
        if (input.doctorId) {
          const assigned = await client.query(
            `INSERT INTO care_assignments (doctor_id, patient_id)
             SELECT user_id, $2 FROM doctors WHERE user_id = $1`,
            [input.doctorId, row.id]
          );
          if (assigned.rowCount === 0) throw httpError(400, 'Chosen doctor does not exist');
        }
      } else {
        await client.query(
          `INSERT INTO doctors (user_id, specialty, phone)
           VALUES ($1, $2, $3)`,
          [row.id, input.specialty, input.phone]
        );
      }

      await client.query('COMMIT');

      const user = { id: Number(row.id), name: row.name, role: row.role };
      const token = signToken(user);
      return res.status(201).json({ token, user });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      if (err && err.code === PG_UNIQUE_VIOLATION) {
        throw httpError(409, 'Email already registered');
      }
      throw err;
    } finally {
      client.release();
    }
  })
);

// GET /api/auth/doctors — public list so a new patient can choose their doctor at sign-up.
router.get(
  '/doctors',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT u.id, u.name, d.specialty FROM doctors d JOIN users u ON u.id = d.user_id ORDER BY u.name`
    );
    res.json(rows.map((r) => ({ id: Number(r.id), name: r.name, specialty: r.specialty })));
  })
);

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

    const user = { id: Number(row.id), name: row.name, role: row.role };
    const token = signToken(user);
    res.json({ token, user });
  })
);

router.get('/me', requireAuth(), (req, res) => {
  res.json({ id: req.user.id, name: req.user.name, role: req.user.role });
});

module.exports = { path: '/auth', router };
