import test from 'node:test';
import assert from 'node:assert/strict';
import type { RoomSnapshot } from '@randseed/game-sdk';
import {
  buildJoinSeatActionGuard,
  buildMoveActionGuard,
  isValidActionGuard,
} from '../../shared/actionGuard';
import { INITIAL_FEN } from '../../shared/chessEngine';
import { randseedChessGameServer } from '../../../server/game/randseedGameServer';
import { serializeActionForBridge } from './liveSessionHelpers';
import {
  RandseedRoomSessionAdapter,
  type AuthoritativeWireState,
} from './randseedRoomAdapter';

function makeWireState(overrides: Partial<AuthoritativeWireState> = {}): AuthoritativeWireState {
  return {
    version: 1,
    matchId: 'match-guard-001',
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
        displayName: 'White',
        kind: 'human',
        elo: 1200,
        level: 3,
        titleCode: 'D',
        connected: true,
      },
      b: {
        playerId: 'p-black',
        displayName: 'Black',
        kind: 'human',
        elo: 1200,
        level: 3,
        titleCode: 'D',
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

function makeSnapshot(wire: AuthoritativeWireState, tick = 1): RoomSnapshot {
  return {
    type: 'snapshot',
    scope: { gameId: 'game-chess', environment: 'dev', versionId: 'v1' },
    matchId: wire.matchId,
    matchSeq: 1,
    tick,
    state: wire,
    broadcasts: [],
    gameResult: { over: false },
  };
}

test('client adapter and bridge emit data.action + data.actionGuard and avoid pendingActionId snapshot race', async () => {
  const sentPayloads: unknown[] = [];
  let onSnapshotRef: ((s: RoomSnapshot) => void) | undefined;
  let onStatusRef: ((s: 'idle' | 'connected') => void) | undefined;
  let currentStatus: 'idle' | 'connected' = 'idle';
  let pendingDuringSnapshot: boolean | null = null;
  const slowMoveGate: { resolve: (() => void) | null } = { resolve: null };

  const adapter = new RandseedRoomSessionAdapter({}, undefined, (options) => {
    onSnapshotRef = options.onSnapshot;
    onStatusRef = options.onStatusChange as (s: 'idle' | 'connected') => void;
    return {
      get status() {
        return currentStatus;
      },
      allocation: {
        roomId: 'room-guard-1',
        playerId: 'p-white',
        matchId: 'match-guard-001',
        ready: true,
        scope: { gameId: 'game-chess', environment: 'dev', versionId: 'v1' },
      },
      async warm() {
        return { ready: true } as never;
      },
      async connect() {
        currentStatus = 'connected';
        onStatusRef?.('connected');
        const snap = makeSnapshot(makeWireState(), 1);
        onSnapshotRef?.(snap);
        return snap;
      },
      async sendAction(payload, actionId) {
        sentPayloads.push(payload);
        if (actionId === 'act-move-race') {
          // Simulate RoomClient delivering snapshot synchronously BEFORE sendAction resolves
          const snapWithReceipt: RoomSnapshot = {
            ...makeSnapshot(makeWireState(), 2),
            actionReceipts: [
              {
                actionId,
                playerId: 'p-white',
                expectedTick: 1,
                committedTick: 2,
                status: 'applied',
              },
            ],
          };
          onSnapshotRef?.(snapWithReceipt);
          pendingDuringSnapshot = adapter.isActionPending;
          await new Promise<void>((r) => {
            slowMoveGate.resolve = r;
          });
        }
        return { actionId: actionId ?? 'act', status: 'applied' } as never;
      },
      async readyForNextMatch() {
        return { ready: true } as never;
      },
      async measureRoundTripTime() {
        return 12;
      },
      getPlayers() {
        return [];
      },
      getErrorDiagnosticSummary() {
        return undefined;
      },
      disconnect() {
        currentStatus = 'idle';
      },
    };
  });

  await adapter.connect();
  const movePromise = adapter.sendAction({ type: 'move', uci: 'e2e4' }, 'act-move-race');
  assert.equal(pendingDuringSnapshot, true, 'Must stay pending until RoomClient.sendAction settles');
  slowMoveGate.resolve?.();
  await movePromise;
  assert.equal(adapter.isActionPending, false);

  await adapter.sendAction({ type: 'join_seat', seat: 'b' }, 'act-join-1');
  await adapter.sendAction({ type: 'resign' }, 'act-resign-1');
  await adapter.sendAction({ type: 'offer_draw' }, 'act-offer-draw-1');
  await adapter.sendAction({ type: 'request_leaderboard', sortBy: 'elo' }, 'act-lb-1');

  const movePayload = sentPayloads[0] as Record<string, unknown>;
  assert.equal(movePayload.type, 'move');
  assert.equal(movePayload.action, 'move');
  assert.equal(movePayload.uci, 'e2e4');
  assert.ok(isValidActionGuard(movePayload.actionGuard as string));

  const joinPayload = sentPayloads[1] as Record<string, unknown>;
  assert.equal(joinPayload.type, 'join_seat');
  assert.equal(joinPayload.action, 'join_seat');
  assert.equal(joinPayload.seat, 'b');
  assert.ok(isValidActionGuard(joinPayload.actionGuard as string));

  const resignPayload = sentPayloads[2] as Record<string, unknown>;
  assert.equal(resignPayload.type, 'resign');
  assert.equal(resignPayload.action, 'resign');
  assert.ok(isValidActionGuard(resignPayload.actionGuard as string));

  const offerDrawPayload = sentPayloads[3] as Record<string, unknown>;
  assert.equal(offerDrawPayload.type, 'offer_draw');
  assert.equal(offerDrawPayload.action, 'offer_draw');
  assert.ok(isValidActionGuard(offerDrawPayload.actionGuard as string));

  const lbPayload = sentPayloads[4] as Record<string, unknown>;
  assert.equal(lbPayload.type, 'request_leaderboard');
  assert.equal('action' in lbPayload, false);
  assert.equal('actionGuard' in lbPayload, false);

  const bridgedMove = serializeActionForBridge({ type: 'move', uci: 'e2e4' }) as Record<string, unknown>;
  assert.equal(bridgedMove.type, 'move');
  assert.equal(bridgedMove.action, 'move');
  const bridgedJoin = serializeActionForBridge({ type: 'join_seat', seat: 'b' }) as Record<string, unknown>;
  assert.equal(bridgedJoin.type, 'join_seat');
  assert.equal(bridgedJoin.action, 'join_seat');
  const bridgedResign = serializeActionForBridge({ type: 'resign' }) as Record<string, unknown>;
  assert.equal(bridgedResign.type, 'resign');
  assert.equal(bridgedResign.action, 'resign');
});

test('PvP lifecycle: legal move across tick advances, opponent reply, missing data.action/expired rejection, and duplicate handling', async () => {
  const roster = ['pvp-w', 'pvp-b'];
  const initRes = await randseedChessGameServer.init({
    matchId: 'guard-pvp-flow-1',
    players: roster,
    options: { mode: 'pvp', timeControlId: '5+0', sidePreference: 'white', skipCountdown: true },
  });

  // Server issues move guard only to active turn seat in private playerViews
  const whiteView0 = initRes.playerViews!['pvp-w'] as Record<string, unknown>;
  const blackView0 = initRes.playerViews!['pvp-b'] as Record<string, unknown>;
  const whiteGuard0 = (whiteView0.actionGuards as Record<string, string | null>).move;
  const blackGuard0 = (blackView0.actionGuards as Record<string, string | null>).move;
  assert.ok(isValidActionGuard(whiteGuard0));
  assert.equal(blackGuard0, null);

  // 1. Missing data.action (even with valid actionGuard!) MUST reject atomically
  const t0 = 1_766_200_000_000;
  const noActionName = randseedChessGameServer.tick(
    {
      tick: 1,
      elapsedSeconds: 0.2,
      serverTimeMs: t0,
      inputs: [
        {
          playerId: 'pvp-w',
          actionId: 'w-no-action-name',
          data: { type: 'move', uci: 'e2e4', actionGuard: whiteGuard0 },
        },
      ],
    },
    initRes.state,
    roster
  );
  assert.equal(noActionName.actionResults?.[0]?.status, 'rejected');
  assert.equal(noActionName.actionResults?.[0]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(noActionName.state.fen, INITIAL_FEN);

  // 2. Empty clock ticks advance (ticks 2..4) while White's move is in flight -> Guard v2 original token still applies cleanly!
  let state = noActionName.state;
  for (let tick = 2; tick <= 4; tick++) {
    const emptyTick = randseedChessGameServer.tick(
      { tick, elapsedSeconds: tick * 0.2, serverTimeMs: t0 + tick * 200, inputs: [] },
      state,
      roster
    );
    state = emptyTick.state;
  }

  // Legal move + duplicate attempt in same tick with different actionId
  const whiteMoveTick = randseedChessGameServer.tick(
    {
      tick: 5,
      elapsedSeconds: 1.0,
      serverTimeMs: t0 + 1000,
      inputs: [
        {
          playerId: 'pvp-w',
          actionId: 'w-e4-1',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: whiteGuard0 },
        },
        {
          playerId: 'pvp-w',
          actionId: 'w-e4-dup-same-tick',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: whiteGuard0 },
        },
      ],
    },
    state,
    roster
  );
  assert.equal(whiteMoveTick.actionResults?.[0]?.status, 'applied');
  assert.equal(whiteMoveTick.actionResults?.[1]?.status, 'rejected');
  assert.equal(whiteMoveTick.actionResults?.[1]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(whiteMoveTick.state.turn, 'b');
  assert.equal(whiteMoveTick.state.history.length, 1);
  const fenAfterE4 = whiteMoveTick.state.fen;

  // 3. Replaying the exact same actionId on a later tick is idempotent with zero second mutation
  const dupIdTick = randseedChessGameServer.tick(
    {
      tick: 6,
      elapsedSeconds: 1.2,
      serverTimeMs: t0 + 1200,
      inputs: [
        {
          playerId: 'pvp-w',
          actionId: 'w-e4-1',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: whiteGuard0 },
        },
      ],
    },
    whiteMoveTick.state,
    roster
  );
  assert.equal(dupIdTick.actionResults?.[0]?.status, 'applied');
  assert.equal(dupIdTick.state.fen, fenAfterE4);
  assert.equal(dupIdTick.state.history.length, 1);

  // 4. Opponent reply: Black reads fresh actionGuards.move from private view and plays 1...e5
  const blackView1 = dupIdTick.playerViews!['pvp-b'] as Record<string, unknown>;
  const whiteView1 = dupIdTick.playerViews!['pvp-w'] as Record<string, unknown>;
  const blackGuard1 = (blackView1.actionGuards as Record<string, string | null>).move;
  assert.ok(isValidActionGuard(blackGuard1));
  assert.equal((whiteView1.actionGuards as Record<string, string | null>).move, null);

  const blackReplyTick = randseedChessGameServer.tick(
    {
      tick: 7,
      elapsedSeconds: 1.4,
      serverTimeMs: t0 + 1400,
      inputs: [
        {
          playerId: 'pvp-b',
          actionId: 'b-e5-1',
          data: { type: 'move', action: 'move', uci: 'e7e5', actionGuard: blackGuard1 },
        },
      ],
    },
    dupIdTick.state,
    roster
  );
  assert.equal(blackReplyTick.actionResults?.[0]?.status, 'applied');
  assert.equal(blackReplyTick.state.turn, 'w');
  assert.equal(blackReplyTick.state.history.length, 2);
  const fenAfterE5 = blackReplyTick.state.fen;

  // 5. Expired/stale guard from ply 0 rejected atomically on ply 2 with zero board mutation
  const staleGuardTick = randseedChessGameServer.tick(
    {
      tick: 8,
      elapsedSeconds: 1.6,
      serverTimeMs: t0 + 1600,
      inputs: [
        {
          playerId: 'pvp-w',
          actionId: 'w-stale-ply0',
          data: { type: 'move', action: 'move', uci: 'g1f3', actionGuard: whiteGuard0 },
        },
      ],
    },
    blackReplyTick.state,
    roster
  );
  assert.equal(staleGuardTick.actionResults?.[0]?.status, 'rejected');
  assert.equal(staleGuardTick.actionResults?.[0]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(staleGuardTick.state.fen, fenAfterE5);
  assert.equal(staleGuardTick.state.history.length, 2);
});

test('server prevents bot tick collision on same tick as human move and enforces guard on join_seat', async () => {
  const initRes = await randseedChessGameServer.init({
    matchId: 'guard-strict-bot-1',
    players: ['human-w'],
    options: { mode: 'bot', botLevel: 'novice', sidePreference: 'white', skipCountdown: true },
  });

  // Missing actionGuard & missing data.action on join_seat both reject atomically
  const badJoin = randseedChessGameServer.tick(
    {
      tick: 1,
      elapsedSeconds: 0.2,
      serverTimeMs: 1_766_100_000_000,
      inputs: [
        { playerId: 'human-b', actionId: 'j-missing', data: { type: 'join_seat', seat: 'b' } },
        {
          playerId: 'human-b',
          actionId: 'j-stale',
          data: { type: 'join_seat', action: 'join_seat', seat: 'b', actionGuard: 'stale-token' },
        },
      ],
    },
    initRes.state,
    ['human-w']
  );
  assert.equal(badJoin.actionResults?.[0]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(badJoin.actionResults?.[1]?.code, 'ACTION_PRECONDITION_FAILED');
  assert.equal(badJoin.state.seats.b.kind, 'bot');

  // Human move on a tick with a LARGE clockDeltaSec (1.5s >= BOT_THINK_DELAY_SEC):
  // Human move MUST commit cleanly on tick 2 WITHOUT bot colliding in the exact same tick!
  const validMoveGuard = buildMoveActionGuard({
    matchId: badJoin.state.matchId,
    ply: badJoin.state.history.length,
    fen: badJoin.state.fen,
    turn: badJoin.state.turn,
    seatPlayerId: 'human-w',
  });
  const humanMove = randseedChessGameServer.tick(
    {
      tick: 2,
      elapsedSeconds: 1.7,
      serverTimeMs: 1_766_100_001_500,
      inputs: [
        {
          playerId: 'human-w',
          actionId: 'm-ok',
          data: { type: 'move', action: 'move', uci: 'e2e4', actionGuard: validMoveGuard },
        },
      ],
    },
    badJoin.state,
    ['human-w']
  );
  assert.equal(humanMove.actionResults?.[0]?.status, 'applied');
  assert.equal(humanMove.state.turn, 'b');
  assert.equal(humanMove.state.history.length, 1, 'Bot must not collide in the same tick as human move');

  // Subsequent tick advances bot think delay and bot replies cleanly without a client guard
  const botReply = randseedChessGameServer.tick(
    {
      tick: 3,
      elapsedSeconds: 2.3,
      serverTimeMs: 1_766_100_002_100,
      inputs: [],
    },
    humanMove.state,
    ['human-w']
  );
  assert.equal(botReply.state.turn, 'w');
  assert.equal(botReply.state.history.length, 2);

  // Valid join_seat with data.action + matching actionGuard claims the bot seat cleanly
  const validJoinGuard = buildJoinSeatActionGuard({
    matchId: botReply.state.matchId,
    seat: 'b',
    ply: botReply.state.history.length,
    whitePlayerId: botReply.state.seats.w.playerId,
    blackPlayerId: botReply.state.seats.b.playerId,
  });
  const goodJoin = randseedChessGameServer.tick(
    {
      tick: 4,
      elapsedSeconds: 2.5,
      serverTimeMs: 1_766_100_002_300,
      inputs: [
        {
          playerId: 'human-b',
          actionId: 'j-ok',
          data: { type: 'join_seat', action: 'join_seat', seat: 'b', actionGuard: validJoinGuard },
        },
      ],
    },
    botReply.state,
    ['human-w', 'human-b']
  );
  assert.equal(goodJoin.actionResults?.[0]?.status, 'applied');
  assert.equal(goodJoin.state.seats.b.playerId, 'human-b');
  assert.equal(goodJoin.state.seats.b.kind, 'human');
});
