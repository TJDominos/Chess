import type {
  CommandResult,
  GameCommand,
  GameResult,
  GameServer,
  InitResult,
  PlayerEventResult,
  TickResult,
} from '@randseed/server-sdk';
import {
  TIME_CONTROLS,
  type BotLevel,
  type ChessActionPayload,
  type ChessColor,
  type RoomMode,
  type SidePreference,
  type TableSeat,
  type TimeControlId,
} from '../../src/shared/types.ts';
import { chooseBotMoveUci, INITIAL_FEN } from '../../src/shared/chessEngine.ts';
import {
  getAgentCapabilities,
  getAgentPlayerContract,
  projectChessAgentPlayerView,
} from './agentView.ts';
import {
  chessPlatformDataStore,
  type ChessPlatformDataStore,
} from './chessDataStore.ts';
import {
  applyChessPlayerAction,
  deriveRootUint32Seed,
  makeBotSeat,
  makeHumanSeat,
} from './chessRulesReducer.ts';
import {
  applySettlementAndRefreshLeaderboard,
  hydrateJoinedSeatStats,
  hydrateSeatsAndLeaderboard,
  refreshRoomLeaderboard,
  sanitizePersistenceOutcome,
} from './serverStatsSync.ts';
import { buildChessGameManifest, buildMatchResultUnits } from './randseedManifest.ts';
import type {
  AuthoritativeChessState,
  RandseedActionResult,
  RandseedMatchConfig,
  RandseedResultUnit,
  RandseedTickContext,
} from './types.ts';

export function createRandseedChessGameServer(
  dataStore: ChessPlatformDataStore = chessPlatformDataStore
) {
  return {
    durability: 'checkpoint' as const,

    agentCapabilities: getAgentCapabilities,
    agentPlayerContract: getAgentPlayerContract,
    projectAgentPlayerView: projectChessAgentPlayerView,

    manifest: buildChessGameManifest,

    async init(config: RandseedMatchConfig): Promise<InitResult<AuthoritativeChessState>> {
      const opts = config.options ?? {};
      const timeControlId: TimeControlId =
        opts.timeControlId && TIME_CONTROLS[opts.timeControlId] ? opts.timeControlId : '5+0';
      const tc = TIME_CONTROLS[timeControlId];
      const mode: RoomMode = opts.mode ?? (config.players.length <= 1 ? 'bot' : 'pvp');
      const botLevel: BotLevel | null = mode === 'pvp' ? null : (opts.botLevel ?? 'club');
      const sidePref: SidePreference = opts.sidePreference ?? 'random';
      const { rngSeed, firstCoinFlip } = deriveRootUint32Seed(opts.randomSeed, opts.seed);

      const p0 = config.players[0] ?? 'player-1';
      const seat0 = makeHumanSeat(p0, opts.seatProfiles?.[p0]);

      let seat1: TableSeat;
      if (config.players.length >= 2 && mode === 'pvp') {
        const p1 = config.players[1]!;
        seat1 = makeHumanSeat(p1, opts.seatProfiles?.[p1]);
      } else {
        seat1 = makeBotSeat(botLevel ?? 'club');
      }

      // Hydrate durable Elo/stats & leaderboard from platform.data (fail-closed: never fall back to local files/memory)
      const hydrated = await hydrateSeatsAndLeaderboard(dataStore, [seat0, seat1], 'elo');

      const firstIsWhite =
        sidePref === 'white' ? true : sidePref === 'black' ? false : firstCoinFlip;

      const state: AuthoritativeChessState = {
        version: 1,
        matchId: config.matchId || `room-do-${rngSeed.toString(16)}`,
        mode,
        rated: opts.rated ?? true,
        botLevel,
        timeControlId,
        initialFen: INITIAL_FEN,
        fen: INITIAL_FEN,
        turn: 'w',
        status: 'active',
        winner: null,
        seats: firstIsWhite ? { w: seat0, b: seat1 } : { w: seat1, b: seat0 },
        seatStats: hydrated.seatStats,
        leaderboard: hydrated.leaderboard,
        leaderboardSortBy: 'elo',
        ratingSettlement: null,
        clocks: {
          whiteMs: tc.initialMs,
          blackMs: tc.initialMs,
          lastElapsedSeconds: 0,
        },
        history: [],
        drawOfferBy: null,
        rematchVotes: [],
        rngSeed,
        processedActionIds: [],
        countdownRemainingSec: opts.skipCountdown ? 0 : 3.0,
        botThinkRemainingSec: 0.45,
        resultEmitted: false,
        persistence: hydrated.persistence,
      };

      return {
        state,
        joinable: mode === 'pvp' && config.players.length < 2,
      };
    },

    async tick(
      ctx: RandseedTickContext,
      rawState: AuthoritativeChessState
    ): Promise<TickResult<AuthoritativeChessState>> {
      const state: AuthoritativeChessState = structuredClone(rawState);
      const tc = TIME_CONTROLS[state.timeControlId];
      const deltaSec = Math.max(0, ctx.elapsedSeconds - state.clocks.lastElapsedSeconds);
      state.clocks.lastElapsedSeconds = ctx.elapsedSeconds;

      const actionResults: RandseedActionResult[] = [];
      let stateChanged = false;

      // 1. Advance 3-2-1 start countdown, then immediately start authoritative clocks
      let clockDeltaSec = deltaSec;
      if (state.status === 'active' && state.countdownRemainingSec > 0) {
        const prevCountdown = state.countdownRemainingSec;
        const prevCeil = Math.ceil(prevCountdown);
        state.countdownRemainingSec = Math.max(0, prevCountdown - deltaSec);
        clockDeltaSec = Math.max(0, deltaSec - prevCountdown);
        if (
          Math.ceil(state.countdownRemainingSec) !== prevCeil ||
          state.countdownRemainingSec === 0
        ) {
          stateChanged = true;
        }
      }

      if (
        state.status === 'active' &&
        state.countdownRemainingSec <= 0 &&
        tc.initialMs > 0 &&
        clockDeltaSec > 0
      ) {
        const deltaMs = Math.round(clockDeltaSec * 1000);
        if (state.turn === 'w') {
          state.clocks.whiteMs = Math.max(0, state.clocks.whiteMs - deltaMs);
          if (state.clocks.whiteMs === 0) {
            state.status = 'timeout';
            state.winner = 'b';
            stateChanged = true;
          }
        } else {
          state.clocks.blackMs = Math.max(0, state.clocks.blackMs - deltaMs);
          if (state.clocks.blackMs === 0) {
            state.status = 'timeout';
            state.winner = 'w';
            stateChanged = true;
          }
        }
      }

      // 2. Apply player inputs (emit actionResults strictly for wire-submitted input.actionId)
      for (const input of ctx.inputs) {
        const wireActionId = typeof input.actionId === 'string' ? input.actionId : undefined;
        const dedupId = wireActionId ?? input.data?.actionId;

        if (dedupId && state.processedActionIds.includes(dedupId)) {
          if (wireActionId) {
            actionResults.push({ actionId: wireActionId, status: 'applied' });
          }
          continue;
        }

        if (input.data?.type === 'request_leaderboard') {
          const sortBy = input.data.sortBy === 'seasonScore' ? 'seasonScore' : 'elo';
          const refreshed = await refreshRoomLeaderboard(dataStore, state, sortBy);
          stateChanged = true;
          if (dedupId) {
            state.processedActionIds.push(dedupId);
            if (state.processedActionIds.length > 128) state.processedActionIds.shift();
          }
          if (wireActionId) {
            actionResults.push(
              refreshed
                ? { actionId: wireActionId, status: 'applied' }
                : {
                    actionId: wireActionId,
                    status: 'rejected',
                    code: state.persistence.errorCode ?? 'LEADERBOARD_UNAVAILABLE',
                  }
            );
          }
          continue;
        }

        const applied = applyChessPlayerAction(state, input.playerId, input.data);
        if (applied.accepted) {
          if (input.data?.type === 'join_seat') {
            await hydrateJoinedSeatStats(dataStore, state, input.playerId);
          }
          stateChanged = true;
          if (dedupId) {
            state.processedActionIds.push(dedupId);
            if (state.processedActionIds.length > 128) {
              state.processedActionIds.shift();
            }
          }
          if (wireActionId) {
            actionResults.push({ actionId: wireActionId, status: 'applied' });
          }
        } else if (wireActionId) {
          actionResults.push({
            actionId: wireActionId,
            status: 'rejected',
            code: applied.reason ?? 'INVALID_ACTION',
          });
        }
      }

      // 3. Server-driven Bot seat countdown & inline deterministic move
      if (state.status === 'active' && state.countdownRemainingSec <= 0) {
        const activeSeat = state.seats[state.turn];
        if (activeSeat.kind === 'bot') {
          state.botThinkRemainingSec = Math.max(0, state.botThinkRemainingSec - clockDeltaSec);
          if (!ctx.skipInlineBotMove && state.botThinkRemainingSec <= 0) {
            const moveUci = chooseBotMoveUci(
              state.fen,
              state.botLevel ?? 'club',
              state.rngSeed ^ (state.history.length * 2654435761)
            );
            if (moveUci) {
              const res = applyChessPlayerAction(state, activeSeat.playerId, {
                type: 'move',
                uci: moveUci,
              });
              if (res.accepted) {
                stateChanged = true;
                state.botThinkRemainingSec = 0.45;
              }
            }
          }
        }
      }

      // 4. Emit Result Units v1 once & durably persist match + seat progression via platform.data
      let resultUnits: RandseedResultUnit[] | undefined;
      if (state.status !== 'active' && !state.resultEmitted) {
        state.resultEmitted = true;
        stateChanged = true;
        resultUnits = buildMatchResultUnits(state);

        const persistOutcome = await dataStore.persistMatchCompletion({
          matchId: state.matchId,
          mode: state.mode,
          timeControlId: state.timeControlId,
          status: state.status,
          winner: state.winner,
          plyCount: state.history.length,
          rated: state.rated,
          finalFen: state.fen,
          completedAtMs: ctx.serverTimeMs ?? Date.now(),
          white: {
            playerId: state.seats.w.playerId,
            kind: state.seats.w.kind,
            elo: state.seats.w.elo,
          },
          black: {
            playerId: state.seats.b.playerId,
            kind: state.seats.b.kind,
            elo: state.seats.b.elo,
          },
        });
        await applySettlementAndRefreshLeaderboard(dataStore, state, persistOutcome);
      }

      return {
        state,
        broadcasts: stateChanged
          ? [
              {
                type: 'state',
                fen: state.fen,
                status: state.status,
                persistence: state.persistence,
              },
            ]
          : [],
        persist: stateChanged,
        ...(actionResults.length > 0 ? { actionResults } : {}),
        ...(resultUnits ? { resultUnits } : {}),
      };
    },

    applyPlayerAction: applyChessPlayerAction,

    onPlayerJoin(
      playerId: string,
      state: AuthoritativeChessState
    ): PlayerEventResult<AuthoritativeChessState> {
      const next = structuredClone(state);
      if (next.seats.w.playerId === playerId) next.seats.w.connected = true;
      if (next.seats.b.playerId === playerId) next.seats.b.connected = true;
      return { state: next, joinable: false };
    },

    onPlayerLeave(
      playerId: string,
      state: AuthoritativeChessState
    ): PlayerEventResult<AuthoritativeChessState> {
      const next = structuredClone(state);
      if (next.seats.w.playerId === playerId) next.seats.w.connected = false;
      if (next.seats.b.playerId === playerId) next.seats.b.connected = false;
      return { state: next, joinable: false };
    },

    isGameOver(state: AuthoritativeChessState): GameResult {
      const over = state.status !== 'active';
      if (!over) {
        return { over: false };
      }
      const winnerPlayerId = state.winner ? state.seats[state.winner].playerId : undefined;
      return {
        over: true,
        summary: {
          ...(winnerPlayerId ? { winnerPlayerId } : {}),
          scores: {
            [state.seats.w.playerId]: state.winner === 'w' ? 1 : state.winner === null ? 0.5 : 0,
            [state.seats.b.playerId]: state.winner === 'b' ? 1 : state.winner === null ? 0.5 : 0,
          },
          durationSeconds: Math.max(0, state.clocks.lastElapsedSeconds),
          extra: {
            status: state.status,
            plyCount: state.history.length,
            durableSaved: state.persistence?.durableSaved ?? false,
          },
        },
        nextMatchPolicy: {
          mode: 'wait_for_ready',
          timeoutMs: 60_000,
        },
      };
    },

    async onCommand(
      cmd: GameCommand<Record<string, unknown>>,
      state: AuthoritativeChessState
    ): Promise<CommandResult<AuthoritativeChessState>> {
      const next = structuredClone(state);
      if (cmd.type === 'read_seat_stats' && typeof cmd.data?.playerId === 'string') {
        const res = await dataStore.readSeatStats(cmd.data.playerId);
        next.persistence = sanitizePersistenceOutcome(res.outcome);
        return {
          state: next,
          broadcasts: [
            {
              type: 'seat_stats',
              outcome: next.persistence,
              record: res.record,
            },
          ],
        };
      }
      if (cmd.type === 'read_leaderboard') {
        const sortBy = cmd.data?.sortBy === 'seasonScore' ? 'seasonScore' : 'elo';
        const limit = typeof cmd.data?.limit === 'number' ? cmd.data.limit : 35;
        const res = await dataStore.queryLeaderboard(sortBy, limit);
        next.persistence = sanitizePersistenceOutcome(res.outcome);
        if (res.outcome.status === 'ready') {
          next.leaderboardSortBy = sortBy;
          next.leaderboard = res.items;
        }
        return {
          state: next,
          broadcasts: [
            {
              type: 'leaderboard',
              outcome: next.persistence,
              sortBy,
              items: res.items,
            },
          ],
        };
      }
      if (cmd.type === 'read_recent_matches') {
        const limit = typeof cmd.data?.limit === 'number' ? cmd.data.limit : 20;
        const res = await dataStore.queryRecentMatches(limit);
        next.persistence = sanitizePersistenceOutcome(res.outcome);
        return {
          state: next,
          broadcasts: [
            {
              type: 'recent_matches',
              outcome: next.persistence,
              items: res.items,
            },
          ],
        };
      }
      return { state: next, broadcasts: [] };
    },
  } satisfies GameServer<AuthoritativeChessState, ChessActionPayload, Record<string, unknown>> & {
    applyPlayerAction: typeof applyChessPlayerAction;
  };
}

export const randseedChessGameServer = createRandseedChessGameServer();
