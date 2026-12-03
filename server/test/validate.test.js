const test = require('node:test');
const assert = require('node:assert');
const { parseDays } = require('../src/middleware/validate');

test('parseDays defaults to 30 when omitted', () => {
  assert.strictEqual(parseDays(undefined), 30);
  assert.strictEqual(parseDays(''), 30);
});

test('parseDays accepts valid positive integers', () => {
  assert.strictEqual(parseDays('1'), 1);
  assert.strictEqual(parseDays('7'), 7);
  assert.strictEqual(parseDays('30'), 30);
  assert.strictEqual(parseDays('365'), 365);
});

test('parseDays rejects invalid values with status 400', () => {
  for (const bad of ['0', '-5', 'abc', '7.5', '9999']) {
    assert.throws(
      () => parseDays(bad),
      (err) => err && err.status === 400 && err.expose === true
    );
  }
});
