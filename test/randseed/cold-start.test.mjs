import {
  CHESS_MATCH_RECORDS_COLLECTION,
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

export default async function coldStartScenario({ assert }) {
  const seatKeyA = toSeatStatsKey('cold-alice');
  const fake = createFakePlatformData({
    [CHESS_SEAT_STATS_COLLECTION]: {
      [seatKeyA]: {
        collection: CHESS_SEAT_STATS_COLLECTION,
        id: seatKeyA,
        revision: 4,
        deleted: false,
        value: {
          seatKey: seatKeyA,
          elo: 1340,
          peakElo: 1380,
          seasonScore: 220,
          wins: 7,
          draws: 1,
          losses: 2,
          ratedGames: 10,
          currentStreak: 2,
          bestStreak: 4,
          lastMatchId: 'prev-match-9',
          updatedAtMs: 1_760_000_000_000,
        },
      },
    },
  });

  // 1. Hydrate read failure must surface error status (never fabricate a fresh baseline record)
  fake.setFailNextReads(1);
  const failServer = createRandseedChessGameServer(makeStore(fake));
  const failedInit = await failServer.init({
    matchId: 'cold-err-1',
    players: ['cold-alice', 'cold-bob'],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true },
  });
  assert.equal(failedInit.state.persistence.status, 'error');
  assert.equal(fake.getCounts().writes, 0);

  // 2. Repeated cold restarts + joins + idle ticks must cause 0 writes and 0 Elo drift
  fake.resetCounts();
  let state;
  for (let restart = 0; restart < 3; restart++) {
    const server = createRandseedChessGameServer(makeStore(fake));
    const initRes = await server.init({
      matchId: 'cold-stable-1',
      players: ['cold-alice', 'cold-bob'],
      options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true },
    });
    state = initRes.state;
    const joined = server.onPlayerJoin('cold-alice', state, ['cold-alice', 'cold-bob']);
    await server.flushBackgroundJobs();
    const idleTick = server.tick(
      { tick: restart + 1, elapsedSeconds: 0.2, serverTimeMs: 1_760_001_000_000 + restart * 200, inputs: [] },
      joined.state,
      ['cold-alice', 'cold-bob']
    );
    state = idleTick.state;
    assert.equal(state.seats.w.elo, 1340);
  }
  assert.equal(fake.getCounts().writes, 0);

  // 3. Failed final settlement write + server restart recovery + idempotence by matchId
  const server1 = createRandseedChessGameServer(makeStore(fake));
  const matchInit = await server1.init({
    matchId: 'cold-settle-recover-1',
    players: ['cold-alice', 'cold-bob'],
    options: { mode: 'pvp', sidePreference: 'white', skipCountdown: true },
  });

  // Inject failure on the terminal match record write
  fake.setFailNextWrites(1);
  const resignTick = server1.tick(
    {
      tick: 1,
      elapsedSeconds: 1.0,
      serverTimeMs: 1_760_002_000_000,
      inputs: [{ playerId: 'cold-bob', actionId: 'act-resign-1', data: { type: 'resign' } }],
    },
    matchInit.state,
    ['cold-alice', 'cold-bob']
  );
  assert.equal(resignTick.state.status, 'resigned');
  assert.equal(resignTick.state.winner, 'w');
  assert.equal(resignTick.resultUnits?.length, 1);
  await server1.flushBackgroundJobs();

  // Drain failed settlement outcome into checkpoint state
  const afterFailDrain = server1.tick(
    { tick: 2, elapsedSeconds: 1.2, serverTimeMs: 1_760_002_200, inputs: [] },
    resignTick.state,
    ['cold-alice', 'cold-bob']
  );
  assert.equal(afterFailDrain.state.persistence.durableSaved, false);
  assert.equal(fake.getRecord(CHESS_MATCH_RECORDS_COLLECTION, 'cold-settle-recover-1'), null);

  // Cold restart onto a brand-new server instance with CAS 409 conflict on first put
  fake.setConflictNextPut(true);
  const restartedServer = createRandseedChessGameServer(makeStore(fake));
  const recoveredJoin = restartedServer.onPlayerJoin('cold-alice', afterFailDrain.state, [
    'cold-alice',
    'cold-bob',
  ]);
  await restartedServer.flushBackgroundJobs();

  const savedMatch = fake.getRecord(CHESS_MATCH_RECORDS_COLLECTION, 'cold-settle-recover-1');
  const settledAlice = fake.getRecord(CHESS_SEAT_STATS_COLLECTION, seatKeyA);
  assert.ok(savedMatch !== null);
  assert.equal(settledAlice?.value.wins, 8);
  assert.equal(settledAlice?.value.lastMatchId, 'cold-settle-recover-1');
  assert.ok(settledAlice.value.elo > 1340);

  // Second restart attempting recovery for the same matchId must NOT double-credit Alice
  const eloAfterFirstSettle = settledAlice.value.elo;
  const server3 = createRandseedChessGameServer(makeStore(fake));
  server3.onPlayerJoin('cold-alice', recoveredJoin.state, ['cold-alice', 'cold-bob']);
  await server3.flushBackgroundJobs();

  const settledAliceAgain = fake.getRecord(CHESS_SEAT_STATS_COLLECTION, seatKeyA);
  assert.equal(settledAliceAgain?.value.wins, 8);
  assert.equal(settledAliceAgain?.value.elo, eloAfterFirstSettle);
}
