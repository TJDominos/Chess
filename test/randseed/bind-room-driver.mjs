import { INITIAL_FEN, LiveChessBackendClient } from '../../build/quality-exports.mjs';

function makeAuthoritativeSnapshot(id, phase, tick) {
  return {
    matchId: id,
    tick,
    state: {
      version: 1,
      matchId: id,
      mode: 'pvp',
      rated: true,
      timeControlId: '5+0',
      initialFen: INITIAL_FEN,
      fen: INITIAL_FEN,
      turn: 'w',
      status: phase === 'ended' ? 'checkmate' : 'active',
      winner: phase === 'ended' ? 'w' : null,
      seats: {
        w: { playerId: 'seat-a', displayName: 'Seat A', kind: 'human', elo: 1200, level: 2, titleCode: 'D', connected: true },
        b: { playerId: 'seat-b', displayName: 'Seat B', kind: 'human', elo: 1200, level: 2, titleCode: 'D', connected: true },
      },
      clocks: { whiteMs: 300_000, blackMs: 300_000 },
      history: [],
      drawOfferBy: null,
      rematchVotes: [],
    },
  };
}

/**
 * Game-bound Room lifecycle driver for `protocol/quality/room-connection.mjs`.
 * Exercises the real `LiveChessBackendClient` + `RandseedRoomSessionAdapter` + `RoomEpochGate`
 * with only the underlying network transport substituted.
 */
export async function createDriver() {
  let admissions = 0;
  let actions = 0;
  let disconnects = 0;
  let latestOptions = null;
  let currentTransport = null;
  let previousTransport = null;
  let tickSeq = 0;

  const client = new LiveChessBackendClient(
    {
      onStateChange: () => {},
      onNotice: () => {},
      onTableOpened: () => {},
    },
    {
      roomClientFactory(options) {
        latestOptions = options;
        let status = 'idle';
        let connectedOnce = false;
        let players = [];
        const transport = {
          options,
          get status() {
            return status;
          },
          allocation: {
            roomId: `room-${admissions + 1}`,
            playerId: 'seat-a',
            matchId: `match-${admissions + 1}`,
          },
          emit(event) {
            if (event.type === 'status') {
              status = event.status;
              options.onStatusChange?.(status);
              return;
            }
            if (event.type === 'snapshot') {
              tickSeq += 1;
              options.onSnapshot?.(makeAuthoritativeSnapshot(event.id, event.phase, tickSeq));
              return;
            }
            if (event.type === 'players') {
              players = event.players.map((p) => ({
                playerId: p.playerId,
                displayName: p.displayName ?? p.playerId,
                ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
                joinedAt: Date.now(),
              }));
              options.onPlayersChanged?.(players);
            }
          },
          async warm() {
            return { ready: true };
          },
          async connect() {
            admissions += 1;
            connectedOnce = true;
            status = 'connecting';
            options.onStatusChange?.('connecting');
            // Remain pending until test emits controlled status/snapshot events
            return new Promise(() => {});
          },
          async sendAction(_payload, actionId) {
            actions += 1;
            return { actionId: actionId ?? 'act', status: 'applied' };
          },
          async readyForNextMatch() {
            return { ready: true };
          },
          async measureRoundTripTime() {
            return 10;
          },
          getPlayers() {
            return players;
          },
          getErrorDiagnosticSummary() {
            return undefined;
          },
          disconnect() {
            if (connectedOnce) {
              disconnects += 1;
              connectedOnce = false;
            }
            status = 'idle';
          },
        };
        previousTransport = currentTransport;
        currentTransport = transport;
        return transport;
      },
    }
  );

  return {
    client,
    async start() {
      client.start();
    },
    async play() {
      client.joinTable('open-room');
    },
    async attemptAction() {
      const tableId = client.getState().activeTable?.tableId ?? 'first-active';
      client.sendTableAction(tableId, { type: 'move', uci: 'e2e4' });
      await Promise.resolve();
      await Promise.resolve();
    },
    async leave() {
      const tableId = client.getState().activeTable?.tableId ?? 'open-room';
      client.leaveTable(tableId);
    },
    async emit(target, event) {
      const targetTransport = target === 'previous' ? previousTransport : currentTransport;
      targetTransport?.emit(event);
      await Promise.resolve();
    },
    observe() {
      const state = client.getState();
      return {
        admissions,
        actions,
        disconnects,
        options: latestOptions,
        onlineCount: state.lobby.onlineCount,
        snapshotId: state.activeTable?.tableId ?? null,
        profile: state.profile,
        onlinePlayers: state.lobby.onlinePlayers,
      };
    },
  };
}
