import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clockToOptionIndex,
  formatCompactClockToken,
  opponentToStepIndex,
  sideToOptionIndex,
  stepIndexToOpponent,
} from './quickMatchOptions';

test('opponent slider step index maps bidirectionally and clamps out-of-range values', () => {
  assert.equal(opponentToStepIndex('novice'), 0);
  assert.equal(opponentToStepIndex('club'), 1);
  assert.equal(opponentToStepIndex('tactician'), 2);

  assert.equal(stepIndexToOpponent(0), 'novice');
  assert.equal(stepIndexToOpponent(1), 'club');
  assert.equal(stepIndexToOpponent(2), 'tactician');
  assert.equal(stepIndexToOpponent(-5), 'novice');
  assert.equal(stepIndexToOpponent(99), 'tactician');
});

test('side and clock segmented option indices map accurately', () => {
  assert.equal(sideToOptionIndex('white'), 0);
  assert.equal(sideToOptionIndex('black'), 1);
  assert.equal(sideToOptionIndex('random'), 2);

  assert.equal(clockToOptionIndex('5+0'), 0);
  assert.equal(clockToOptionIndex('10+0'), 1);
  assert.equal(clockToOptionIndex('unlimited'), 2);
});

test('compact clock tokens stay minimal for mobile and segmented rails', () => {
  assert.equal(formatCompactClockToken('5+0'), '5m');
  assert.equal(formatCompactClockToken('10+0'), '10m');
  assert.equal(formatCompactClockToken('unlimited'), '∞');
});
