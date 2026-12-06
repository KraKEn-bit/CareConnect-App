const express = require('express');
const db = require('../db');
const { httpError } = require('../errors');
const { asyncHandler } = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const { parseDays } = require('../middleware/validate');
const { flagSpo2, GREEN_MIN_SPO2 } = require('../rules/spo2');
const { insightsFor } = require('../services/insights');

const router = express.Router();

const FLAG_ORDER = { red: 0, yellow: 1, green: 2 };
const MAX_NOTE_LENGTH = 1000;
const ALERT_LIMIT = 50;

router.use(requireAuth('doctor'));

function parseId(raw, what) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw httpError(400, `Invalid ${what} id`);
  return id;
}

async function assertAssigned(doctorId, patientId) {
  const { rows } = await db.query(
    `SELECT u.id, u.name, EXTRACT(YEAR FROM age(current_date, p.date_of_birth))::int AS age,
            p.sex, p.phone, p.emergency_contact
     FROM care_assignments ca
     JOIN users u ON u.id = ca.patient_id
     JOIN patients p ON p.user_id = ca.patient_id
     WHERE ca.doctor_id = $1 AND ca.patient_id = $2`,
    [doctorId, patientId]
  );
  if (rows.length === 0) throw httpError(403, 'Patient is not assigned to you');
  const r = rows[0];
  return {
    id: Number(r.id), name: r.name, age: r.age === null ? null : Number(r.age),
    sex: r.sex, phone: r.phone, emergency_contact: r.emergency_contact,
  };
}

function formatReading(row) {
  const spo2 = Number(row.spo2);
  return {
    id: Number(row.id),
    spo2,
    pulse: Number(row.pulse),
    measured_at: row.measured_at,
    source: row.source,
    flag: flagSpo2(spo2),
    reviewed_at: row.reviewed_at || null,
    reviewed_by: row.reviewed_by_name || null,
  };
}

function formatNote(row) {
  return {
    id: Number(row.id),
    message: row.message,
    created_at: row.created_at,
    read_at: row.read_at || null,
    doctor: row.doctor_name,
    reading_id: row.reading_id === null ? null : Number(row.reading_id),
  };
}

// GET /api/doctor/patients — every assigned patient, latest reading, flag and attention info.
router.get(
  '/patients',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT u.id, u.name,
              EXTRACT(YEAR FROM age(current_date, p.date_of_birth))::int AS age,
              r.spo2, r.pulse, r.measured_at, r.source
       FROM care_assignments ca
       JOIN users u ON u.id = ca.patient_id
       JOIN patients p ON p.user_id = ca.patient_id
       LEFT JOIN LATERAL (
         SELECT spo2, pulse, measured_at, source
         FROM readings
         WHERE patient_id = ca.patient_id AND type = 'spo2'
         ORDER BY measured_at DESC, id DESC
         LIMIT 1
       ) r ON true
       WHERE ca.doctor_id = $1
       ORDER BY u.name ASC`,
      [req.user.id]
    );

    const insights = await insightsFor(rows.map((r) => Number(r.id)));

    const patients = rows.map((row) => {
      const id = Number(row.id);
      const hasReading = row.spo2 !== null && row.spo2 !== undefined;
      const spo2 = hasReading ? Number(row.spo2) : null;
      return {
        id,
        name: row.name,
        age: row.age !== null && row.age !== undefined ? Number(row.age) : null,
        latest: hasReading
          ? { spo2, pulse: Number(row.pulse), measured_at: row.measured_at, source: row.source }
          : null,
        flag: hasReading ? flagSpo2(spo2) : null,
        attention: insights.get(id),
      };
    });

    patients.sort((a, b) => {
      const rankA = a.flag ? FLAG_ORDER[a.flag.level] : 3;
      const rankB = b.flag ? FLAG_ORDER[b.flag.level] : 3;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name);
    });

    res.json(patients);
  })
);

// GET /api/doctor/patients/:id/readings — history for one assigned patient.
router.get(
  '/patients/:id/readings',
  asyncHandler(async (req, res) => {
    const patientId = parseId(req.params.id, 'patient');
    const days = parseDays(req.query.days);
    const patient = await assertAssigned(req.user.id, patientId);

    const { rows } = await db.query(
      `SELECT r.id, r.spo2, r.pulse, r.measured_at, r.source, r.reviewed_at, d.name AS reviewed_by_name
       FROM readings r
       LEFT JOIN users d ON d.id = r.reviewed_by
       WHERE r.patient_id = $1 AND r.type = 'spo2'
         AND r.measured_at >= now() - make_interval(days => $2)
       ORDER BY r.measured_at DESC, r.id DESC`,
      [patientId, days]
    );

    const insights = await insightsFor([patientId]);
    res.json({
      patient: { id: patient.id, name: patient.name, age: patient.age },
      profile: { sex: patient.sex, phone: patient.phone, emergency_contact: patient.emergency_contact },
      attention: insights.get(patientId),
      readings: rows.map(formatReading),
    });
  })
);

// POST /api/doctor/readings/:id/review — mark one reading as reviewed.
router.post(
  '/readings/:id/review',
  asyncHandler(async (req, res) => {
    const readingId = parseId(req.params.id, 'reading');
    const { rows } = await db.query(
      `UPDATE readings r
       SET reviewed_at = COALESCE(r.reviewed_at, now()),
           reviewed_by = COALESCE(r.reviewed_by, $2)
       FROM care_assignments ca
       WHERE r.id = $1 AND ca.patient_id = r.patient_id AND ca.doctor_id = $2
       RETURNING r.id, r.spo2, r.pulse, r.measured_at, r.source, r.reviewed_at,
                 (SELECT name FROM users WHERE id = r.reviewed_by) AS reviewed_by_name`,
      [readingId, req.user.id]
    );
    if (rows.length === 0) throw httpError(404, 'Reading not found');
    res.json(formatReading(rows[0]));
  })
);

// POST /api/doctor/patients/:id/review — mark every unreviewed reading of a patient as reviewed.
router.post(
  '/patients/:id/review',
  asyncHandler(async (req, res) => {
    const patientId = parseId(req.params.id, 'patient');
    await assertAssigned(req.user.id, patientId);
    const { rowCount } = await db.query(
      `UPDATE readings SET reviewed_at = now(), reviewed_by = $2
       WHERE patient_id = $1 AND reviewed_at IS NULL`,
      [patientId, req.user.id]
    );
    res.json({ reviewed: rowCount });
  })
);

// GET /api/doctor/patients/:id/notes — advice sent to this patient, newest first.
router.get(
  '/patients/:id/notes',
  asyncHandler(async (req, res) => {
    const patientId = parseId(req.params.id, 'patient');
    await assertAssigned(req.user.id, patientId);
    const { rows } = await db.query(
      `SELECT n.id, n.message, n.created_at, n.read_at, n.reading_id, d.name AS doctor_name
       FROM doctor_notes n JOIN users d ON d.id = n.doctor_id
       WHERE n.patient_id = $1
       ORDER BY n.created_at DESC, n.id DESC`,
      [patientId]
    );
    res.json(rows.map(formatNote));
  })
);

// POST /api/doctor/patients/:id/notes — send advice. Also marks the patient's readings as reviewed.
router.post(
  '/patients/:id/notes',
  asyncHandler(async (req, res) => {
    const patientId = parseId(req.params.id, 'patient');
    await assertAssigned(req.user.id, patientId);
    const { message, reading_id: rawReadingId } = req.body || {};
    if (typeof message !== 'string' || !message.trim() || message.trim().length > MAX_NOTE_LENGTH) {
      throw httpError(400, `message is required (max ${MAX_NOTE_LENGTH} characters)`);
    }
    let readingId = null;
    if (rawReadingId !== undefined && rawReadingId !== null) {
      readingId = parseId(rawReadingId, 'reading');
      const { rowCount } = await db.query('SELECT 1 FROM readings WHERE id = $1 AND patient_id = $2', [readingId, patientId]);
      if (!rowCount) throw httpError(400, 'reading_id does not belong to this patient');
    }

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO doctor_notes (patient_id, doctor_id, reading_id, message)
         VALUES ($1, $2, $3, $4)
         RETURNING id, message, created_at, read_at, reading_id`,
        [patientId, req.user.id, readingId, message.trim()]
      );
      await client.query(
        `UPDATE readings SET reviewed_at = now(), reviewed_by = $2
         WHERE patient_id = $1 AND reviewed_at IS NULL`,
        [patientId, req.user.id]
      );
      await client.query('COMMIT');
      res.status(201).json(formatNote({ ...rows[0], doctor_name: req.user.name }));
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  })
);

// GET /api/doctor/alerts — unreviewed low readings: most urgent first, then newest.
router.get(
  '/alerts',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT r.id, r.patient_id, u.name AS patient_name, r.spo2, r.pulse, r.measured_at, r.received_at, r.source
       FROM readings r
       JOIN care_assignments ca ON ca.patient_id = r.patient_id AND ca.doctor_id = $1
       JOIN users u ON u.id = r.patient_id
       WHERE r.type = 'spo2' AND r.reviewed_at IS NULL AND r.spo2 < $2
       ORDER BY
         (CASE WHEN r.spo2 < 92 THEN 0 WHEN r.spo2 < 95 THEN 1 ELSE 2 END),
         r.spo2 ASC,
         COALESCE(r.received_at, r.measured_at) DESC,
         r.id DESC
       LIMIT $3`,
      [req.user.id, GREEN_MIN_SPO2, ALERT_LIMIT]
    );
    res.json(
      rows.map((r) => ({
        id: Number(r.id),
        patient: { id: Number(r.patient_id), name: r.patient_name },
        spo2: Number(r.spo2),
        pulse: Number(r.pulse),
        measured_at: r.measured_at,
        received_at: r.received_at,
        source: r.source,
        flag: flagSpo2(Number(r.spo2)),
      }))
    );
  })
);

module.exports = { path: '/doctor', router };
