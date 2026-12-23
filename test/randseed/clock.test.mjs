import {
  buildGuardedActionToken,
  ChessPlatformDataStore,
  createRandseedChessGameServer,
  INITIAL_FEN,
  RandseedRoomSessionAdapter,
} from '../../build/quality-exports.mjs';
import { createFakePlatformData } from './fakePlatformData.mjs';
import { runControlActionsAndBotRosterHarness } from './clock-control-actions.mjs';

function makeRoomSnapshot(matchId, tick, state, actionReceipts = []) {
  return {
    type: 'snapshot',
    scope: { gameId: 'chess-pro', environment: 'dev', versionId: 'v1' },
    matchId,
    matchSeq: 1,
    tick,
    state,
    broadcasts: [],
    gameResult: { over: state.status !== 'active' },
    actionReceipts,
  };
}

async function runGameplayClockAndReceiptHarness(assert, gameplay) {
  const fake = createFakePlatformData();
  const server = createRandseedChessGameServer(
    new ChessPlatformDataStore({
      fetch: fake.fetch,
      vhostMap: { 'platform.data': 'http://platform.data.test' },
    })
  );

  // 1. Validate served manifest against declared randseed.gameplay.json
  const actualManifest = server.manifest();
  assert.equal(actualManifest.guardedHumanActionsVersion, 2);
  assert.deepEqual(actualManifest.guardedHumanActions, [
    'move',
    'join_seat',
    'resign',
    'offer_draw',
    'accept_draw',
    'decline_draw',
  ]);
  if (gameplay) {
    assert.equal(gameplay.checkManifest(actualManifest), true);
  }

  // 2. Capture actual outbound `join_seat` action via RandseedRoomSessionAdapter
  const joinInit = await server.init({
    matchId: 'clock-join-1',
    players: ['clk-host'],
    options: { mode: 'bot', botLevel: 'club', timeControlId: '1+0', sidePreference: 'white', skipCountdown: true },
  });
  const joinTick0 = server.tick(
    { tick: 1, elapsedSeconds: 0.2, serverTimeMs: 1_760_040_000_000, inputs: [] },
    joinInit.state,
    ['clk-host']
  );
  let capturedJoinData = null;
  const joinAdapter = new RandseedRoomSessionAdapter({}, undefined, (opts) => {
    let status = 'idle';
    return {
      get status() { return status; },
      allocation: {
        roomId: 'room-join',
        playerId: 'clk-challenger',
        ready: true,
        scope: { gameId: 'chess-pro', environment: 'dev', versionId: 'v1' },
      },
      async warm() { return { ready: true }; },
      async connect() {
        status = 'connected';
        opts.onStatusChange?.('connected');
        return makeRoomSnapshot('clock-join-1', 1, joinTick0.playerViews['clk-host']);
      },
      async sendAction(data, actionId) {
        capturedJoinData = data;
        const res = server.tick(
          {
            tick: 2,
            elapsedSeconds: 0.4,
            serverTimeMs: 1_760_040_000_200,
            inputs: [{ playerId: 'clk-challenger', actionId, data }],
          },
          joinTick0.state,
          ['clk-host', 'clk-challenger']
        );
        const r = res.actionResults?.[0];
        return {
          actionId,
          playerId: 'clk-challenger',
          expectedTick: 1,
          committedTick: 2,
          status: r?.status ?? 'rejected',
          code: r?.code,
        };
      },
      async readyForNextMatch() { return { ready: true, readyCount: 1, totalCount: 1, allReady: true }; },
      async measureRoundTripTime() { return 8; },
      getPlayers() { return []; },
      getErrorDiagnosticSummary() { return undefined; },
      disconnect() { status = 'idle'; },
    };
  });
  await joinAdapter.connect();
  const expectedJoinGuard = buildGuardedActionToken(
    { type: 'join_seat', seat: 'b' },
    joinTick0.playerViews['clk-host'],
    'clk-challenger'
  );
  const joinReceipt = await joinAdapter.sendAction({ type: 'join_seat', seat: 'b' }, 'act-join-clk');
  assert.equal(joinReceipt.status, 'applied');
  assert.equal(capturedJoinData?.action, 'join_seat');
  assert.equal(capturedJoinData?.actionGuard, expectedJoinGuard);
  if (gameplay) {
    assert.equal(gameplay.checkAction('join_seat', capturedJoinData, expectedJoinGuard), true);
  }
  joinAdapter.disconnect();

  // 3. Full HTTP 202 queued -> unrelated receipt -> timeout releases pending & retains ID ->
  //    authoritative deadline expires -> delayed rejection reconciles with zero mutation ->
  //    fresh explicit move applies with new ID and zero blind replay
  const matchA = await server.init({
    matchId: 'clock-reconcile-1',
    players: ['clk-w', 'clk-b'],
    options: { mode: 'pvp', timeControlId: '1+0', sidePreference: 'white', skipCountdown: true },
  });
  const baseMs = 1_760_050_000_000;
  const tickA1 = server.tick(
    { tick: 1, elapsedSeconds: 0.2, serverTimeMs: baseMs, inputs: [] },
    matchA.state,
    ['clk-w', 'clk-b']
  );

  const sentMoveIds = [];
  const appliedMoveIds = [];
  let delayedMovePayload = null;
  let delayedActionId = null;
  let onSnapRef = null;
  let pendingAfterQueue = false;
  let pendingAfterUnrelatedReceipt = false;
  let unrelatedReceipt = null;
  let reconciledFromCallback = null;
  let currentServerState = tickA1.state;
  let currentTick = 1;
  let currentMatchId = 'clock-reconcile-1';

  const moveAdapter = new RandseedRoomSessionAdapter(
    {
      onActionReconciled: (receipt) => {
        reconciledFromCallback = receipt;
      },
    },
    undefined,
    (opts) => {
      onSnapRef = opts.onSnapshot;
      let status = 'idle';
      return {
        get status() { return status; },
        allocation: {
          roomId: 'room-clk-reconcile',
          playerId: 'clk-w',
          ready: true,
          scope: { gameId: 'chess-pro', environment: 'dev', versionId: 'v1' },
        },
        async warm() { return { ready: true }; },
        async connect() {
          status = 'connected';
          opts.onStatusChange?.('connected');
          return makeRoomSnapshot(currentMatchId, currentTick, tickA1.playerViews['clk-w']);
        },
        async sendAction(data, actionId) {
          sentMoveIds.push(actionId);
          if (sentMoveIds.length === 1) {
            // Simulate HTTP 202 accepted into queue while receipt is still pending
            delayedMovePayload = data;
            delayedActionId = actionId;
            pendingAfterQueue = moveAdapter.isActionPending;
            // Deliver an unrelated action receipt while our move is still pending
            unrelatedReceipt = {
              actionId: 'act-unrelated-99',
              playerId: 'clk-b',
              expectedTick: currentTick,
              committedTick: currentTick + 1,
              status: 'applied',
            };
            currentTick += 1;
            const unrelatedTick = server.tick(
              { tick: currentTick, elapsedSeconds: 0.6, serverTimeMs: baseMs + 400, inputs: [] },
              currentServerState,
              ['clk-w', 'clk-b']
            );
            currentServerState = unrelatedTick.state;
            onSnapRef?.(
              makeRoomSnapshot(
                currentMatchId,
                currentTick,
                unrelatedTick.playerViews['clk-w'],
                [unrelatedReceipt]
              )
            );
            pendingAfterUnrelatedReceipt = moveAdapter.isActionPending;
            // Simulate receipt wait timeout -> unresolved (must clear pending & retain ID)
            return {
              actionId,
              playerId: 'clk-w',
              expectedTick: 1,
              committedTick: currentTick,
              status: 'unresolved',
              code: 'ACTION_TIMEOUT',
            };
          }

          // Second explicit move on fresh active match
          currentTick += 1;
          const appliedTick = server.tick(
            {
              tick: currentTick,
              elapsedSeconds: 1.0,
              serverTimeMs: baseMs + 100_800,
              inputs: [{ playerId: 'clk-w', actionId, data }],
            },
            currentServerState,
            ['clk-w', 'clk-b']
          );
          currentServerState = appliedTick.state;
          const res = appliedTick.actionResults?.[0];
          const receipt = {
            actionId,
            playerId: 'clk-w',
            expectedTick: currentTick - 1,
            committedTick: currentTick,
            status: res?.status ?? 'rejected',
            code: res?.code,
          };
          if (receipt.status === 'applied') appliedMoveIds.push(actionId);
          onSnapRef?.(
            makeRoomSnapshot(currentMatchId, currentTick, appliedTick.playerViews['clk-w'], [receipt])
          );
          return receipt;
        },
        async readyForNextMatch() { return { ready: true, readyCount: 1, totalCount: 1, allReady: true }; },
        async measureRoundTripTime() { return 10; },
        getPlayers() { return []; },
        getErrorDiagnosticSummary() { return undefined; },
        disconnect() { status = 'idle'; },
      };
    }
  );

  await moveAdapter.connect();
  const expectedDelayedGuard = buildGuardedActionToken(
    { type: 'move', uci: 'e2e4' },
    tickA1.playerViews['clk-w'],
    'clk-w'
  );
  const delayedOutcome = await moveAdapter.sendAction({ type: 'move', uci: 'e2e4' }, 'act-delayed-1');
  assert.equal(delayedOutcome.status, 'unresolved');
  assert.equal(pendingAfterQueue, true);
  assert.ok(unrelatedReceipt && unrelatedReceipt.actionId !== delayedActionId);
  assert.equal(pendingAfterUnrelatedReceipt, true);
  assert.equal(moveAdapter.isActionPending, false);
  assert.deepEqual(moveAdapter.getUnresolvedActionIds(), [delayedActionId]);
  if (gameplay) {
    assert.equal(gameplay.checkAction('move', delayedMovePayload, expectedDelayedGuard), true);
  }

  // Advance authoritative clock past White's 60s deadline BEFORE processing queued move
  const expiredTick = server.tick(
    {
      tick: currentTick + 1,
      elapsedSeconds: 65.0,
      serverTimeMs: baseMs + 65_000,
      inputs: [{ playerId: 'clk-w', actionId: delayedActionId, data: delayedMovePayload }],
    },
    currentServerState,
    ['clk-w', 'clk-b']
  );
  const stateBeforeRejection = { fen: currentServerState.fen, ply: currentServerState.history.length };
  const stateAfterRejection = { fen: expiredTick.state.fen, ply: expiredTick.state.history.length };
  assert.deepEqual(stateAfterRejection, stateBeforeRejection);
  assert.equal(expiredTick.state.status, 'timeout');
  assert.equal(expiredTick.actionResults?.[0]?.status, 'rejected');

  // Deliver delayed rejection receipt on snapshot -> reconciles by original actionId
  currentTick += 1;
  currentServerState = expiredTick.state;
  const delayedRejectedReceipt = {
    actionId: delayedActionId,
    playerId: 'clk-w',
    expectedTick: 1,
    committedTick: currentTick,
    status: 'rejected',
    code: expiredTick.actionResults?.[0]?.code ?? 'MATCH_ALREADY_ENDED',
  };
  onSnapRef?.(
    makeRoomSnapshot(currentMatchId, currentTick, expiredTick.playerViews['clk-w'], [delayedRejectedReceipt])
  );
  assert.equal(reconciledFromCallback?.actionId, delayedActionId);
  assert.equal(reconciledFromCallback?.status, 'rejected');
  assert.equal(moveAdapter.getReconciledReceipt(delayedActionId)?.status, 'rejected');
  assert.deepEqual(moveAdapter.getUnresolvedActionIds(), []);

  // Start fresh active match snapshot, submit new explicit move with new ID and current guard
  const matchB = await server.init({
    matchId: 'clock-reconcile-2',
    players: ['clk-w', 'clk-b'],
    options: { mode: 'pvp', timeControlId: '1+0', sidePreference: 'white', skipCountdown: true },
  });
  currentMatchId = 'clock-reconcile-2';
  currentTick = 1;
  const tickB1 = server.tick(
    { tick: 1, elapsedSeconds: 0.2, serverTimeMs: baseMs + 100_000, inputs: [] },
    matchB.state,
    ['clk-w', 'clk-b']
  );
  currentServerState = tickB1.state;
  onSnapRef?.(makeRoomSnapshot(currentMatchId, currentTick, tickB1.playerViews['clk-w']));

  const freshReceipt = await moveAdapter.sendAction({ type: 'move', uci: 'd2d4' }, 'act-fresh-2');
  assert.ok(freshReceipt.actionId !== delayedActionId);
  assert.equal(freshReceipt.actionId, 'act-fresh-2');
  assert.equal(freshReceipt.status, 'applied');
  assert.equal(moveAdapter.isActionPending, false);
  assert.deepEqual(sentMoveIds, [delayedActionId, 'act-fresh-2']);
  assert.deepEqual(appliedMoveIds, ['act-fresh-2']);
  moveAdapter.disconnect();
}

export default async function clockScenario({ assert, gameplay } = {}) {
  await runGameplayClockAndReceiptHarness(assert, gameplay);
  await runControlActionsAndBotRosterHarness(assert, gameplay);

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
  assert.equal(tick1.playerViews['clk-white'].clocks.whiteMs, 59_000);

  // 2. Missing serverTimeMs sample at elapsed=2.0 -> deducts 1000ms once (59000 -> 58000)
  const tick2 = server.tick(
    { tick: 2, elapsedSeconds: 2.0, inputs: [] },
    tick1.state,
    roster
  );
  assert.equal(tick2.state.clocks.whiteMs, 58_000);
  assert.equal(tick2.playerViews['clk-white'].clocks.whiteMs, 58_000);

  // 3. Recovered serverTimeMs sample at elapsed=3.0, serverTimeMs=t0+2000 -> deducts 1000ms once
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

  const validMoveGuard = buildGuardedActionToken(
    { type: 'move', uci: 'e2e4' },
    tick4.state,
    'clk-white'
  );

  // 4b. Guarded human actions missing actionGuard or data.action reject atomically even at current tick
  const rejectedNoGuard = server.tick(
    {
      tick: 5,
      elapsedSeconds: 4.2,
      serverTimeMs: t0 + 4700,
      inputs: [
        { playerId: 'clk-white', actionId: 'm-noguard', data: { type: 'move', action: 'move', uci: 'e2e4' } },
        { playerId: 'clk-white', actionId: 'm-noaction', data: { type: 'move', uci: 'e2e4', actionGuard: validMoveGuard } },
        { playerId: 'clk-guest', actionId: 'j-noguard', data: { type: 'join_seat', seat: 'b' } },
      ],
    },
    tick4.state,
    roster
  );
  assert.equal(rejectedNoGuard.actionResults?.[0]?.status, 'rejected');
  assert.equal(rejectedNoGuard.actionResults?.[0]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(rejectedNoGuard.actionResults?.[1]?.status, 'rejected');
  assert.equal(rejectedNoGuard.actionResults?.[1]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(rejectedNoGuard.actionResults?.[2]?.status, 'rejected');
  assert.equal(rejectedNoGuard.actionResults?.[2]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(rejectedNoGuard.state.fen, INITIAL_FEN);

  // 5. Missing serverTimeMs rejects clock-dependent move with zero mutation even when guard is valid
  const rejectedNoClock = server.tick(
    {
      tick: 5,
      elapsedSeconds: 4.5,
      inputs: [
        {
          playerId: 'clk-white',
          actionId: 'm-noclk',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: validMoveGuard },
        },
      ],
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
      inputs: [
        {
          playerId: 'clk-white',
          actionId: 'm-late',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: validMoveGuard },
        },
      ],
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
