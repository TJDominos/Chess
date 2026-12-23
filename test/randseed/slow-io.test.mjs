import {
  buildGuardedActionToken,
  CHESS_SEAT_STATS_COLLECTION,
  ChessPlatformDataStore,
  createRandseedChessGameServer,
  toSeatStatsKey,
} from '../../build/quality-exports.mjs';
import { createFakePlatformData } from './fakePlatformData.mjs';

function makeStore(fake) {
  return new ChessPlatformDataStore({
    fetch: fake.fetch,
    vhostMap: { 'platform.data': 'http://platform.data.test' },
  });
}

export default async function slowIoScenario({ assert }) {
  const keyAlice = toSeatStatsKey('slow-alice');
  const fake = createFakePlatformData({
    [CHESS_SEAT_STATS_COLLECTION]: {
      [keyAlice]: {
        collection: CHESS_SEAT_STATS_COLLECTION,
        id: keyAlice,
        revision: 1,
        deleted: false,
        value: {
          seatKey: keyAlice,
          elo: 1410,
          peakElo: 1410,
          seasonScore: 150,
          wins: 5,
          draws: 0,
          losses: 1,
          ratedGames: 6,
          currentStreak: 3,
          bestStreak: 3,
          lastMatchId: 'old-m1',
          updatedAtMs: 1_760_000_000_000,
        },
      },
    },
  });

  const server = createRandseedChessGameServer(makeStore(fake));
  const initRes = await server.init({
    matchId: 'slow-io-match-1',
    players: ['slow-alice', 'slow-bob'],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true },
  });

  // 1. Defer Alice's first join read; onPlayerJoin & gameplay tick MUST progress immediately
  const releaseSlowRead1 = fake.deferNextRead(CHESS_SEAT_STATS_COLLECTION, keyAlice);
  const join1 = server.onPlayerJoin('slow-alice', initRes.state, ['slow-alice', 'slow-bob']);
  assert.ok('slow-alice' in join1.playerViews);

  const moveGuard = buildGuardedActionToken({ type: 'move', uci: 'e2e4' }, join1.state, 'slow-alice');
  const tickWhilePending = server.tick(
    {
      tick: 1,
      elapsedSeconds: 0.5,
      serverTimeMs: 1_760_020_000_000,
      inputs: [
        {
          playerId: 'slow-alice',
          actionId: 'm-e4',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: moveGuard },
        },
      ],
    },
    join1.state,
    ['slow-alice', 'slow-bob']
  );
  assert.equal(tickWhilePending.actionResults?.[0]?.status, 'applied');
  assert.equal(tickWhilePending.state.turn, 'b');

  // 2. Alice leaves while read #1 is still pending -> fail-closed private view omits departed Alice
  const leave1 = server.onPlayerLeave('slow-alice', tickWhilePending.state, ['slow-bob']);
  assert.equal('slow-alice' in leave1.playerViews, false);
  assert.ok('slow-bob' in leave1.playerViews);

  // Update Alice's cloud record before she rejoins, then rejoin with an immediate fast read #2
  fake.setRecord(CHESS_SEAT_STATS_COLLECTION, keyAlice, {
    collection: CHESS_SEAT_STATS_COLLECTION,
    id: keyAlice,
    revision: 2,
    deleted: false,
    value: {
      seatKey: keyAlice,
      elo: 1525,
      peakElo: 1525,
      seasonScore: 310,
      wins: 9,
      draws: 0,
      losses: 1,
      ratedGames: 10,
      currentStreak: 7,
      bestStreak: 7,
      lastMatchId: 'newer-m2',
      updatedAtMs: 1_760_020_005_000,
    },
  });

  const join2 = server.onPlayerJoin('slow-alice', leave1.state, ['slow-alice', 'slow-bob']);
  // Allow fast read #2 to resolve while stale read #1 is still blocked
  await new Promise((resolve) => setTimeout(resolve, 15));

  const tickAfterFastRead = server.tick(
    { tick: 2, elapsedSeconds: 1.0, serverTimeMs: 1_760_020_001_000, inputs: [] },
    join2.state,
    ['slow-alice', 'slow-bob']
  );
  assert.equal(tickAfterFastRead.state.seats.w.elo, 1525);
  assert.equal(tickAfterFastRead.state.seatStats['slow-alice']?.elo, 1525);

  // 3. Now release stale read #1 (from departed membership before rejoin): MUST be discarded!
  releaseSlowRead1();
  await server.flushBackgroundJobs();

  const tickAfterStaleRead = server.tick(
    { tick: 3, elapsedSeconds: 1.5, serverTimeMs: 1_760_020_001_500, inputs: [] },
    tickAfterFastRead.state,
    ['slow-alice', 'slow-bob']
  );
  assert.equal(tickAfterStaleRead.state.seats.w.elo, 1525);
  assert.equal(tickAfterStaleRead.state.seatStats['slow-alice']?.elo, 1525);
  assert.equal(tickAfterStaleRead.playerViews['slow-alice'].viewerStats.elo, 1525);
}
