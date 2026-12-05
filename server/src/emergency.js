const db = require('./db');

async function transaction(fn) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

// Serialize new events per patient. Lock the case too so resolution cannot
// silently absorb an event submitted while a staff member closes the case.
async function alert(client, patient, key, reading = null) {
  await client.query('SELECT user_id FROM patients WHERE user_id=$1 FOR NO KEY UPDATE', [patient]);
  const prior = await client.query(
    'SELECT case_id FROM emergency_events WHERE patient_id=$1 AND request_key=$2',
    [patient, key],
  );
  if (prior.rowCount) return prior.rows[0].case_id;
  const open = await client.query(
    "SELECT id FROM emergency_cases WHERE patient_id=$1 AND status <> 'resolved' ORDER BY id DESC LIMIT 1 FOR UPDATE",
    [patient],
  );
  const id =
    open.rows[0]?.id ||
    (
      await client.query(
        'INSERT INTO emergency_cases(patient_id,trigger_type,request_key,reading_id) VALUES($1,$2,$3,$4) RETURNING id',
        [patient, reading ? 'reading' : 'sos', key, reading],
      )
    ).rows[0].id;
  await client.query(
    'INSERT INTO emergency_events(case_id,patient_id,request_key,reading_id) VALUES($1,$2,$3,$4)',
    [id, patient, key, reading],
  );
  await client.query(
    'UPDATE case_recipients SET acknowledged_at=NULL WHERE case_id=$1 AND caregiver_id IS NOT NULL',
    [id],
  );
  return id;
}
module.exports = { transaction, alert };
