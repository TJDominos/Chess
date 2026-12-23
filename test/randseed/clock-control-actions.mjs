import {
  buildGuardedActionToken,
  ChessPlatformDataStore,
  createRandseedChessGameServer,
  RandseedRoomSessionAdapter,
} from '../../build/quality-exports.mjs';
import { createFakePlatformData } from './fakePlatformData.mjs';

function makeSnapshot(matchId, tick, state, actionReceipts = []) {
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

function createConnectedAdapter(server, getServerState, setServerState, playerId, roster, matchId, captureList) {
  let tickSeq = 1;
  let status = 'idle';
  return new RandseedRoomSessionAdapter({}, undefined, (opts) => ({
    get status() { return status; },
    allocation: {
      roomId: `room-${matchId}`,
      playerId,
      ready: true,
      scope: { gameId: 'chess-pro', environment: 'dev', versionId: 'v1' },
    },
    async warm() { return { ready: true }; },
    async connect() {
      status = 'connected';
      opts.onStatusChange?.('connected');
      const current = getServerState();
      const viewTick = server.tick(
        { tick: tickSeq, elapsedSeconds: 0.2 * tickSeq, serverTimeMs: 1_760_060_000_000 + tickSeq * 200, inputs: [] },
        current,
        roster
      );
      setServerState(viewTick.state);
      return makeSnapshot(matchId, tickSeq, viewTick.playerViews[playerId]);
    },
    async sendAction(data, actionId) {
      captureList.push(data);
      tickSeq += 1;
      const res = server.tick(
        {
          tick: tickSeq,
          elapsedSeconds: 0.2 * tickSeq,
          serverTimeMs: 1_760_060_000_000 + tickSeq * 200,
          inputs: [{ playerId, actionId, data }],
        },
        getServerState(),
        roster
      );
      setServerState(res.state);
      const r = res.actionResults?.[0];
      const receipt = {
        actionId,
        playerId,
        expectedTick: tickSeq - 1,
        committedTick: tickSeq,
        status: r?.status ?? 'rejected',
        code: r?.code,
      };
      opts.onSnapshot?.(makeSnapshot(matchId, tickSeq, res.playerViews[playerId], [receipt]));
      return receipt;
    },
    async readyForNextMatch() { return { ready: true, readyCount: 1, totalCount: 1, allReady: true }; },
    async measureRoundTripTime() { return 8; },
    getPlayers() { return []; },
    getErrorDiagnosticSummary() { return undefined; },
    disconnect() { status = 'idle'; },
  }));
}

/**
 * Verifies all 4 guarded match-control actions (`offer_draw`, `decline_draw`,
 * `accept_draw`, `resign`) with `gameplay.checkAction`, rejects missing/stale
 * guards with zero mutation, and verifies synthetic Bot seats never leak into
 * `resultUnits.participants` even when a Bot wins.
 */
export async function runControlActionsAndBotRosterHarness(assert, gameplay) {
  const fake = createFakePlatformData();
  const server = createRandseedChessGameServer(
    new ChessPlatformDataStore({
      fetch: fake.fetch,
      vhostMap: { 'platform.data': 'http://platform.data.test' },
    })
  );
  const roster = ['ctrl-w', 'ctrl-b'];

  // 1. offer_draw -> decline_draw -> offer_draw -> accept_draw via real RoomSessionAdapter
  const drawInit = await server.init({
    matchId: 'clock-ctrl-draw-1',
    players: roster,
    options: { mode: 'pvp', timeControlId: '5+0', sidePreference: 'white', skipCountdown: true },
  });
  let drawState = drawInit.state;
  const captured = [];

  // Missing guard & missing data.action on all 4 control actions reject with zero state mutation
  const badControls = server.tick(
    {
      tick: 1,
      elapsedSeconds: 0.2,
      serverTimeMs: 1_760_060_000_000,
      inputs: [
        { playerId: 'ctrl-w', actionId: 'bad-od', data: { type: 'offer_draw' } },
        { playerId: 'ctrl-b', actionId: 'bad-dd', data: { type: 'decline_draw', action: 'decline_draw', actionGuard: 'stale' } },
        { playerId: 'ctrl-b', actionId: 'bad-ad', data: { type: 'accept_draw' } },
        { playerId: 'ctrl-w', actionId: 'bad-rs', data: { type: 'resign', actionGuard: 'stale' } },
      ],
    },
    drawState,
    roster
  );
  for (let i = 0; i < 4; i++) {
    assert.equal(badControls.actionResults?.[i]?.status, 'rejected');
    assert.equal(badControls.actionResults?.[i]?.code, 'ACTION_PRECONDITION_FAILED');
  }
  assert.equal(badControls.state.status, 'active');
  assert.equal(badControls.state.drawOfferBy, null);
  drawState = badControls.state;

  const whiteAdapter = createConnectedAdapter(
    server, () => drawState, (s) => { drawState = s; }, 'ctrl-w', roster, 'clock-ctrl-draw-1', captured
  );
  await whiteAdapter.connect();
  const expectedOfferGuard1 = buildGuardedActionToken({ type: 'offer_draw' }, drawState, 'ctrl-w');
  const offerReceipt1 = await whiteAdapter.sendAction({ type: 'offer_draw' }, 'act-od-1');
  assert.equal(offerReceipt1.status, 'applied');
  assert.equal(drawState.drawOfferBy, 'w');
  if (gameplay) {
    assert.equal(gameplay.checkAction('offer_draw', captured[0], expectedOfferGuard1), true);
  }
  whiteAdapter.disconnect();

  const blackAdapter = createConnectedAdapter(
    server, () => drawState, (s) => { drawState = s; }, 'ctrl-b', roster, 'clock-ctrl-draw-1', captured
  );
  await blackAdapter.connect();
  const expectedDeclineGuard = buildGuardedActionToken({ type: 'decline_draw' }, drawState, 'ctrl-b');
  const declineReceipt = await blackAdapter.sendAction({ type: 'decline_draw' }, 'act-dd-1');
  assert.equal(declineReceipt.status, 'applied');
  assert.equal(drawState.drawOfferBy, null);
  if (gameplay) {
    assert.equal(gameplay.checkAction('decline_draw', captured[1], expectedDeclineGuard), true);
  }

  // Re-offer from Black, then White accepts via adapter
  const offerReceipt2 = await blackAdapter.sendAction({ type: 'offer_draw' }, 'act-od-2');
  assert.equal(offerReceipt2.status, 'applied');
  assert.equal(drawState.drawOfferBy, 'b');
  blackAdapter.disconnect();

  const whiteAcceptAdapter = createConnectedAdapter(
    server, () => drawState, (s) => { drawState = s; }, 'ctrl-w', roster, 'clock-ctrl-draw-1', captured
  );
  await whiteAcceptAdapter.connect();
  const expectedAcceptGuard = buildGuardedActionToken({ type: 'accept_draw' }, drawState, 'ctrl-w');
  const acceptReceipt = await whiteAcceptAdapter.sendAction({ type: 'accept_draw' }, 'act-ad-1');
  assert.equal(acceptReceipt.status, 'applied');
  assert.equal(drawState.status, 'draw_agreement');
  assert.equal(drawState.winner, null);
  if (gameplay) {
    assert.equal(gameplay.checkAction('accept_draw', captured[3], expectedAcceptGuard), true);
  }
  whiteAcceptAdapter.disconnect();

  // 2. Human vs Bot: Human resigns via adapter (Bot wins) -> resultUnits.participants excludes Bot!
  const botInit = await server.init({
    matchId: 'clock-ctrl-bot-win-1',
    players: ['ctrl-human'],
    options: { mode: 'bot', botLevel: 'club', timeControlId: '5+0', sidePreference: 'white', skipCountdown: true },
  });
  let botState = botInit.state;
  const botCaptured = [];
  let emittedUnits = null;
  let botTickSeq = 1;
  const humanAdapter = new RandseedRoomSessionAdapter({}, undefined, (opts) => {
    let status = 'idle';
    return {
      get status() { return status; },
      allocation: {
        roomId: 'room-bot-win',
        playerId: 'ctrl-human',
        ready: true,
        scope: { gameId: 'chess-pro', environment: 'dev', versionId: 'v1' },
      },
      async warm() { return { ready: true }; },
      async connect() {
        status = 'connected';
        opts.onStatusChange?.('connected');
        const t = server.tick(
          { tick: 1, elapsedSeconds: 0.2, serverTimeMs: 1_760_070_000_000, inputs: [] },
          botState,
          ['ctrl-human']
        );
        botState = t.state;
        return makeSnapshot('clock-ctrl-bot-win-1', 1, t.playerViews['ctrl-human']);
      },
      async sendAction(data, actionId) {
        botCaptured.push(data);
        botTickSeq += 1;
        const res = server.tick(
          {
            tick: botTickSeq,
            elapsedSeconds: 0.4,
            serverTimeMs: 1_760_070_000_200,
            inputs: [{ playerId: 'ctrl-human', actionId, data }],
          },
          botState,
          ['ctrl-human']
        );
        botState = res.state;
        emittedUnits = res.resultUnits ?? null;
        const r = res.actionResults?.[0];
        return {
          actionId,
          playerId: 'ctrl-human',
          expectedTick: 1,
          committedTick: botTickSeq,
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
  await humanAdapter.connect();
  const expectedResignGuard = buildGuardedActionToken({ type: 'resign' }, botState, 'ctrl-human');
  const resignReceipt = await humanAdapter.sendAction({ type: 'resign' }, 'act-rs-bot-1');
  assert.equal(resignReceipt.status, 'applied');
  assert.equal(botState.status, 'resigned');
  assert.equal(botState.winner, 'b');
  assert.equal(botState.seats.b.kind, 'bot');
  if (gameplay) {
    assert.equal(gameplay.checkAction('resign', botCaptured[0], expectedResignGuard), true);
  }
  assert.equal(emittedUnits?.length, 1);
  assert.deepEqual(
    emittedUnits[0].participants.map((p) => p.playerId),
    ['ctrl-human']
  );
  assert.equal(emittedUnits[0].participants[0].outcome, 'loss');
  assert.equal(emittedUnits[0].participants[0].metrics.losses, 1);
  humanAdapter.disconnect();
}
