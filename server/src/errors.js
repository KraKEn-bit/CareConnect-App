// Helper to send a clean error from any route. Shared file.
// Usage: throw httpError(400, 'spo2 must be between 50 and 100');
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.expose = true;
  return err;
}
module.exports = { httpError };
