import {
  ChessPlatformDataStore,
  createRandseedChessGameServer,
  INITIAL_FEN,
} from '../../build/quality-exports.mjs';
import { createFakePlatformData } from './fakePlatformData.mjs';

export default async function clockScenario({ assert }) {
  const fake = createFakePlatformData();
  const server = createRandseedChessGameServer(
    new ChessPlatformDataStore({
      fetch: fake.fetch,
      vhostMap: { 'platform.data': 'http://platform.data.test' },
    })
  );

  const initRes = await server.init({
    matchId: 'clock-scenario-1',
    players: ['clk-white', 'clk-black'],
    options: {
      mode: 'pvp',
      timeControlId: '1+0',
      sidePreference: 'white',
      skipCountdown: true,
    },
  });
  const roster = ['clk-white', 'clk-black'];
  const t0 = 1_760_030_000_000;

  // 1. Anchor sample at elapsed=1.0, serverTimeMs=t0 -> deducts 1000ms (60000 -> 59000)
  const tick1 = server.tick(
    { tick: 1, elapsedSeconds: 1.0, serverTimeMs: t0, inputs: [] },
    initRes.state,
    roster
  );
  assert.equal(tick1.state.clocks.whiteMs, 59_000);
  // Ordinary empty tick MUST update projected private playerViews clock (never stale!)
  assert.equal(tick1.playerViews['clk-white'].clocks.whiteMs, 59_000);

  // 2. Missing serverTimeMs sample at elapsed=2.0 -> deducts 1000ms once (59000 -> 58000)
  const tick2 = server.tick(
    { tick: 2, elapsedSeconds: 2.0, inputs: [] },
    tick1.state,
    roster
  );
  assert.equal(tick2.state.clocks.whiteMs, 58_000);
  assert.equal(tick2.playerViews['clk-white'].clocks.whiteMs, 58_000);

  // 3. Recovered serverTimeMs sample at elapsed=3.0, serverTimeMs=t0+2000
  // MUST deduct only 1000ms (58000 -> 57000), NEVER double-deducting tick 2's 1000ms!
  const tick3 = server.tick(
    { tick: 3, elapsedSeconds: 3.0, serverTimeMs: t0 + 2000, inputs: [] },
    tick2.state,
    roster
  );
  assert.equal(tick3.state.clocks.whiteMs, 57_000);
  assert.equal(tick3.playerViews['clk-white'].clocks.whiteMs, 57_000);

  // 4. Consecutive serverTimeMs sample resumes authoritative serverTimeMs delta (+2500ms -> 54500ms)
  const tick4 = server.tick(
    { tick: 4, elapsedSeconds: 4.0, serverTimeMs: t0 + 4500, inputs: [] },
    tick3.state,
    roster
  );
  assert.equal(tick4.state.clocks.whiteMs, 54_500);
  assert.equal(tick4.playerViews['clk-white'].clocks.whiteMs, 54_500);

  // 5. Missing serverTimeMs rejects clock-dependent move with zero mutation
  const rejectedNoClock = server.tick(
    {
      tick: 5,
      elapsedSeconds: 4.5,
      inputs: [{ playerId: 'clk-white', actionId: 'm-noclk', data: { type: 'move', uci: 'e2e4' } }],
    },
    tick4.state,
    roster
  );
  assert.equal(rejectedNoClock.actionResults?.[0]?.status, 'rejected');
  assert.equal(rejectedNoClock.actionResults?.[0]?.code, 'MISSING_SERVER_TIME');
  assert.equal(rejectedNoClock.state.fen, INITIAL_FEN);

  // 6. Timeout settles BEFORE action validation with atomic zero mutation on late move
  const timeoutTick = server.tick(
    {
      tick: 6,
      elapsedSeconds: 65.0,
      serverTimeMs: t0 + 65_000,
      inputs: [{ playerId: 'clk-white', actionId: 'm-late', data: { type: 'move', uci: 'e2e4' } }],
    },
    tick4.state,
    roster
  );
  assert.equal(timeoutTick.state.status, 'timeout');
  assert.equal(timeoutTick.state.winner, 'b');
  assert.equal(timeoutTick.state.fen, INITIAL_FEN);
  assert.equal(timeoutTick.actionResults?.[0]?.status, 'rejected');
  assert.equal(timeoutTick.actionResults?.[0]?.code, 'MATCH_ALREADY_ENDED');
}
