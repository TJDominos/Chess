import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from 'chess.js';
import {
  computeOptimisticMovePreview,
  detectPvpDrawDeclined,
  doesDrawModalBlockMoves,
  getCastlingRookShortcuts,
  resolveDrawModalState,
  resolveSelectedMoveTarget,
} from './chessInteractionHelpers';
import { INITIAL_FEN } from './chessEngine';
import { TIME_CONTROLS, type RoomTableSnapshot } from './types';

function makeTable(overrides: Partial<RoomTableSnapshot> = {}): RoomTableSnapshot {
  return {
    tableId: 'tbl-1',
    roomDoId: 'room-1',
    mode: 'pvp',
    rated: true,
    botLevel: null,
    timeControl: TIME_CONTROLS['5+0'],
    initialFen: INITIAL_FEN,
    fen: INITIAL_FEN,
    turn: 'w',
    status: 'active',
    winner: null,
    seats: {
      w: {
        playerId: 'p-w',
        displayName: 'WhitePlayer',
        kind: 'human',
        elo: 1000,
        level: 1,
        titleCode: 'L1',
        connected: true,
      },
      b: {
        playerId: 'p-b',
        displayName: 'BlackPlayer',
        kind: 'human',
        elo: 1000,
        level: 1,
        titleCode: 'L1',
        connected: true,
      },
    },
    clocks: { whiteMs: 300_000, blackMs: 300_000, lastTickAtMs: 1_000 },
    countdownMs: 0,
    history: [],
    drawOfferBy: null,
    rematchVotes: [],
    rematchTableId: null,
    allowSpectators: true,
    spectatorCount: 0,
    createdAt: 1_000,
    updatedAt: 1_000,
    ratingSettlement: null,
    ...overrides,
  };
}

test('castling helpers map King-onto-Rook clicks to legal castling UCI for both White and Black', () => {
  const whiteCastleFen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
  const whiteChess = new Chess(whiteCastleFen);
  const whiteKingMoves = whiteChess.moves({ square: 'e1', verbose: true });

  const shortcuts = getCastlingRookShortcuts(whiteKingMoves);
  assert.equal(shortcuts.length, 2);
  assert.deepEqual(
    shortcuts.map((s) => ({ rook: s.rookSquare, uci: s.uci })),
    [
      { rook: 'h1', uci: 'e1g1' },
      { rook: 'a1', uci: 'e1c1' },
    ]
  );

  // Clicking standard 2-square destination still works
  assert.deepEqual(resolveSelectedMoveTarget('e1', 'g1', whiteKingMoves), {
    kind: 'move',
    uci: 'e1g1',
  });
  // Clicking friendly kingside or queenside rook also triggers castling
  assert.deepEqual(resolveSelectedMoveTarget('e1', 'h1', whiteKingMoves), {
    kind: 'move',
    uci: 'e1g1',
  });
  assert.deepEqual(resolveSelectedMoveTarget('e1', 'a1', whiteKingMoves), {
    kind: 'move',
    uci: 'e1c1',
  });

  // Black castling
  const blackCastleFen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R b KQkq - 0 1';
  const blackChess = new Chess(blackCastleFen);
  const blackKingMoves = blackChess.moves({ square: 'e8', verbose: true });
  assert.deepEqual(resolveSelectedMoveTarget('e8', 'h8', blackKingMoves), {
    kind: 'move',
    uci: 'e8g8',
  });
  assert.deepEqual(resolveSelectedMoveTarget('e8', 'a8', blackKingMoves), {
    kind: 'move',
    uci: 'e8c8',
  });
});

test('castling shortcut is NOT offered when castling rights are revoked or obstructed', () => {
  const noRightsFen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w - - 0 1';
  const moves = new Chess(noRightsFen).moves({ square: 'e1', verbose: true });
  assert.equal(getCastlingRookShortcuts(moves).length, 0);
  assert.equal(resolveSelectedMoveTarget('e1', 'h1', moves), null);
});

test('draw modal resolution blocks board moves for incoming offer, outgoing offer, and decline response', () => {
  const baseTable = makeTable();

  // No draw interaction -> board unlocked
  const idle = resolveDrawModalState({
    showingActiveTable: true,
    activeTable: baseTable,
    activeRole: 'player',
    playerColor: 'w',
    drawDeclinedNotice: null,
  });
  assert.equal(idle, null);
  assert.equal(doesDrawModalBlockMoves(idle), false);

  // Incoming offer from opponent -> centered prompt & blocks moves
  const incoming = resolveDrawModalState({
    showingActiveTable: true,
    activeTable: makeTable({ drawOfferBy: 'b' }),
    activeRole: 'player',
    playerColor: 'w',
    drawDeclinedNotice: null,
  });
  assert.deepEqual(incoming, { kind: 'incoming_offer', opponentName: 'BlackPlayer' });
  assert.equal(doesDrawModalBlockMoves(incoming), true);

  // Outgoing offer waiting for opponent -> centered status & blocks moves
  const outgoing = resolveDrawModalState({
    showingActiveTable: true,
    activeTable: makeTable({ drawOfferBy: 'w' }),
    activeRole: 'player',
    playerColor: 'w',
    drawDeclinedNotice: null,
  });
  assert.deepEqual(outgoing, { kind: 'outgoing_pending', opponentName: 'BlackPlayer' });
  assert.equal(doesDrawModalBlockMoves(outgoing), true);

  // Bot or opponent declined draw -> centered notice & blocks moves until dismissed
  const declined = resolveDrawModalState({
    showingActiveTable: true,
    activeTable: baseTable,
    activeRole: 'player',
    playerColor: 'w',
    drawDeclinedNotice: { id: 7, tableId: 'tbl-1', declinedByName: 'Chess Pro Medium' },
  });
  assert.deepEqual(declined, {
    kind: 'declined_notice',
    opponentName: 'Chess Pro Medium',
    noticeId: 7,
  });
  assert.equal(doesDrawModalBlockMoves(declined), true);

  // Spectator never sees player draw modal
  const spectatorView = resolveDrawModalState({
    showingActiveTable: true,
    activeTable: makeTable({ drawOfferBy: 'b' }),
    activeRole: 'spectator',
    playerColor: null,
    drawDeclinedNotice: null,
  });
  assert.equal(spectatorView, null);
});

test('detectPvpDrawDeclined triggers only when our pending offer is explicitly declined without a move', () => {
  const prevOffered = makeTable({ drawOfferBy: 'w' });
  const nextDeclined = makeTable({ drawOfferBy: null });
  assert.equal(detectPvpDrawDeclined(prevOffered, nextDeclined, 'w'), 'BlackPlayer');

  // If game ended (draw_agreement), do NOT show declined notice
  const nextAccepted = makeTable({ drawOfferBy: null, status: 'draw_agreement' });
  assert.equal(detectPvpDrawDeclined(prevOffered, nextAccepted, 'w'), null);
});

test('computeOptimisticMovePreview returns next FEN for legal move and null for illegal move', () => {
  const preview = computeOptimisticMovePreview('tbl-1', INITIAL_FEN, 'e2e4');
  assert.ok(preview);
  assert.equal(preview.tableId, 'tbl-1');
  assert.equal(preview.baseFen, INITIAL_FEN);
  assert.deepEqual(preview.lastMove, { from: 'e2', to: 'e4' });
  assert.match(preview.fen, /4P3/);

  const illegal = computeOptimisticMovePreview('tbl-1', INITIAL_FEN, 'e2e5');
  assert.equal(illegal, null);
});
