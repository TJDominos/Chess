import test from 'node:test';
import assert from 'node:assert/strict';
import type { RoomPlayer, RoomSnapshot } from '@randseed/game-sdk';
import { buildMatchControlActionGuard } from '../../shared/actionGuard';
import { INITIAL_FEN } from '../../shared/chessEngine';
import { toSeatStatsKey } from '../../shared/seatKey';
import {
  ChessPlatformDataStore,
  type ChessSeatStatsDoc,
} from '../../../server/game/chessDataStore';
import { createRandseedChessGameServer } from '../../../server/game/randseedGameServer';
import {
  projectRoomPlayersToOnlineSummaries,
  projectRoomSnapshotToTable,
  projectServerLeaderboard,
} from './liveRoomProjector';
import type { AuthoritativeWireState } from './randseedRoomAdapter';
import { createFakePlatformDataHarness } from './testPlatformDataHarness';

test('server init hydrates durable seatStats and leaderboard, delivers non-blocking leaderboard & settlement on idle ticks, and emits fail-closed private views', async () => {
  const aliceId = 'player-alice-01';
  const bobId = 'player-bob-02';
  const carolId = 'player-carol-03';

  const seeded: ChessSeatStatsDoc[] = [
    {
      seatKey: toSeatStatsKey(carolId),
      elo: 1850,
      peakElo: 1880,
      seasonScore: 620,
      wins: 14,
      draws: 2,
      losses: 3,
      ratedGames: 19,
      currentStreak: 4,
      bestStreak: 6,
      lastMatchId: 'prev-m1',
      updatedAtMs: 1700000001000,
    },
    {
      seatKey: toSeatStatsKey(aliceId),
      elo: 1420,
      peakElo: 1450,
      seasonScore: 910,
      wins: 9,
      draws: 1,
      losses: 4,
      ratedGames: 14,
      currentStreak: 2,
      bestStreak: 5,
      lastMatchId: 'prev-m2',
      updatedAtMs: 1700000002000,
    },
  ];

  const harness = createFakePlatformDataHarness(seeded);
  const store = new ChessPlatformDataStore({
    fetch: harness.fetch,
    vhostMap: { 'platform.data': 'http://platform.data.test' },
  });
  const server = createRandseedChessGameServer(store);

  // 1. init() hydrates persisted seatStats & Elo-sorted leaderboard and returns fail-closed playerViews
  const initRes = await server.init({
    matchId: 'match-live-99',
    players: [aliceId, bobId],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true, rated: true },
  });

  assert.equal(initRes.state.seats.w.elo, 1420);
  assert.equal(initRes.state.seatStats[aliceId]?.wins, 9);
  assert.equal(initRes.state.seatStats[aliceId]?.seasonScore, 910);
  assert.equal(initRes.state.seatStats[bobId]?.elo, 800);
  assert.equal(initRes.state.leaderboard.length, 2);
  assert.equal(initRes.state.leaderboard[0].seatKey, toSeatStatsKey(carolId));
  assert.equal(initRes.state.leaderboard[1].seatKey, toSeatStatsKey(aliceId));
  assert.deepEqual(Object.keys(initRes.playerViews ?? {}).sort(), [aliceId, bobId].sort());

  const revAfterInit = initRes.state.viewRev;

  // 2. request_leaderboard schedules async background query without blocking tick()
  const sortTick = await server.tick(
    {
      tick: 1,
      elapsedSeconds: 0.2,
      serverTimeMs: 1700000050000,
      inputs: [
        {
          playerId: aliceId,
          actionId: 'act-lb-1',
          data: { type: 'request_leaderboard', sortBy: 'seasonScore' },
        },
      ],
    },
    initRes.state,
    [aliceId, bobId]
  );
  assert.equal(sortTick.state.leaderboardSortBy, 'seasonScore');
  assert.equal(sortTick.actionResults?.[0]?.status, 'applied');

  // Background finishes -> delivered cleanly on the next idle tick
  await server.flushBackgroundJobs();
  const afterSortDeliverTick = await server.tick(
    {
      tick: 2,
      elapsedSeconds: 0.4,
      serverTimeMs: 1700000051000,
      inputs: [],
    },
    sortTick.state,
    [aliceId, bobId]
  );
  assert.equal(afterSortDeliverTick.state.leaderboard[0].seatKey, toSeatStatsKey(aliceId));
  assert.ok(afterSortDeliverTick.state.viewRev > revAfterInit);

  // 3. Bob resigns -> tick finishes match non-blockingly and schedules async settlement
  const resignGuard = buildMatchControlActionGuard({
    matchId: afterSortDeliverTick.state.matchId,
    action: 'resign',
    ply: afterSortDeliverTick.state.history.length,
    status: afterSortDeliverTick.state.status,
    drawOfferBy: afterSortDeliverTick.state.drawOfferBy,
    seatPlayerId: bobId,
  });
  const endTick = await server.tick(
    {
      tick: 3,
      elapsedSeconds: 1.0,
      serverTimeMs: 1700000100000,
      inputs: [
        {
          playerId: bobId,
          actionId: 'act-resign-1',
          data: { type: 'resign', action: 'resign', actionGuard: resignGuard },
        },
      ],
    },
    afterSortDeliverTick.state,
    [aliceId, bobId]
  );

  assert.equal(endTick.state.status, 'resigned');
  assert.equal(endTick.state.winner, 'w');

  // Background durable settlement completes -> delivered on next idle tick
  await server.flushBackgroundJobs();
  const settledTick = await server.tick(
    {
      tick: 4,
      elapsedSeconds: 1.2,
      serverTimeMs: 1700000101000,
      inputs: [],
    },
    endTick.state,
    [aliceId, bobId]
  );

  assert.equal(settledTick.state.persistence.durableSaved, true);
  assert.equal(settledTick.state.seatStats[aliceId].wins, 10);
  assert.equal(settledTick.state.seatStats[bobId].losses, 1);
  assert.ok(settledTick.state.ratingSettlement && settledTick.state.ratingSettlement.length === 2);
  assert.equal(settledTick.state.leaderboard.length, 3);
  assert.deepEqual(Object.keys(settledTick.playerViews ?? {}).sort(), [aliceId, bobId].sort());

  // 4. Project private playerView snapshot into UI personal profile, online roster, & Ranks standings
  const roster: RoomPlayer[] = [
    { playerId: aliceId, joinedAt: 1700000000000, displayName: 'Alice GM' },
    { playerId: bobId, joinedAt: 1700000005000, displayName: 'Bob Club' },
  ];
  const aliceWire = settledTick.playerViews![aliceId] as unknown as AuthoritativeWireState;
  const snapshot: RoomSnapshot = {
    type: 'snapshot',
    scope: { gameId: 'game-chess', environment: 'dev', versionId: 'v1' },
    matchId: settledTick.state.matchId,
    matchSeq: 1,
    tick: 4,
    state: aliceWire,
    broadcasts: [],
    gameResult: { over: true },
    players: roster,
  };

  const projected = projectRoomSnapshotToTable(aliceWire, snapshot, 'room-99', aliceId, roster);
  assert.ok(projected.profile);
  assert.equal(projected.profile.displayName, 'Alice GM');
  assert.equal(projected.profile.wins, 10);
  assert.equal(projected.profile.draws, 1);
  assert.equal(projected.profile.losses, 4);
  assert.ok(projected.profile.seasonScore > 910);
  assert.ok(projected.table.ratingSettlement && projected.table.ratingSettlement.length === 2);

  assert.ok(projected.leaderboard);
  assert.equal(projected.leaderboard.length, 3);
  const aliceRow = projected.leaderboard.find((p) => p.playerId === aliceId);
  assert.ok(aliceRow, 'Current player row must map seatKey back to playerId so Ranks highlights You');
  assert.equal(aliceRow.displayName, 'Alice GM');
  assert.equal(aliceRow.wins, 10);

  const carolRow = projected.leaderboard.find((p) => p.elo === 1850);
  assert.ok(carolRow);
  assert.equal(carolRow.wins, 14);
  assert.ok(carolRow.displayName.startsWith('Player '));

  const online = projectRoomPlayersToOnlineSummaries(roster, projected.table, aliceWire.seatStats);
  assert.equal(online[0].wins, 10);
  assert.ok(online[0].winRate > 60);
});

test('projectServerLeaderboard returns empty array cleanly when server has no standings yet', () => {
  const empty = projectServerLeaderboard([], 'p-1', []);
  assert.deepEqual(empty, []);

  const wire: AuthoritativeWireState = {
    version: 1,
    matchId: 'm-empty',
    fen: INITIAL_FEN,
    turn: 'w',
    status: 'active',
    leaderboard: [],
  };
  const snapshot: RoomSnapshot = {
    type: 'snapshot',
    scope: { gameId: 'game-chess', environment: 'dev', versionId: 'v1' },
    matchId: 'm-empty',
    matchSeq: 1,
    tick: 1,
    state: wire,
    broadcasts: [],
    gameResult: { over: false },
  };
  const projected = projectRoomSnapshotToTable(wire, snapshot, 'room-1', 'p-1', []);
  assert.deepEqual(projected.leaderboard, []);
});
