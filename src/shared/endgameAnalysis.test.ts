import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeEndgameGeometry } from './endgameGeometry';
import { buildEndgameExplanation } from './endgameExplanation';

test('analyzes Fool’s Mate checkmate line accurately', () => {
  // 1. f3 e5 2. g4 Qh4#
  const foolsMateFen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
  const geo = analyzeEndgameGeometry(foolsMateFen, 'checkmate');

  assert.equal(geo.kingSquare, 'e1');
  assert.equal(geo.trappedColor, 'w');
  assert.equal(geo.directCheckers.length, 1);
  assert.equal(geo.directCheckers[0].square, 'h4');
  assert.equal(geo.directCheckers[0].type, 'q');
  assert.ok(geo.overlay.arrows.some((a) => a.from === 'h4' && a.to === 'e1' && a.kind === 'checkmate'));
  assert.ok(geo.sealedSquares.includes('f2'));

  const zh = buildEndgameExplanation({
    fen: foolsMateFen,
    status: 'checkmate',
    winner: 'b',
    locale: 'zh',
    lastMoveSan: 'Qh4#',
    plyCount: 4,
  });
  assert.equal(zh.finalMoveBadge, '2... Qh4#');
  assert.equal(zh.hasVisualLines, true);
  assert.match(zh.summary, /后\(h4\)/);
  assert.match(zh.summary, /e1/);
});

test('handles X-ray back-rank mate escape squares through the mated King', () => {
  // White Rook on a8 mates Black King on e8 with pawns on d7/e7/f7; f8 is attacked THROUGH e8
  const backRankFen = 'R3k3/3ppp2/8/8/8/8/8/4K3 b - - 0 1';
  const geo = analyzeEndgameGeometry(backRankFen, 'checkmate');

  assert.equal(geo.kingSquare, 'e8');
  assert.equal(geo.directCheckers[0].square, 'a8');
  assert.ok(geo.sealedSquares.includes('d8'));
  assert.ok(geo.sealedSquares.includes('f8'));
});

test('analyzes exact stalemate position from user screenshot (29. Rg3)', () => {
  // User screenshot: White Ke2, Rb7, Rg3, Pa2, Pb2, Pb4, Pd5, Ph4; Black Kh8, Ph5, Pe3 — Black to move
  const screenshotStalemateFen = '7k/1R6/8/3P3p/1P5P/4p1R1/PP2K3/8 b - - 0 29';
  const geo = analyzeEndgameGeometry(screenshotStalemateFen, 'stalemate');

  assert.equal(geo.kingSquare, 'h8');
  assert.equal(geo.trappedColor, 'b');
  assert.equal(geo.directCheckers.length, 0);
  assert.deepEqual([...geo.sealedSquares].sort(), ['g7', 'g8', 'h7']);
  assert.equal(geo.hasBlockedOtherPieces, true);
  assert.equal(geo.overlay.kingKind, 'stalemate');

  const cutoffFroms = geo.overlay.arrows.filter((a) => a.kind === 'cutoff').map((a) => a.from).sort();
  assert.deepEqual(cutoffFroms, ['b7', 'g3']);

  const zh = buildEndgameExplanation({
    fen: screenshotStalemateFen,
    status: 'stalemate',
    winner: null,
    locale: 'zh',
    lastMoveSan: 'Rg3',
    plyCount: 57,
  });
  assert.equal(zh.finalMoveBadge, '29. Rg3');
  assert.equal(zh.hasVisualLines, true);
  assert.match(zh.summary, /未被将军/);
  assert.match(zh.summary, /h8/);
  assert.match(zh.summary, /车\(b7\)/);
  assert.match(zh.summary, /车\(g3\)/);
});

test('explains insufficient material with exact remaining piece summary', () => {
  const kbVsKFen = '8/8/4k3/8/8/3B4/4K3/8 b - - 0 50';
  const en = buildEndgameExplanation({
    fen: kbVsKFen,
    status: 'draw_insufficient',
    winner: null,
    locale: 'en',
  });
  assert.equal(en.hasVisualLines, false);
  assert.match(en.summary, /K\+B vs K/);
});

test('explains timeout, resignation, repetition, and 50-move draws cleanly', () => {
  const simpleFen = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
  const timeoutZh = buildEndgameExplanation({
    fen: simpleFen,
    status: 'timeout',
    winner: 'w',
    locale: 'zh',
  });
  assert.match(timeoutZh.summary, /黑方.*0:00.*白方/);

  const repEn = buildEndgameExplanation({
    fen: simpleFen,
    status: 'draw_repetition',
    winner: null,
    locale: 'en',
  });
  assert.match(repEn.summary, /3 times/);

  const fiftyZh = buildEndgameExplanation({
    fen: simpleFen,
    status: 'draw_fifty_move',
    winner: null,
    locale: 'zh',
  });
  assert.match(fiftyZh.summary, /50 回合/);
});
