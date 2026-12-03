const test = require('node:test');
const assert = require('node:assert');
const { flagSpo2 } = require('../src/rules/spo2');

test('100 is green', () => {
  const flag = flagSpo2(100);
  assert.strictEqual(flag.level, 'green');
  assert.strictEqual(typeof flag.reason, 'string');
});

test('95 is green (lower boundary)', () => {
  const flag = flagSpo2(95);
  assert.strictEqual(flag.level, 'green');
});

test('94 is yellow (upper boundary)', () => {
  const flag = flagSpo2(94);
  assert.strictEqual(flag.level, 'yellow');
  assert.strictEqual(typeof flag.reason, 'string');
});

test('92 is yellow (lower boundary)', () => {
  const flag = flagSpo2(92);
  assert.strictEqual(flag.level, 'yellow');
});

test('91 is red (upper boundary)', () => {
  const flag = flagSpo2(91);
  assert.strictEqual(flag.level, 'red');
  assert.strictEqual(flag.reason, 'SpO2 below 92%');
});

test('50 is red', () => {
  const flag = flagSpo2(50);
  assert.strictEqual(flag.level, 'red');
});

test('non-number throws TypeError', () => {
  assert.throws(() => flagSpo2('95'), TypeError);
  assert.throws(() => flagSpo2(NaN), TypeError);
});
