// Endpoints for the logged-in patient: their doctor, their summary, and the doctor's advice.
const express = require('express');
const db = require('../db');
const { asyncHandler } = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const { insightsFor } = require('../services/insights');

const router = express.Router();
router.use(requireAuth('patient'));

// GET /api/patient/summary
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const id = req.user.id;
    const [doctor, unread, insights] = await Promise.all([
      db.query(
        `SELECT u.id, u.name, d.specialty, d.phone
         FROM care_assignments ca
         JOIN users u ON u.id = ca.doctor_id
         JOIN doctors d ON d.user_id = ca.doctor_id
         WHERE ca.patient_id = $1
         ORDER BY ca.assigned_at
         LIMIT 1`,
        [id]
      ),
      db.query('SELECT count(*)::int AS n FROM doctor_notes WHERE patient_id = $1 AND read_at IS NULL', [id]),
      insightsFor([id]),
    ]);
    const d = doctor.rows[0];
    res.json({
      doctor: d ? { id: Number(d.id), name: d.name, specialty: d.specialty, phone: d.phone } : null,
      unread_notes: unread.rows[0].n,
      attention: insights.get(id),
    });
  })
);

// GET /api/patient/notes — advice from the doctor, newest first.
router.get(
  '/notes',
  asyncHandler(async (req, res) => {
    const { rows } = await db.query(
      `SELECT n.id, n.message, n.created_at, n.read_at, n.reading_id, u.name AS doctor_name
       FROM doctor_notes n JOIN users u ON u.id = n.doctor_id
       WHERE n.patient_id = $1
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT 50`,
      [req.user.id]
    );
    res.json(
      rows.map((r) => ({
        id: Number(r.id),
        message: r.message,
        created_at: r.created_at,
        read_at: r.read_at || null,
        doctor: r.doctor_name,
        reading_id: r.reading_id === null ? null : Number(r.reading_id),
      }))
    );
  })
);

// POST /api/patient/notes/read — mark all advice as read.
router.post(
  '/notes/read',
  asyncHandler(async (req, res) => {
    const { rowCount } = await db.query(
      'UPDATE doctor_notes SET read_at = now() WHERE patient_id = $1 AND read_at IS NULL',
      [req.user.id]
    );
    res.json({ marked: rowCount });
  })
);

module.exports = { path: '/patient', router };
