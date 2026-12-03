// Builds the "what does the doctor need to know" picture for one or many patients.
// Used by the doctor routes (inbox, patient page) and the patient's own summary.
const db = require('../db');
const { flagSpo2 } = require('../rules/spo2');
const { spo2Trend, spo2Baseline, TREND_WINDOW } = require('../rules/trend');

const NO_READING_DAYS = 2;          // no reading for this long → ask the patient to measure
const HISTORY_DAYS = 30;
const LEVEL_RANK = { red: 0, yellow: 1, green: 2 };

/**
 * @param {number[]} patientIds
 * @returns {Promise<Map<number, object>>} patientId → insight
 */
async function insightsFor(patientIds) {
  const result = new Map();
  if (!patientIds.length) return result;

  const { rows } = await db.query(
    `SELECT patient_id, spo2, measured_at, reviewed_at
     FROM readings
     WHERE patient_id = ANY($1::int[]) AND type = 'spo2'
       AND measured_at >= now() - make_interval(days => $2)
     ORDER BY patient_id, measured_at DESC, id DESC`,
    [patientIds, HISTORY_DAYS]
  );

  const byPatient = new Map(patientIds.map((id) => [id, []]));
  for (const r of rows) byPatient.get(r.patient_id).push(r);

  for (const [id, readings] of byPatient) {
    const values = readings.map((r) => Number(r.spo2));
    const latest = readings[0] || null;
    const trend = spo2Trend(values);
    const baseline = latest ? spo2Baseline(values[0], values.slice(TREND_WINDOW)) : { usual: null, difference: null, below_usual: false };
    const unreviewed = readings.filter((r) => !r.reviewed_at && flagSpo2(Number(r.spo2)).level !== 'green').length;
    const daysSince = latest ? (Date.now() - new Date(latest.measured_at).getTime()) / 86400e3 : null;

    const reasons = [];
    let level = 'green';
    const raise = (l) => { if (LEVEL_RANK[l] < LEVEL_RANK[level]) level = l; };

    if (!latest) {
      reasons.push('No readings in the last 30 days');
      raise('yellow');
    } else {
      const flag = flagSpo2(values[0]);
      if (flag.level !== 'green') {
        reasons.push(`Latest SpO₂ ${values[0]}% (${flag.level === 'red' ? 'below 92%' : 'slightly low'})`);
        raise(flag.level);
      }
      if (trend.direction === 'falling') {
        reasons.push(trend.message);
        raise(flag.level === 'green' ? 'yellow' : flag.level);
      }
      if (baseline.below_usual) {
        reasons.push(`${Math.abs(baseline.difference)} points below their usual ${baseline.usual}%`);
        raise('yellow');
      }
      if (daysSince >= NO_READING_DAYS) {
        reasons.push(`No reading for ${Math.floor(daysSince)} days`);
        raise('yellow');
      }
    }
    // Everything reviewed and nothing new? Then it no longer needs attention.
    const needsAction = level !== 'green' && (unreviewed > 0 || !latest || daysSince >= NO_READING_DAYS);

    result.set(id, {
      level,
      reasons,
      needs_action: needsAction,
      unreviewed,
      trend,
      baseline,
      last_reading_at: latest ? latest.measured_at : null,
    });
  }
  return result;
}

module.exports = { insightsFor, LEVEL_RANK };
