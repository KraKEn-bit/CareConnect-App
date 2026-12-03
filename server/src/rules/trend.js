// Trend rules for SpO2: is it falling, and is it below this patient's usual level?
// Pure functions (no database) so they are easy to unit-test.
// Thresholds are placeholders for screening and must be confirmed by a doctor.

const TREND_WINDOW = 6;          // look at the last 6 readings
const TREND_MIN_READINGS = 4;    // need at least this many to call a trend
const FALLING_SLOPE = -0.5;      // percentage points per reading
const RISING_SLOPE = 0.5;
const BASELINE_MIN_READINGS = 6; // readings needed to know someone's "usual"
const BELOW_USUAL_POINTS = 3;    // this many points under usual counts as notable

function slope(values) {
  // Least-squares slope of values over 0..n-1 (oldest first).
  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  values.forEach((y, x) => {
    num += (x - meanX) * (y - meanY);
    den += (x - meanX) ** 2;
  });
  return den === 0 ? 0 : num / den;
}

/**
 * @param {number[]} newestFirst SpO2 values, newest first
 * @returns {{ direction: 'falling'|'rising'|'stable'|'unknown', change: number|null, readings: number, message: string }}
 */
function spo2Trend(newestFirst) {
  const recent = newestFirst.slice(0, TREND_WINDOW).reverse();
  if (recent.length < TREND_MIN_READINGS) {
    return { direction: 'unknown', change: null, readings: recent.length, message: 'Not enough readings for a trend yet' };
  }
  const s = slope(recent);
  const change = recent[recent.length - 1] - recent[0];
  if (s <= FALLING_SLOPE && change < 0) {
    return { direction: 'falling', change, readings: recent.length,
      message: `Falling: down ${Math.abs(change)} points over the last ${recent.length} readings` };
  }
  if (s >= RISING_SLOPE && change > 0) {
    return { direction: 'rising', change, readings: recent.length,
      message: `Improving: up ${change} points over the last ${recent.length} readings` };
  }
  return { direction: 'stable', change, readings: recent.length, message: `Steady over the last ${recent.length} readings` };
}

/**
 * Compare the latest reading with the patient's usual level (median of older readings).
 * @param {number} latest
 * @param {number[]} older SpO2 values from before the recent window
 */
function spo2Baseline(latest, older) {
  if (older.length < BASELINE_MIN_READINGS) return { usual: null, difference: null, below_usual: false };
  const sorted = [...older].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const usual = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  const difference = latest - usual;
  return { usual, difference, below_usual: difference <= -BELOW_USUAL_POINTS };
}

module.exports = { spo2Trend, spo2Baseline, slope, TREND_WINDOW };
