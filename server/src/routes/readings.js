const express = require('express');
const db = require('../db');
const { httpError } = require('../errors');
const { asyncHandler } = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const { parseDays } = require('../middleware/validate');
const { flagSpo2 } = require('../rules/spo2');

const { transaction, alert } = require('../emergency');
const router = express.Router();

const ALLOWED_TYPE = 'spo2';
const ALLOWED_SOURCES = new Set(['manual', 'photo', 'health_connect']);
const SPO2_MIN = 50;
const SPO2_MAX = 100;
const PULSE_MIN = 20;
const PULSE_MAX = 250;
const PG_UNIQUE_VIOLATION = '23505';

function validateReadingInput(body) {
  const { type, spo2, pulse, measured_at: measuredAtRaw, source } = body || {};

  if (type !== ALLOWED_TYPE) {
    throw httpError(400, 'type must be spo2');
  }
  if (!Number.isInteger(spo2) || spo2 < SPO2_MIN || spo2 > SPO2_MAX) {
    throw httpError(400, `spo2 must be between ${SPO2_MIN} and ${SPO2_MAX}`);
  }
  if (!Number.isInteger(pulse) || pulse < PULSE_MIN || pulse > PULSE_MAX) {
    throw httpError(400, `pulse must be between ${PULSE_MIN} and ${PULSE_MAX}`);
  }
  if (!ALLOWED_SOURCES.has(source)) {
    throw httpError(400, 'source must be manual, photo, or health_connect');
  }

  let measuredAt = null;
  if (measuredAtRaw !== undefined && measuredAtRaw !== null) {
    if (typeof measuredAtRaw !== 'string') {
      throw httpError(400, 'measured_at must be a valid timestamp');
    }
    const parsed = new Date(measuredAtRaw);
    if (Number.isNaN(parsed.getTime())) {
      throw httpError(400, 'measured_at must be a valid timestamp');
    }
    measuredAt = parsed.toISOString();
  }

  return { type, spo2, pulse, measuredAt, source };
}

function formatReading(row) {
  const spo2 = Number(row.spo2);
  return {
    id: Number(row.id),
    type: row.type,
    spo2,
    pulse: Number(row.pulse),
    measured_at: row.measured_at,
    source: row.source,
    flag: flagSpo2(spo2),
  };
}

router.use(requireAuth('patient'));

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { type, spo2, pulse, measuredAt, source } = validateReadingInput(req.body);
    const patientId = req.user.id;

    try {
      const saved = await transaction(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO readings (patient_id, type, spo2, pulse, measured_at, source)
         VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), $6)
         RETURNING id, type, spo2, pulse, measured_at, source`,
          [patientId, type, spo2, pulse, measuredAt, source],
        );
        const row = rows[0];
        if (flagSpo2(Number(row.spo2)).level === 'red') {
          await alert(client, patientId, 'reading-' + row.id, row.id);
        }
        return formatReading(row);
      });
      return res.status(201).json(saved);
    } catch (err) {
      if (err && err.code === PG_UNIQUE_VIOLATION && measuredAt) {
        const existing = await db.query(
          `SELECT id, type, spo2, pulse, measured_at, source
           FROM readings
           WHERE patient_id = $1 AND type = $2 AND measured_at = $3::timestamptz`,
          [patientId, type, measuredAt],
        );
        if (existing.rows.length > 0) {
          return res.status(200).json(formatReading(existing.rows[0]));
        }
      }
      throw err;
    }
  }),
);

router.get(
  '/mine',
  asyncHandler(async (req, res) => {
    const days = parseDays(req.query.days);
    const { rows } = await db.query(
      `SELECT id, type, spo2, pulse, measured_at, source
       FROM readings
       WHERE patient_id = $1
         AND type = 'spo2'
         AND measured_at >= now() - make_interval(days => $2)
       ORDER BY measured_at DESC, id DESC`,
      [req.user.id, days],
    );
    res.json(rows.map(formatReading));
  }),
);

module.exports = { path: '/readings', router };
