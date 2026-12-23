import {
  buildGuardedActionToken,
  CHESS_MATCH_RECORDS_COLLECTION,
  CHESS_SEAT_STATS_COLLECTION,
  ChessPlatformDataStore,
  createRandseedChessGameServer,
  LiveChessBackendClient,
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
  const resignGuard = buildGuardedActionToken({ type: 'resign' }, matchInit.state, 'cold-bob');
  const resignTick = server1.tick(
    {
      tick: 1,
      elapsedSeconds: 1.0,
      serverTimeMs: 1_760_002_000_000,
      inputs: [
        {
          playerId: 'cold-bob',
          actionId: 'act-resign-1',
          data: { type: 'resign', action: 'resign', actionGuard: resignGuard },
        },
      ],
    },
    matchInit.state,
    ['cold-alice', 'cold-bob']
  );
  assert.equal(resignTick.state.status, 'resigned');
  assert.equal(resignTick.state.winner, 'w');
  assert.equal(resignTick.resultUnits?.length, 1);
  assert.deepEqual(
    resignTick.resultUnits[0].participants.map((p) => p.playerId).sort(),
    ['cold-alice', 'cold-bob']
  );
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

  // 4. Synthetic Bot win must NOT leak Bot playerId into resultUnits.participants
  const botServer = createRandseedChessGameServer(makeStore(fake));
  const botInit = await botServer.init({
    matchId: 'cold-bot-win-1',
    players: ['cold-alice'],
    options: { mode: 'bot', botLevel: 'club', sidePreference: 'white', skipCountdown: true },
  });
  const botResignGuard = buildGuardedActionToken({ type: 'resign' }, botInit.state, 'cold-alice');
  const botWinTick = botServer.tick(
    {
      tick: 1,
      elapsedSeconds: 0.6,
      serverTimeMs: 1_760_003_000_000,
      inputs: [
        {
          playerId: 'cold-alice',
          actionId: 'act-bot-win-resign',
          data: { type: 'resign', action: 'resign', actionGuard: botResignGuard },
        },
      ],
    },
    botInit.state,
    ['cold-alice']
  );
  assert.equal(botWinTick.state.winner, 'b');
  assert.equal(botWinTick.state.seats.b.kind, 'bot');
  assert.equal(botWinTick.resultUnits?.length, 1);
  assert.deepEqual(
    botWinTick.resultUnits[0].participants.map((p) => p.playerId),
    ['cold-alice']
  );
  assert.equal(botWinTick.resultUnits[0].participants[0].outcome, 'loss');

  // 5. Archive history readback: distinct empty success vs explicit error + bounded retry -> committed match visible
  let readAttempt = 0;
  const notices = [];
  const historyClient = new LiveChessBackendClient(
    {
      onStateChange: () => {},
      onNotice: (msg) => notices.push(msg),
    },
    {
      async archiveHistoryLoader() {
        readAttempt += 1;
        if (readAttempt === 1) {
          return { items: [], total: 0, hasMore: false };
        }
        if (readAttempt === 2) {
          throw new Error('ARCHIVE_503');
        }
        return {
          items: [
            {
              matchId: 'cold-settle-recover-1',
              gameId: 'chess-pro',
              startTime: 1_760_001_900_000,
              endTime: 1_760_002_000_000,
              durationSeconds: 100,
              playerCount: 2,
              winnerPlayerId: 'cold-alice',
              summary: {
                winnerPlayerId: 'cold-alice',
                scores: { 'cold-alice': 1, 'cold-bob': 0 },
                extra: { status: 'resigned', plyCount: 0 },
              },
              hasReplay: true,
              rank: 1,
              score: 1,
              stats: {},
            },
          ],
          total: 1,
          hasMore: false,
        };
      },
    }
  );

  // Attempt 1: legitimate empty Archive page -> historyStatus === 'ready', historyError === null
  historyClient.requestHistory(20);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(historyClient.getState().historyStatus, 'ready');
  assert.equal(historyClient.getState().historyError, null);
  assert.equal(historyClient.getState().history.length, 0);

  // Attempt 2: Archive read rejection -> explicit error state, zero fabricated records
  historyClient.requestHistory(20);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(historyClient.getState().historyStatus, 'error');
  assert.ok(String(historyClient.getState().historyError).includes('ARCHIVE_503'));
  assert.equal(historyClient.getState().history.length, 0);
  assert.ok(notices.some((m) => m.includes('ARCHIVE_503')));

  // Attempt 3: bounded manual retry succeeds and reveals committed match
  historyClient.requestHistory(20);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(historyClient.getState().historyStatus, 'ready');
  assert.equal(historyClient.getState().historyError, null);
  assert.equal(historyClient.getState().history.length, 1);
  assert.equal(historyClient.getState().history[0].tableId, 'cold-settle-recover-1');
  historyClient.dispose();
}
