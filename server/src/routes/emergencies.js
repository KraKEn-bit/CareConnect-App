const router = require('express').Router();
const db = require('../db');
const { transaction, alert } = require('../emergency');
const { requireAuth } = require('../middleware/auth');
const { asyncHandler: run } = require('../middleware/asyncHandler');
const { httpError } = require('../errors');

router.use(requireAuth('patient', 'hospital_staff', 'caregiver'), (_, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.post(
  '/sos',
  requireAuth('patient'),
  run(async (req, res) => {
    const key = req.body?.key;
    if (typeof key !== 'string' || !/^[\w-]{8,80}$/.test(key))
      throw httpError(400, 'Missing request ID');
    res.json({ id: await transaction((client) => alert(client, req.user.id, 'sos-' + key)) });
  }),
);

router.post('/:id/location', requireAuth('patient'), run(async (req,res)=>{
  const {id}=req.params;
  const {lat,lng,accuracy,at,remove}=req.body || {};
  if(!/^\d{1,18}$/.test(id)) throw httpError(400,'Invalid alert');
  let value=null;
  if(remove!==true){
    if(![lat,lng,accuracy,at].every(Number.isFinite) || Math.abs(lat)>90 ||
       Math.abs(lng)>180 || accuracy<0 || Math.abs(Date.now()-at)>120000)
      throw httpError(400,'Invalid or stale location. Check your device clock and retry.');
    value={lat,lng,accuracy,at};
  }
  const result=await db.query(`UPDATE emergency_cases c SET sos_location=$3::jsonb
    WHERE c.id=$1 AND c.patient_id=$2 AND c.status IN ('pending','accepted')
    AND EXISTS(SELECT 1 FROM emergency_events e WHERE e.case_id=c.id AND e.reading_id IS NULL)
    RETURNING id`,[id,req.user.id,value]);
  if(!result.rowCount)throw httpError(409,'Active SOS unavailable');
  res.json({ok:true});
}));
router.get(
  '/',
  run(async (req, res) => {
    const scope = {
      patient: 'LEFT JOIN active_case_contacts a ON false WHERE c.patient_id=$1',
      caregiver: 'JOIN active_case_contacts a ON a.case_id=c.id AND a.caregiver_id=$1',
      hospital_staff:
        'JOIN active_case_contacts a ON a.case_id=c.id JOIN hospital_members m ON m.hospital_id=a.hospital_id AND m.active AND m.user_id=$1',
    }[req.user.role];
    const { rows } = await db.query(
      `SELECT c.id,c.status,u.name AS patient,
    EXISTS(SELECT FROM followup_due f WHERE f.id=c.id AND f.overdue) AS stalled,
    CASE WHEN c.status <> 'resolved' AND
      ($2 <> 'hospital_staff' OR c.responding_hospital_id IS NULL OR c.responding_hospital_id=a.hospital_id)
      THEN c.sos_location END AS location,
    CASE WHEN $2='patient' THEN (SELECT json_agg(json_build_object('name',f.name,'relationship',pc.relationship,'seen',x.acknowledged_at) ORDER BY f.id)
      FROM active_case_contacts x JOIN users f ON f.id=x.caregiver_id
      JOIN patient_caregivers pc ON pc.caregiver_id=f.id AND pc.patient_id=c.patient_id WHERE x.case_id=c.id) END AS family,h.name AS owner,
    a.hospital_id,a.hospital,a.acknowledged_at,c.responding_hospital_id,
    (c.status='pending' AND now()>=c.waiting_since+interval '60 seconds') AS overdue,
    (SELECT json_agg(log ORDER BY log.at) FROM (
      SELECT happened_at AS at,description AS detail FROM response_history WHERE case_id=c.id AND description<>'Caregiver acknowledged'
      UNION ALL SELECT l.at,coalesce(v.name||' · ','')||l.detail FROM incident_log l LEFT JOIN users v ON v.id=l.actor WHERE l.case_id=c.id AND l.kind IN ('progress','overdue','seen')
      UNION ALL SELECT t.created_at,CASE WHEN t.reading_id IS NULL THEN 'Patient SOS' ELSE 'Flagged reading' END FROM emergency_events t WHERE t.case_id=c.id
    ) log) AS timeline,
    c.revision AS assignment,e.id AS version,e.created_at,e.reading_id IS NULL AS latest_sos,
    EXISTS(SELECT FROM emergency_events t WHERE t.case_id=c.id AND t.reading_id IS NULL) AS sos,
    trigger_reading.spo2 AS trigger_spo2,r.spo2,r.pulse,r.measured_at,r.source,
    (SELECT count(*) FROM active_case_contacts x WHERE x.case_id=c.id AND x.hospital_id IS NOT NULL) AS hospitals,
    (SELECT count(*) FROM active_case_contacts x WHERE x.case_id=c.id AND x.caregiver_id IS NOT NULL) AS caregivers,
    (SELECT count(*) FROM active_case_contacts x WHERE x.case_id=c.id AND x.acknowledged_at IS NOT NULL) AS seen
    FROM emergency_cases c JOIN users u ON u.id=c.patient_id
    LEFT JOIN hospitals h ON h.id=c.responding_hospital_id
    JOIN LATERAL (SELECT * FROM emergency_events WHERE case_id=c.id ORDER BY id DESC LIMIT 1) e ON true
    LEFT JOIN readings trigger_reading ON trigger_reading.id=(SELECT reading_id FROM emergency_events WHERE case_id=c.id AND reading_id IS NOT NULL ORDER BY id DESC LIMIT 1)
    LEFT JOIN LATERAL (SELECT * FROM readings v WHERE v.patient_id=c.patient_id AND v.type='spo2' AND (v.id=trigger_reading.id OR (v.measured_at>=c.created_at AND v.received_at>=c.created_at AND v.received_at<=COALESCE(c.resolved_at,now()) AND NOT v.is_synthetic)) ORDER BY v.measured_at DESC,v.id DESC LIMIT 1) r ON true
    ${scope} ORDER BY (c.status='resolved'),e.id DESC`,
      [req.user.id, req.user.role],
    );
    for(const row of rows)row.level=row.spo2==null?null:require('../rules/spo2').flagSpo2(Number(row.spo2)).level;
    if (req.user.role !== 'patient')
      for (const row of rows) {
        delete row.family;
        delete row.seen;
        delete row.caregivers;
      }
    res.json(rows);
  }),
);

router.post(
  '/:id/:action',
  run(async (req, res) => {
    const { id, action } = req.params;
    const { hospital_id, version } = req.body || {};
    const staff = req.user.role === 'hospital_staff';
    if (!/^\d{1,18}$/.test(id) || !/^\d{1,18}$/.test(version))
      throw httpError(400, 'Invalid case or version');
    if (staff && !Number.isInteger(hospital_id)) throw httpError(400, 'Select a hospital');
    await transaction(async (client) => {
      await client.query('SELECT id FROM emergency_cases WHERE id=$1 FOR UPDATE', [id]);
      const current = await client.query(
        'SELECT revision,(SELECT max(id) FROM emergency_events WHERE case_id=$1) AS id FROM emergency_cases WHERE id=$1',
        [id],
      );
      const changed = () =>
        httpError(409, 'Case changed or unavailable. Review the latest update.');
      if (current.rows[0]?.id !== String(version)) throw changed();
      if (staff && String(req.body.assignment) !== current.rows[0].revision) throw changed();
      let result;
      await client.query("SELECT set_config('cc.actor',$1,true)",[String(req.user.id)]);
      if(staff && action==='progress'){
        const detail=req.body.detail;
        if(!['Patient contacted','Assistance arranged','Team arrived'].includes(detail))throw httpError(400,'Choose an update');
        result=await client.query(`INSERT INTO incident_log(case_id,kind,actor,hospital,assignment,detail)
          SELECT c.id,'progress',$3::int,$2::int,c.revision,$4 FROM emergency_cases c
          JOIN active_case_contacts a ON a.case_id=c.id AND a.hospital_id=c.responding_hospital_id
          JOIN hospital_members m ON m.hospital_id=a.hospital_id AND m.active
          WHERE c.id=$1 AND c.status='accepted' AND a.hospital_id=$2 AND m.user_id=$3`,[id,hospital_id,req.user.id,detail]);
      }else if (staff && action === 'claim') {
        result = await client.query('SELECT * FROM claim_emergency_case($1,$2,$3)', [
          id,
          hospital_id,
          req.user.id,
        ]);
      } else if (staff && action === 'release') {
        result = await client.query(
          `UPDATE emergency_cases c SET status='pending',responding_hospital_id=NULL,accepted_by=NULL,accepted_at=NULL
          FROM active_case_contacts a JOIN hospital_members m ON m.hospital_id=a.hospital_id AND m.active
          WHERE c.id=$1 AND a.case_id=c.id AND a.hospital_id=$2 AND m.user_id=$3
          AND c.responding_hospital_id=a.hospital_id AND c.status='accepted'`,
          [id, hospital_id, req.user.id],
        );
      } else if (staff && action === 'resolve') {
        result = await client.query(
          `UPDATE emergency_cases c SET status='resolved',resolved_at=now(),resolved_by=$3
        FROM active_case_contacts a JOIN hospital_members m ON m.hospital_id=a.hospital_id AND m.active
        WHERE c.id=$1 AND a.case_id=c.id AND a.hospital_id=$2 AND m.user_id=$3
        AND c.responding_hospital_id=a.hospital_id AND c.status='accepted'`,
          [id, hospital_id, req.user.id],
        );
      } else if (req.user.role === 'caregiver' && action === 'ack') {
        result = await client.query(
          `UPDATE case_recipients r SET acknowledged_at=COALESCE(r.acknowledged_at,now())
        FROM active_case_contacts a JOIN emergency_cases c ON c.id=a.case_id
        WHERE r.id=a.recipient_id AND c.id=$1 AND a.caregiver_id=$2 AND c.status<>'resolved'`,
          [id, req.user.id],
        );
      } else throw httpError(403, 'Action unavailable');
      if (!result.rowCount) throw changed();
    });
    res.json({ ok: true });
  }),
);
module.exports = { path: '/emergencies', router };
