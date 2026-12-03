// Screening flag rules for SpO2 readings.
// Default thresholds are placeholders until confirmed by a doctor.
const GREEN_MIN_SPO2 = 95;
const YELLOW_MIN_SPO2 = 92;

/**
 * Classify an SpO2 percentage into green, yellow, or red screening levels.
 * @param {number} spo2
 * @returns {{ level: 'green' | 'yellow' | 'red', reason: string }}
 */
function flagSpo2(spo2) {
  if (typeof spo2 !== 'number' || Number.isNaN(spo2)) {
    throw new TypeError('spo2 must be a number');
  }
  if (spo2 < YELLOW_MIN_SPO2) {
    return { level: 'red', reason: `SpO2 below ${YELLOW_MIN_SPO2}%` };
  }
  if (spo2 < GREEN_MIN_SPO2) {
    return { level: 'yellow', reason: 'SpO2 slightly low' };
  }
  return { level: 'green', reason: 'SpO2 in normal range' };
}

module.exports = { flagSpo2, GREEN_MIN_SPO2, YELLOW_MIN_SPO2 };
