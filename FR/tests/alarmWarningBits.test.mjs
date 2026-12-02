import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeWarningBits, findActiveFaults, findActiveWarnings, isAlarmWarningTag } from '../src/utils/alarmWarningBits.js';

test('"Alarm Shutdown" bits map to fault names, separate from warnings', () => {
  const d = { 'Alarm Shutdown': [2], 'Alarm warning': [1] };
  assert.deepEqual(findActiveFaults(d, ['F0', 'F1']), ['F1']);
  assert.deepEqual(findActiveWarnings(d, ['W0', 'W1']), ['W0']);
  assert.deepEqual(findActiveFaults({ alarm_shutdown: [0] }, ['F0']), []);
});

const tags = ['A', 'B', 'C', 'D'];

test('each set bit maps to its tag (1 -> 1st, 10 -> 2nd, 100 -> 3rd)', () => {
  assert.deepEqual(decodeWarningBits(1, tags), ['A']);
  assert.deepEqual(decodeWarningBits(2, tags), ['B']);
  assert.deepEqual(decodeWarningBits(4, tags), ['C']);
  assert.deepEqual(decodeWarningBits(5, tags), ['A', 'C']);
  assert.deepEqual(decodeWarningBits(15, tags), ['A', 'B', 'C', 'D']);
});

test('unnamed bits show as "Bit N"', () => {
  assert.deepEqual(decodeWarningBits(16 + 1, tags), ['A', 'Bit 4']);
});

test('arrays, strings and zero', () => {
  assert.deepEqual(decodeWarningBits([3], tags), ['A', 'B']);
  assert.deepEqual(decodeWarningBits('2', tags), ['B']);
  assert.deepEqual(decodeWarningBits(0, tags), []);
  assert.deepEqual(decodeWarningBits([0], tags), []);
  assert.deepEqual(decodeWarningBits(null, tags), []);
  assert.deepEqual(decodeWarningBits('x', tags), []);
});

test('reads the "Alarm warning" tag from a payload, ignoring name case/spaces', () => {
  assert.deepEqual(findActiveWarnings({ 'O2 pressure': [5.2], 'Alarm warning': [6] }, tags), ['B', 'C']);
  assert.deepEqual(findActiveWarnings({ alarm_WARNING: [1] }, tags), ['A']);
  assert.deepEqual(findActiveWarnings({ 'O2 pressure': [5.2] }, tags), []);
  assert.deepEqual(findActiveWarnings(null, tags), []);
  assert.equal(isAlarmWarningTag('Alarm Warning'), true);
  assert.equal(isAlarmWarningTag('Alarm Shutdown'), false);
});
