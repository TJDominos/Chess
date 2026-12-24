import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clockToOptionIndex,
  formatCompactClockToken,
  opponentToStepIndex,
  sideToOptionIndex,
  stepIndexToOpponent,
} from './quickMatchOptions';

test('opponent slider step index maps bidirectionally across Lv.0-Lv.4 and legacy aliases', () => {
  assert.equal(opponentToStepIndex('lv0_spark'), 0);
  assert.equal(opponentToStepIndex('lv1_sentinel'), 1);
  assert.equal(opponentToStepIndex('lv2_valkyrie'), 2);
  assert.equal(opponentToStepIndex('lv3_endgame'), 3);
  assert.equal(opponentToStepIndex('lv4_obsidian'), 4);

  // Backward-compatible legacy Bot IDs map cleanly onto their canonical Level steps
  assert.equal(opponentToStepIndex('novice'), 0);
  assert.equal(opponentToStepIndex('club'), 2);
  assert.equal(opponentToStepIndex('tactician'), 4);

  assert.equal(stepIndexToOpponent(0), 'lv0_spark');
  assert.equal(stepIndexToOpponent(1), 'lv1_sentinel');
  assert.equal(stepIndexToOpponent(2), 'lv2_valkyrie');
  assert.equal(stepIndexToOpponent(3), 'lv3_endgame');
  assert.equal(stepIndexToOpponent(4), 'lv4_obsidian');
  assert.equal(stepIndexToOpponent(-5), 'lv0_spark');
  assert.equal(stepIndexToOpponent(99), 'lv4_obsidian');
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
