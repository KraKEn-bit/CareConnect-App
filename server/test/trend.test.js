const test = require('node:test');
const assert = require('node:assert');
const { spo2Trend, spo2Baseline, slope } = require('../src/rules/trend');

test('slope of a straight line', () => {
  assert.strictEqual(slope([1, 2, 3, 4]), 1);
  assert.strictEqual(slope([5, 5, 5]), 0);
});

test('falling trend (values given newest first)', () => {
  const t = spo2Trend([89, 89, 91, 91, 93, 95]);
  assert.strictEqual(t.direction, 'falling');
  assert.strictEqual(t.change, -6);
  assert.match(t.message, /down 6 points over the last 6 readings/);
});

test('rising trend', () => {
  assert.strictEqual(spo2Trend([98, 97, 95, 94, 93]).direction, 'rising');
});

test('small wobble is stable', () => {
  assert.strictEqual(spo2Trend([97, 98, 96, 97, 98, 97]).direction, 'stable');
});

test('too few readings is unknown', () => {
  assert.strictEqual(spo2Trend([90, 95]).direction, 'unknown');
});

test('baseline uses the median of older readings', () => {
  const b = spo2Baseline(92, [97, 98, 96, 97, 99, 97, 50]);
  assert.strictEqual(b.usual, 97);
  assert.strictEqual(b.difference, -5);
  assert.strictEqual(b.below_usual, true);
});

test('baseline needs enough history', () => {
  assert.strictEqual(spo2Baseline(92, [97, 98]).usual, null);
});
