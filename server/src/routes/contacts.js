const router = require('express').Router();
const db = require('../db');
const { transaction } = require('../emergency');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler: run } = require('../middleware/asyncHandler');
const { httpError } = require('../errors');
router.use(requireAuth('patient', 'caregiver'), (_, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get(
  '/',
  run(async (req, res) => {
    const { id, role } = req.user;
    if (role === 'caregiver')
      return res.json(
        (
          await db.query(
            `SELECT u.id,u.name,p.relationship,p.status FROM patient_caregivers p JOIN users u ON u.id=p.patient_id WHERE p.caregiver_id=$1 AND p.status<>'revoked' ORDER BY u.id`,
            [id],
          )
        ).rows,
      );
    const hospitals = (
      await db.query(
        `SELECT h.id,h.name,coalesce(p.status='active',false) AS selected FROM hospitals h LEFT JOIN patient_hospitals p ON p.hospital_id=h.id AND p.patient_id=$1 WHERE h.active ORDER BY h.name`,
        [id],
      )
    ).rows;
    const caregivers = (
      await db.query(
        `SELECT u.id,u.name,u.email,p.relationship,p.status FROM patient_caregivers p JOIN users u ON u.id=p.caregiver_id WHERE p.patient_id=$1 AND p.status<>'revoked' ORDER BY u.id`,
        [id],
      )
    ).rows;
    res.json({ hospitals, caregivers });
  }),
);
router.post(
  '/',
  run(async (req, res) => {
    const { action, id, email } = req.body || {};
    const patientRole = req.user.role === 'patient';
    if (
      !(
        patientRole ? ['hospitals', 'invite', 'remove', 'relationship'] : ['accept', 'decline']
      ).includes(action)
    )
      throw httpError(403, 'Action unavailable');
    const patient = patientRole ? req.user.id : id;
    if (!Number.isSafeInteger(patient)) throw httpError(400, 'Choose a patient');
    await transaction(async (client) => {
      const q = (sql, args) => client.query(sql, args);
      await q('SELECT user_id FROM patients WHERE user_id=$1 FOR NO KEY UPDATE', [patient]);
      const open = (
        await q(
          "SELECT * FROM emergency_cases WHERE patient_id=$1 AND status<>'resolved' FOR UPDATE",
          [patient],
        )
      ).rows;
      const relationship = String(req.body.relationship ?? 'Trusted contact').trim();
      if (
        ['invite', 'relationship'].includes(action) &&
        (!relationship || relationship.length > 40)
      )
        throw httpError(400, 'Enter a relationship of up to 40 characters.');
      if (action === 'relationship') {
        if (!Number.isSafeInteger(id)) throw httpError(400, 'Choose a contact');
        const result = await q(
          "UPDATE patient_caregivers SET relationship=$3 WHERE patient_id=$1 AND caregiver_id=$2 AND status<>'revoked'",
          [patient, id, relationship],
        );
        if (!result.rowCount) throw httpError(409, 'Refresh your contacts.');
      } else if (action === 'hospitals') {
        const ids = req.body.ids;
        if (
          !Array.isArray(ids) ||
          !ids.every(Number.isSafeInteger) ||
          new Set(ids).size !== ids.length
        )
          throw httpError(400, 'Invalid selection');
        if (
          (await q('SELECT id FROM hospitals WHERE active AND id=ANY($1::int[])', [ids]))
            .rowCount !== ids.length
        )
          throw httpError(400, 'Refresh the hospital list');
        if (open.some((c) => c.responding_hospital_id && !ids.includes(c.responding_hospital_id)))
          throw httpError(
            409,
            'The assigned hospital must release or resolve the case before removal.',
          );
        await q(
          "UPDATE patient_hospitals SET status='revoked',is_primary=false WHERE patient_id=$1 AND NOT (hospital_id=ANY($2::int[]))",
          [patient, ids],
        );
        await q(
          "INSERT INTO patient_hospitals(patient_id,hospital_id,status) SELECT $1,x,'active' FROM unnest($2::int[]) x ON CONFLICT(patient_id,hospital_id) DO UPDATE SET status='active'",
          [patient, ids],
        );
        await q(
          'UPDATE case_recipients r SET withdrawn=true FROM emergency_cases c WHERE c.id=r.case_id AND c.patient_id=$1 AND r.hospital_id IS NOT NULL AND NOT (r.hospital_id=ANY($2::int[]))',
          [patient, ids],
        );
        for (const c of open)
          await q(
            'INSERT INTO case_recipients(case_id,hospital_id) SELECT $1,x FROM unnest($2::int[]) x ON CONFLICT(case_id,hospital_id) DO UPDATE SET withdrawn=false',
            [c.id, ids],
          );
      } else if (action === 'invite') {
        if (typeof email !== 'string') throw httpError(400, 'Enter a caregiver email');
        const result = await q(
          `INSERT INTO patient_caregivers(patient_id,caregiver_id,relationship,status)
 SELECT $1,id,$3,'pending' FROM users WHERE role='caregiver' AND email=$2
 ON CONFLICT(patient_id,caregiver_id) DO UPDATE SET status='pending',relationship=EXCLUDED.relationship WHERE patient_caregivers.status='revoked'`,
          [patient, email.trim().toLowerCase(), relationship],
        );
        if (!result.rowCount)
          throw httpError(
            400,
            'Use an existing caregiver account that is not already linked or invited.',
          );
      } else {
        const caregiver = patientRole ? id : req.user.id;
        if (!Number.isSafeInteger(caregiver)) throw httpError(400, 'Select a caregiver');
        const accept = action === 'accept';
        const result = await q(
          "UPDATE patient_caregivers SET status=$3 WHERE patient_id=$1 AND caregiver_id=$2 AND (status='pending' OR ($3='revoked' AND status='active'))",
          [patient, caregiver, accept ? 'active' : 'revoked'],
        );
        if (!result.rowCount) throw httpError(409, 'Link changed. Refresh and retry.');
        if (accept) {
          for (const c of open)
            await q(
              'INSERT INTO case_recipients(case_id,caregiver_id) VALUES($1,$2) ON CONFLICT(case_id,caregiver_id) DO UPDATE SET withdrawn=false,acknowledged_at=NULL',
              [c.id, caregiver],
            );
        } else
          await q(
            'UPDATE case_recipients r SET withdrawn=true,acknowledged_at=NULL FROM emergency_cases c WHERE c.id=r.case_id AND c.patient_id=$1 AND r.caregiver_id=$2',
            [patient, caregiver],
          );
      }
    });
    res.json({ ok: true });
  }),
);
module.exports = { path: '/contacts', router };
