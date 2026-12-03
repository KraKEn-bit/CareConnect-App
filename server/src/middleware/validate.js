const { httpError } = require('../errors');

const DEFAULT_DAYS = 30;
const MAX_DAYS = 3650;

/**
 * Parse and validate the `days` query parameter (defaults to 30).
 * @param {string | undefined} rawDays
 * @returns {number}
 */
function parseDays(rawDays) {
  if (rawDays === undefined || rawDays === '') {
    return DEFAULT_DAYS;
  }
  const days = Number(rawDays);
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    throw httpError(400, `days must be an integer between 1 and ${MAX_DAYS}`);
  }
  return days;
}

module.exports = { parseDays };
