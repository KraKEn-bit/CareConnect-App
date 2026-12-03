const express = require('express');
const db = require('../db');
const { httpError } = require('../errors');
const { asyncHandler } = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const { parseDays } = require('../middleware/validate');
const { flagSpo2 } = require('../rules/spo2');

const router = express.Router();

const FLAG_ORDER = { red: 0, yellow: 1, green: 2 };

router.use(requireAuth('doctor'));

router.get(
  '/patients',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT
         u.id,
         u.name,
         EXTRACT(YEAR FROM age(current_date, p.date_of_birth))::int AS age,
         r.spo2,
         r.pulse,
         r.measured_at,
         r.source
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

    const patients = rows.map((row) => {
      const hasReading = row.spo2 !== null && row.spo2 !== undefined;
      const spo2 = hasReading ? Number(row.spo2) : null;
      return {
        id: Number(row.id),
        name: row.name,
        age: row.age !== null && row.age !== undefined ? Number(row.age) : null,
        latest: hasReading
          ? {
              spo2,
              pulse: Number(row.pulse),
              measured_at: row.measured_at,
              source: row.source,
            }
          : null,
        flag: hasReading ? flagSpo2(spo2) : null,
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

router.get(
  '/patients/:id/readings',
  asyncHandler(async (req, res) => {
    const patientId = Number(req.params.id);
    if (!Number.isInteger(patientId) || patientId <= 0) {
      throw httpError(400, 'Invalid patient id');
    }
    const days = parseDays(req.query.days);

    const { rows: assignmentRows } = await db.query(
      `SELECT
         u.id,
         u.name,
         EXTRACT(YEAR FROM age(current_date, p.date_of_birth))::int AS age
       FROM care_assignments ca
       JOIN users u ON u.id = ca.patient_id
       JOIN patients p ON p.user_id = ca.patient_id
       WHERE ca.doctor_id = $1 AND ca.patient_id = $2`,
      [req.user.id, patientId]
    );

    if (assignmentRows.length === 0) {
      throw httpError(403, 'Patient is not assigned to you');
    }

    const { rows: readingRows } = await db.query(
      `SELECT id, spo2, pulse, measured_at, source
       FROM readings
       WHERE patient_id = $1
         AND type = 'spo2'
         AND measured_at >= now() - make_interval(days => $2)
       ORDER BY measured_at DESC, id DESC`,
      [patientId, days]
    );

    const patientRow = assignmentRows[0];
    res.json({
      patient: {
        id: Number(patientRow.id),
        name: patientRow.name,
        age: patientRow.age !== null && patientRow.age !== undefined ? Number(patientRow.age) : null,
      },
      readings: readingRows.map((row) => {
        const spo2 = Number(row.spo2);
        return {
          id: Number(row.id),
          spo2,
          pulse: Number(row.pulse),
          measured_at: row.measured_at,
          source: row.source,
          flag: flagSpo2(spo2),
        };
      }),
    });
  })
);

module.exports = { path: '/doctor', router };
