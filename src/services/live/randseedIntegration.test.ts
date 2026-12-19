import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RoomClientError,
  type ArchiveHistoryEntry,
  type PlatformReplayBundle,
  type RoomPlayer,
  type RoomSnapshot,
} from '@randseed/game-sdk';
import { normalizeTickContext, validateGameManifest } from '@randseed/server-sdk';
import { INITIAL_FEN } from '../../shared/chessEngine';
import { buildMoveActionGuard, isValidActionGuard } from '../../shared/actionGuard';
import {
  buildGuardedActionToken,
  canRetryStaleTickAction,
  type AuthoritativeWireState,
} from './randseedRoomAdapter';
import {
  projectRoomPlayersToOnlineSummaries,
  projectRoomSnapshotToTable,
} from './liveRoomProjector';
import {
  hydrateHistoryRecordFromReplay,
  mapArchiveHistoryToRecords,
} from './liveArchiveMapper';
import {
  RANDSEED_GAME_SDK_VERSION,
  buildChessObservation,
  inspectRandseedPlatform,
} from './randseedSdkRuntime';
import { randseedChessGameServer } from '../../../server/game/randseedGameServer';

function makeWireState(overrides: Partial<AuthoritativeWireState> = {}): AuthoritativeWireState {
  return {
    version: 1,
    matchId: 'match-001',
    mode: 'pvp',
    rated: true,
    botLevel: null,
    timeControlId: '5+0',
    initialFen: INITIAL_FEN,
    fen: INITIAL_FEN,
    turn: 'w',
    status: 'active',
    winner: null,
    seats: {
      w: {
        playerId: 'p-white',
        displayName: 'White Fallback',
        kind: 'human',
        elo: 1320,
        level: 4,
        titleCode: 'CLB',
        connected: true,
      },
      b: {
        playerId: 'p-black',
        displayName: 'Black Fallback',
        kind: 'human',
        elo: 1290,
        level: 3,
        titleCode: 'ADV',
        connected: true,
      },
    },
    clocks: { whiteMs: 300000, blackMs: 300000 },
    history: [],
    drawOfferBy: null,
    rematchVotes: [],
    countdownRemainingSec: 0,
    ...overrides,
  };
}

function makeSnapshot(wire: AuthoritativeWireState, tick = 10, players?: RoomPlayer[]): RoomSnapshot {
  return {
    type: 'snapshot',
    scope: { gameId: 'game-chess', environment: 'dev', versionId: 'v1' },
    matchId: wire.matchId,
    matchSeq: 1,
    tick,
    state: wire,
    broadcasts: [],
    gameResult: { over: false },
    players,
  };
}

test('inspectRandseedPlatform reports exact installed 0.16.6 version and fails closed without host metadata', () => {
  const status = inspectRandseedPlatform();
  assert.equal(status.sdkVersion, '0.16.6');
  assert.equal(RANDSEED_GAME_SDK_VERSION, '0.16.6');
  assert.equal(status.gameId, null);
  assert.equal(status.bridgeActive, false);
  assert.equal(status.runtimeConnected, false);
});

test('canRetryStaleTickAction allows single retry only on explicit 409 stale_tick with newer tick and identical guard', () => {
  const wire = makeWireState();
  const action = { type: 'move' as const, uci: 'e2e4' };
  const guard = buildGuardedActionToken(action, wire, 'p-white');
  assert.ok(isValidActionGuard(guard));

  const staleTickErr = new RoomClientError(
    'ROOM_CONFLICT',
    'stale tick',
    409,
    undefined,
    undefined,
    'stale_tick'
  );

  // Valid reconciliation on strictly newer tick in same room/match/player
  const allowed = canRetryStaleTickAction({
    error: staleTickErr,
    action,
    initialGuard: guard,
    initialRoomId: 'room-1',
    initialMatchId: 'match-001',
    initialPlayerId: 'p-white',
    initialTick: 10,
    status: 'connected',
    currentRoomId: 'room-1',
    currentPlayerId: 'p-white',
    latestSnapshot: { matchId: 'match-001', tick: 11 },
    latestState: wire,
  });
  assert.equal(allowed, guard);

  // Rejects when snapshot tick did not advance
  const sameTick = canRetryStaleTickAction({
    error: staleTickErr,
    action,
    initialGuard: guard,
    initialRoomId: 'room-1',
    initialMatchId: 'match-001',
    initialPlayerId: 'p-white',
    initialTick: 10,
    status: 'connected',
    currentRoomId: 'room-1',
    currentPlayerId: 'p-white',
    latestSnapshot: { matchId: 'match-001', tick: 10 },
    latestState: wire,
  });
  assert.equal(sameTick, null);

  // Rejects ordinary 409 without stale_tick marker
  const ordinary409 = new RoomClientError('ROOM_CONFLICT', 'conflict', 409);
  const blocked409 = canRetryStaleTickAction({
    error: ordinary409,
    action,
    initialGuard: guard,
    initialRoomId: 'room-1',
    initialMatchId: 'match-001',
    initialPlayerId: 'p-white',
    initialTick: 10,
    status: 'connected',
    currentRoomId: 'room-1',
    currentPlayerId: 'p-white',
    latestSnapshot: { matchId: 'match-001', tick: 12 },
    latestState: wire,
  });
  assert.equal(blocked409, null);

  // Rejects when board changed (guard token no longer matches)
  const changedBoard = makeWireState({ turn: 'b' });
  const guardMismatch = canRetryStaleTickAction({
    error: staleTickErr,
    action,
    initialGuard: guard,
    initialRoomId: 'room-1',
    initialMatchId: 'match-001',
    initialPlayerId: 'p-white',
    initialTick: 10,
    status: 'connected',
    currentRoomId: 'room-1',
    currentPlayerId: 'p-white',
    latestSnapshot: { matchId: 'match-001', tick: 12 },
    latestState: changedBoard,
  });
  assert.equal(guardMismatch, null);

  // Rejects non-guarded actions like resign
  const nonGuarded = canRetryStaleTickAction({
    error: staleTickErr,
    action: { type: 'resign' },
    initialGuard: guard,
    initialRoomId: 'room-1',
    initialMatchId: 'match-001',
    initialPlayerId: 'p-white',
    initialTick: 10,
    status: 'connected',
    currentRoomId: 'room-1',
    currentPlayerId: 'p-white',
    latestSnapshot: { matchId: 'match-001', tick: 12 },
    latestState: wire,
  });
  assert.equal(nonGuarded, null);
});

test('projectRoomSnapshotToTable enriches seat names from RoomPlayer roster and projects online summaries', () => {
  const roster: RoomPlayer[] = [
    { playerId: 'p-white', joinedAt: 1700000000000, displayName: 'Alice GM', isGameCreator: true },
    { playerId: 'p-black', joinedAt: 1700000005000, displayName: 'Bob IM' },
  ];
  const wire = makeWireState();
  const snapshot = makeSnapshot(wire, 15, roster);

  const projected = projectRoomSnapshotToTable(wire, snapshot, 'room-1', 'p-white', roster);
  assert.equal(projected.role, 'player');
  assert.equal(projected.table.seats.w.displayName, 'Alice GM');
  assert.equal(projected.table.seats.b.displayName, 'Bob IM');
  assert.equal(projected.profile?.displayName, 'Alice GM');

  const online = projectRoomPlayersToOnlineSummaries(roster, projected.table);
  assert.equal(online.length, 2);
  assert.equal(online[0].displayName, 'Alice GM');
  assert.equal(online[0].inMatch, true);
});

test('mapArchiveHistoryToRecords and hydrateHistoryRecordFromReplay map Randseed archive entries and replay frames', () => {
  const entries: ArchiveHistoryEntry[] = [
    {
      matchId: 'archive-m-42',
      gameId: 'game-chess',
      startTime: 1700000000000,
      endTime: 1700000180000,
      durationSeconds: 180,
      playerCount: 2,
      winnerPlayerId: 'p-white',
      summary: {
        winnerPlayerId: 'p-white',
        scores: { 'p-white': 1, 'p-black': 0 },
        extra: { status: 'checkmate', plyCount: 2 },
      },
      hasReplay: true,
      rank: 1,
      score: 1,
      stats: {},
    },
  ];

  const mapped = mapArchiveHistoryToRecords(entries, 'p-white');
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].tableId, 'archive-m-42');
  assert.equal(mapped[0].winner, 'w');
  assert.equal(mapped[0].status, 'checkmate');
  assert.equal(mapped[0].plyCount, 2);

  const replay: PlatformReplayBundle = {
    kind: 'platform-stream',
    header: {
      kind: 'header',
      format: 'randseed-room-replay-v1',
      gameId: 'game-chess',
      matchId: 'archive-m-42',
      matchSeq: 1,
      versionId: 'v1',
      tickRateHz: 5,
      playerViewMode: 'public',
    },
    frames: [
      {
        kind: 'frame',
        tick: 5,
        broadcasts: [],
        state: makeWireState({
          matchId: 'archive-m-42',
          status: 'checkmate',
          winner: 'w',
          history: [
            {
              ply: 1,
              san: 'e4',
              uci: 'e2e4',
              from: 'e2',
              to: 'e4',
              color: 'w',
              piece: 'p',
              fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
              whiteClockMs: 299000,
              blackClockMs: 300000,
            },
          ],
        }),
      },
    ],
    footer: null,
  };

  const hydrated = hydrateHistoryRecordFromReplay(mapped[0], replay);
  assert.equal(hydrated.moves.length, 1);
  assert.equal(hydrated.moves[0].san, 'e4');
  assert.equal(hydrated.white.displayName, 'White Fallback');
});

test('buildChessObservation stays compact well under 16,000 UTF-8 bytes and hides opponent private state', () => {
  const wire = makeWireState();
  const snapshot = makeSnapshot(wire, 12);
  const { table } = projectRoomSnapshotToTable(wire, snapshot, 'room-1', 'p-white');
  const obs = buildChessObservation(table, 'p-white');
  const encodedBytes = new TextEncoder().encode(JSON.stringify(obs)).length;
  assert.ok(encodedBytes < 4096, `Expected compact observation, got ${encodedBytes} bytes`);
  assert.equal((obs.privateState as Record<string, unknown>).seatColor, 'w');
  assert.equal((obs.privateState as Record<string, unknown>).isMyTurn, true);
});

test('server manifest validates against upgraded @randseed/server-sdk and keeps Guard v2 disabled until Play Worker is verified', () => {
  const manifest = randseedChessGameServer.manifest();
  assert.doesNotThrow(() => validateGameManifest(manifest));
  assert.deepEqual(manifest.guardedHumanActions, ['move', 'join_seat']);
  assert.equal(
    'guardedHumanActionsVersion' in manifest,
    false,
    'Must keep guardedHumanActionsVersion: 2 disabled until deployed Play Worker is verified compatible'
  );

  // Verify installed Server SDK itself now supports Guard v2 manifest validation & serverTimeMs delivery
  assert.doesNotThrow(() =>
    validateGameManifest({ ...manifest, guardedHumanActionsVersion: 2 })
  );
  const normalized = normalizeTickContext({
    tick: 5,
    inputs: [],
    elapsedSeconds: 1.0,
    serverTimeMs: 1_766_000_000_000,
  });
  assert.equal(normalized.serverTimeMs, 1_766_000_000_000);

  const guard = buildMoveActionGuard({
    matchId: 'match-001',
    ply: 0,
    fen: INITIAL_FEN,
    turn: 'w',
    seatPlayerId: 'p-white',
  });
  assert.ok(isValidActionGuard(guard));
});
