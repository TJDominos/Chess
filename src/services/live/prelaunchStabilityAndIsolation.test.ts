import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMatchControlActionGuard, buildMoveActionGuard } from '../../shared/actionGuard';
import { toSeatStatsKey } from '../../shared/seatKey';
import {
  ChessPlatformDataStore,
  type ChessSeatStatsDoc,
} from '../../../server/game/chessDataStore';
import { createRandseedChessGameServer } from '../../../server/game/randseedGameServer';
import { createFakePlatformDataHarness } from './testPlatformDataHarness';

function makeSeedDoc(playerId: string, elo: number, wins: number, losses: number): ChessSeatStatsDoc {
  return {
    seatKey: toSeatStatsKey(playerId),
    elo,
    peakElo: elo,
    seasonScore: wins * 40,
    wins,
    draws: 0,
    losses,
    ratedGames: wins + losses,
    currentStreak: 0,
    bestStreak: 2,
    lastMatchId: 'seed-match-0',
    updatedAtMs: 1_750_000_000_000,
  };
}

/**
 * Pre-Launch Suite 1: Cold Restart & Snapshot Stability
 */
test('Suite 1: cold restart + repeated hydrate/rejoin/tick causes 0 drift and 0 writes before real settlement', async () => {
  const aliceId = 'cold-alice';
  const bobId = 'cold-bob';
  const harness = createFakePlatformDataHarness([
    makeSeedDoc(aliceId, 1340, 8, 3),
    makeSeedDoc(bobId, 1280, 6, 5),
  ]);

  const makeFreshServer = () =>
    createRandseedChessGameServer(
      new ChessPlatformDataStore({
        fetch: harness.fetch,
        vhostMap: { 'platform.data': 'http://platform.data.test' },
      })
    );

  let lastState = null;
  for (let cycle = 0; cycle < 3; cycle++) {
    const server = makeFreshServer();
    server.resetInMemoryCaches();

    const init = await server.init({
      matchId: `cold-match-${cycle}`,
      players: [aliceId, bobId],
      options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true, rated: true },
    });

    const left = server.onPlayerLeave(aliceId, init.state, [bobId]);
    const rejoined = server.onPlayerJoin(aliceId, left.state, [aliceId, bobId]);
    await server.flushBackgroundJobs();

    let state = rejoined.state;
    for (let t = 1; t <= 4; t++) {
      const tickRes = await server.tick(
        {
          tick: t,
          elapsedSeconds: t * 0.2,
          serverTimeMs: 1_750_000_101_000 + t * 200,
          inputs: [],
        },
        state,
        [aliceId, bobId]
      );
      state = tickRes.state;
    }
    lastState = state;
  }

  assert.equal(harness.stats.mutateCalls, 0, 'Cold restarts & idle ticks must produce 0 cloud writes');
  assert.equal(harness.getSeatDoc(toSeatStatsKey(aliceId))?.elo, 1340);
  assert.equal(harness.getSeatDoc(toSeatStatsKey(bobId))?.elo, 1280);
  assert.ok(lastState);

  const liveServer = makeFreshServer();
  const liveInit = await liveServer.init({
    matchId: 'cold-match-real-win',
    players: [aliceId, bobId],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true, rated: true },
  });
  const m1Guard = buildMoveActionGuard({
    matchId: liveInit.state.matchId,
    ply: liveInit.state.history.length,
    fen: liveInit.state.fen,
    turn: liveInit.state.turn,
    seatPlayerId: aliceId,
  });
  const afterMove = await liveServer.tick(
    {
      tick: 1,
      elapsedSeconds: 0.5,
      serverTimeMs: 1_750_000_200_000,
      inputs: [
        {
          playerId: aliceId,
          actionId: 'm1',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: m1Guard },
        },
      ],
    },
    liveInit.state,
    [aliceId, bobId]
  );
  const r1Guard = buildMatchControlActionGuard({
    matchId: afterMove.state.matchId,
    action: 'resign',
    ply: afterMove.state.history.length,
    status: afterMove.state.status,
    drawOfferBy: afterMove.state.drawOfferBy,
    seatPlayerId: bobId,
  });
  const afterResign = await liveServer.tick(
    {
      tick: 2,
      elapsedSeconds: 1.0,
      serverTimeMs: 1_750_000_205_000,
      inputs: [
        {
          playerId: bobId,
          actionId: 'r1',
          data: { type: 'resign', action: 'resign', actionGuard: r1Guard },
        },
      ],
    },
    afterMove.state,
    [aliceId, bobId]
  );

  await liveServer.flushBackgroundJobs();
  const afterDeliver = await liveServer.tick(
    {
      tick: 3,
      elapsedSeconds: 1.2,
      serverTimeMs: 1_750_000_206_000,
      inputs: [],
    },
    afterResign.state,
    [aliceId, bobId]
  );

  assert.equal(afterDeliver.state.persistence.durableSaved, true);
  const aliceSaved = harness.getSeatDoc(toSeatStatsKey(aliceId));
  const bobSaved = harness.getSeatDoc(toSeatStatsKey(bobId));
  assert.ok(aliceSaved && aliceSaved.elo > 1340 && aliceSaved.wins === 9);
  assert.ok(bobSaved && bobSaved.elo < 1280 && bobSaved.losses === 6);

  const writesBeforeExtraTicks = harness.stats.mutateCalls;
  await liveServer.tick(
    {
      tick: 4,
      elapsedSeconds: 1.4,
      serverTimeMs: 1_750_000_207_000,
      inputs: [],
    },
    afterDeliver.state,
    [aliceId, bobId]
  );
  await liveServer.flushBackgroundJobs();
  assert.equal(harness.stats.mutateCalls, writesBeforeExtraTicks, 'Settlement must be idempotent');
});

/**
 * Pre-Launch Suite 2: Cross-Room Isolation & Mid-Match Reconnect
 */
test('Suite 2: cross-room isolation prevents stale overwrites and mid-match reconnect preserves state & refreshes stats', async () => {
  const aliceId = 'xroom-alice';
  const bobId = 'xroom-bob';
  const carolId = 'xroom-carol';
  const harness = createFakePlatformDataHarness([
    makeSeedDoc(aliceId, 1200, 4, 4),
    makeSeedDoc(bobId, 1200, 4, 4),
    makeSeedDoc(carolId, 1250, 7, 3),
  ]);

  const sharedStore = new ChessPlatformDataStore({
    fetch: harness.fetch,
    vhostMap: { 'platform.data': 'http://platform.data.test' },
  });

  const roomA = createRandseedChessGameServer(sharedStore);
  const roomB = createRandseedChessGameServer(sharedStore);

  const initA = await roomA.init({
    matchId: 'room-A-match',
    players: [aliceId, bobId],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true, rated: true },
  });
  const moveAGuard = buildMoveActionGuard({
    matchId: initA.state.matchId,
    ply: initA.state.history.length,
    fen: initA.state.fen,
    turn: initA.state.turn,
    seatPlayerId: aliceId,
  });
  const moveA = await roomA.tick(
    {
      tick: 1,
      elapsedSeconds: 0.4,
      serverTimeMs: 1_750_001_000_000,
      inputs: [
        {
          playerId: aliceId,
          actionId: 'a-m1',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: moveAGuard },
        },
      ],
    },
    initA.state,
    [aliceId, bobId]
  );
  const fenBeforeDisconnect = moveA.state.fen;
  const whiteClockBeforeDisconnect = moveA.state.clocks.whiteMs;

  const leftA = roomA.onPlayerLeave(aliceId, moveA.state, [bobId]);
  assert.equal(leftA.state.seats.w.connected, false);
  assert.equal(leftA.state.seats.w.playerId, aliceId);
  assert.deepEqual(Object.keys(leftA.playerViews ?? {}), [bobId]);

  const initB = await roomB.init({
    matchId: 'room-B-match',
    players: [aliceId, carolId],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true, rated: true },
  });
  const rBGuard = buildMatchControlActionGuard({
    matchId: initB.state.matchId,
    action: 'resign',
    ply: initB.state.history.length,
    status: initB.state.status,
    drawOfferBy: initB.state.drawOfferBy,
    seatPlayerId: carolId,
  });
  const endB = await roomB.tick(
    {
      tick: 1,
      elapsedSeconds: 0.5,
      serverTimeMs: 1_750_001_005_000,
      inputs: [
        {
          playerId: carolId,
          actionId: 'b-r1',
          data: { type: 'resign', action: 'resign', actionGuard: rBGuard },
        },
      ],
    },
    initB.state,
    [aliceId, carolId]
  );
  await roomB.flushBackgroundJobs();
  const settledB = await roomB.tick(
    {
      tick: 2,
      elapsedSeconds: 0.8,
      serverTimeMs: 1_750_001_006_000,
      inputs: [],
    },
    endB.state,
    [aliceId, carolId]
  );
  assert.equal(settledB.state.persistence.durableSaved, true);

  const cloudAliceAfterB = harness.getSeatDoc(toSeatStatsKey(aliceId));
  assert.ok(cloudAliceAfterB && cloudAliceAfterB.elo > 1200 && cloudAliceAfterB.wins === 5);
  const mutateCountAfterB = harness.stats.mutateCalls;

  const tickAWhileAway = await roomA.tick(
    {
      tick: 2,
      elapsedSeconds: 1.0,
      serverTimeMs: 1_750_001_007_000,
      inputs: [],
    },
    leftA.state,
    [bobId]
  );
  await roomA.flushBackgroundJobs();
  assert.equal(
    harness.stats.mutateCalls,
    mutateCountAfterB,
    'Room A ticks must never overwrite Room B cloud records'
  );
  assert.equal(harness.getSeatDoc(toSeatStatsKey(aliceId))?.elo, cloudAliceAfterB.elo);

  const rejoinedA = roomA.onPlayerJoin(aliceId, tickAWhileAway.state, [aliceId, bobId]);
  assert.equal(rejoinedA.state.seats.w.connected, true);
  assert.equal(rejoinedA.state.fen, fenBeforeDisconnect);
  assert.equal(rejoinedA.state.clocks.whiteMs, whiteClockBeforeDisconnect);

  await roomA.flushBackgroundJobs();
  const refreshedA = await roomA.tick(
    {
      tick: 3,
      elapsedSeconds: 1.2,
      serverTimeMs: 1_750_001_009_000,
      inputs: [],
    },
    rejoinedA.state,
    [aliceId, bobId]
  );
  assert.equal(refreshedA.state.seats.w.elo, cloudAliceAfterB.elo);
  assert.equal(refreshedA.state.seatStats[aliceId]?.wins, 5);
});

/**
 * Pre-Launch Suite 3: Non-Blocking Async IO (500ms injected cloud latency)
 */
test('Suite 3: 500ms injected cloud IO latency keeps tick() and onPlayerJoin() non-blocking at millisecond latency', async () => {
  const aliceId = 'io-alice';
  const bobId = 'io-bob';
  const harness = createFakePlatformDataHarness(
    [makeSeedDoc(aliceId, 1500, 12, 4), makeSeedDoc(bobId, 1480, 10, 6)],
    0
  );
  const store = new ChessPlatformDataStore({
    fetch: harness.fetch,
    vhostMap: { 'platform.data': 'http://platform.data.test' },
  });
  const server = createRandseedChessGameServer(store);

  const initRes = await server.init({
    matchId: 'io-nonblock-match',
    players: [aliceId, bobId],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true, rated: true },
  });

  harness.setDelayMs(500);

  const tJoin0 = performance.now();
  const joinRes = server.onPlayerJoin('io-spectator', initRes.state, [
    aliceId,
    bobId,
    'io-spectator',
  ]);
  const joinElapsedMs = performance.now() - tJoin0;
  assert.ok(joinElapsedMs < 80, `onPlayerJoin blocked for ${joinElapsedMs.toFixed(1)}ms`);

  const tLb0 = performance.now();
  const lbTick = await server.tick(
    {
      tick: 1,
      elapsedSeconds: 0.2,
      serverTimeMs: 1_750_002_001_000,
      inputs: [
        {
          playerId: aliceId,
          actionId: 'io-lb-1',
          data: { type: 'request_leaderboard', sortBy: 'seasonScore' },
        },
      ],
    },
    joinRes.state,
    [aliceId, bobId, 'io-spectator']
  );
  const lbElapsedMs = performance.now() - tLb0;
  assert.ok(lbElapsedMs < 80, `request_leaderboard tick blocked for ${lbElapsedMs.toFixed(1)}ms`);

  const ioResignGuard = buildMatchControlActionGuard({
    matchId: lbTick.state.matchId,
    action: 'resign',
    ply: lbTick.state.history.length,
    status: lbTick.state.status,
    drawOfferBy: lbTick.state.drawOfferBy,
    seatPlayerId: bobId,
  });
  const tEnd0 = performance.now();
  const endTick = await server.tick(
    {
      tick: 2,
      elapsedSeconds: 0.4,
      serverTimeMs: 1_750_002_002_000,
      inputs: [
        {
          playerId: bobId,
          actionId: 'io-resign',
          data: { type: 'resign', action: 'resign', actionGuard: ioResignGuard },
        },
      ],
    },
    lbTick.state,
    [aliceId, bobId, 'io-spectator']
  );
  const endElapsedMs = performance.now() - tEnd0;
  assert.ok(endElapsedMs < 80, `settlement tick blocked for ${endElapsedMs.toFixed(1)}ms`);
  assert.equal(endTick.state.status, 'resigned');
  assert.equal(endTick.state.persistence.durableSaved, false, 'Durable save runs asynchronously off-tick');

  await server.flushBackgroundJobs();
  const deliverTick = await server.tick(
    {
      tick: 3,
      elapsedSeconds: 0.6,
      serverTimeMs: 1_750_002_003_000,
      inputs: [],
    },
    endTick.state,
    [aliceId, bobId, 'io-spectator']
  );
  assert.equal(deliverTick.state.persistence.durableSaved, true);
  assert.equal(deliverTick.state.seatStats[aliceId]?.wins, 13);
  assert.ok(deliverTick.state.viewRev > endTick.state.viewRev);
});
