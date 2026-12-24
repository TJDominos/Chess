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
  advanceAuthoritativeClock,
  BOT_THINK_DELAY_SEC,
  resolveAuthoritativeTimestampMs,
} from './clockController.ts';
import { ChessViewProjectionCache } from './playerViewProjector.ts';
import { buildChessGameManifest, buildMatchResultUnits } from './randseedManifest.ts';
import { RoomAsyncWorker } from './roomAsyncWorker.ts';
import {
  applyDrainedAsyncJobsToState,
  buildSettlementJobParams,
  computeArchiveSettlementPreview,
  hydrateSeatsAndLeaderboard,
  sanitizePersistenceOutcome,
} from './serverStatsSync.ts';
import type {
  AuthoritativeChessState,
  RandseedActionResult,
  RandseedMatchConfig,
  RandseedResultUnit,
  RandseedTickContext,
} from './types.ts';

function resolveEffectiveRoster(
  state: AuthoritativeChessState,
  players?: readonly string[]
): readonly string[] {
  if (players !== undefined) {
    return players;
  }
  const fallback: string[] = [];
  if (state.seats.w.kind === 'human') fallback.push(state.seats.w.playerId);
  if (state.seats.b.kind === 'human' && !fallback.includes(state.seats.b.playerId)) {
    fallback.push(state.seats.b.playerId);
  }
  return fallback;
}

export function createRandseedChessGameServer(
  dataStore: ChessPlatformDataStore = chessPlatformDataStore
) {
  const asyncWorker = new RoomAsyncWorker(dataStore);
  const viewCache = new ChessViewProjectionCache();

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

      // Parallel hydration on room creation (0 cloud writes, fail-closed)
      const hydrated = await hydrateSeatsAndLeaderboard(dataStore, [seat0, seat1], 'elo');
      asyncWorker.updateCachesFromHydration(
        hydrated.seatStats,
        'elo',
        hydrated.leaderboard,
        hydrated.persistence
      );

      const firstIsWhite =
        sidePref === 'white' ? true : sidePref === 'black' ? false : firstCoinFlip;

      const state: AuthoritativeChessState = {
        version: 1,
        viewRev: 1,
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
          lastServerTimeMs: 0,
          turnDeadlineServerMs: null,
        },
        history: [],
        drawOfferBy: null,
        rematchVotes: [],
        rngSeed,
        processedActionIds: [],
        countdownRemainingSec: opts.skipCountdown ? 0 : 3.0,
        botThinkRemainingSec: BOT_THINK_DELAY_SEC,
        resultEmitted: false,
        persistence: hydrated.persistence,
      };

      const playerViews = viewCache.projectForRoster(state, config.players);

      return {
        state,
        playerViews,
        joinable: mode === 'pvp' && config.players.length < 2,
      };
    },

    tick(
      ctx: RandseedTickContext,
      rawState: AuthoritativeChessState,
      players?: readonly string[]
    ): TickResult<AuthoritativeChessState> {
      const state: AuthoritativeChessState = structuredClone(rawState);
      if (typeof state.viewRev !== 'number') {
        state.viewRev = 1;
      }
      const actionResults: RandseedActionResult[] = [];
      let stateChanged = false;

      // 0. Synchronously drain completed background IO jobs (0ms, zero await!)
      const drained = asyncWorker.drainCompletedJobs(state.matchId);
      if (applyDrainedAsyncJobsToState(state, drained)) {
        stateChanged = true;
      }

      // 1. Advance authoritative clock & settle timeout BEFORE action validation
      const clockRes = advanceAuthoritativeClock(state, ctx);
      if (clockRes.stateChanged) {
        stateChanged = true;
      }

      // 2. Validate & apply player inputs atomically (zero mutation on reject)
      const seenTickActionIds = new Set<string>();
      let moveAppliedThisTick = false;
      for (const input of ctx.inputs) {
        const wireActionId = typeof input.actionId === 'string' ? input.actionId : undefined;
        if (wireActionId && seenTickActionIds.has(wireActionId)) continue;
        if (wireActionId) seenTickActionIds.add(wireActionId);

        const dedupId = wireActionId ?? input.data?.actionId;
        if (dedupId && state.processedActionIds.includes(dedupId)) {
          if (wireActionId) actionResults.push({ actionId: wireActionId, status: 'applied' });
          continue;
        }

        const inputActionType = input.data?.type ?? input.data?.action;
        if (inputActionType === 'request_leaderboard') {
          const sortBy = input.data.sortBy === 'seasonScore' ? 'seasonScore' : 'elo';
          state.leaderboardSortBy = sortBy;
          const cached = asyncWorker.getCachedLeaderboard(sortBy);
          if (cached) state.leaderboard = cached;
          asyncWorker.scheduleLeaderboardRefresh(state.matchId, sortBy, { force: true });
          stateChanged = true;
          if (dedupId) {
            state.processedActionIds.push(dedupId);
            if (state.processedActionIds.length > 128) state.processedActionIds.shift();
          }
          if (wireActionId) actionResults.push({ actionId: wireActionId, status: 'applied' });
          continue;
        }

        const beforeAction = structuredClone(state);
        const applied = applyChessPlayerAction(state, input.playerId, input.data, {
          serverTimeMs: ctx.serverTimeMs,
          requireActionGuard: true,
        });
        if (applied.accepted) {
          if (inputActionType === 'move') moveAppliedThisTick = true;
          if (inputActionType === 'join_seat') {
            asyncWorker.scheduleSeatHydration(state.matchId, input.playerId, { force: true });
          }
          stateChanged = true;
          if (dedupId) {
            state.processedActionIds.push(dedupId);
            if (state.processedActionIds.length > 128) state.processedActionIds.shift();
          }
          if (wireActionId) actionResults.push({ actionId: wireActionId, status: 'applied' });
        } else {
          Object.assign(state, beforeAction);
          if (wireActionId) {
            actionResults.push({
              actionId: wireActionId,
              status: 'rejected',
              code: applied.reason ?? 'INVALID_ACTION',
            });
          }
        }
      }

      // 3. Server-driven Bot seat countdown & inline move (never collides in same tick as human move)
      if (!moveAppliedThisTick && state.status === 'active' && state.countdownRemainingSec <= 0) {
        const activeSeat = state.seats[state.turn];
        if (activeSeat.kind === 'bot') {
          state.botThinkRemainingSec = Math.max(
            0,
            state.botThinkRemainingSec - clockRes.clockDeltaSec
          );
          if (!ctx.skipInlineBotMove && state.botThinkRemainingSec <= 0) {
            const moveUci = chooseBotMoveUci(
              state.fen,
              state.botLevel ?? 'club',
              state.rngSeed ^ (state.history.length * 2654435761)
            );
            if (moveUci) {
              const res = applyChessPlayerAction(
                state,
                activeSeat.playerId,
                { type: 'move', uci: moveUci },
                { serverTimeMs: ctx.serverTimeMs, requireActionGuard: false }
              );
              if (res.accepted) stateChanged = true;
            }
          }
        }
      }

      const roster = resolveEffectiveRoster(state, players);

      // 4. Emit Result Units v1 once & schedule non-blocking durable settlement (or recover after restart)
      let resultUnits: RandseedResultUnit[] | undefined;
      if (state.status !== 'active' && !state.resultEmitted) {
        state.resultEmitted = true;
        stateChanged = true;
        const builtUnits = buildMatchResultUnits(state, roster);
        if (builtUnits.length > 0) resultUnits = builtUnits;
        asyncWorker.scheduleMatchSettlement(
          buildSettlementJobParams(state, resolveAuthoritativeTimestampMs(state, ctx))
        );
      } else if (
        state.status !== 'active' &&
        state.resultEmitted &&
        !state.persistence?.durableSaved &&
        state.persistence?.status !== 'disabled'
      ) {
        asyncWorker.scheduleMatchSettlement(
          buildSettlementJobParams(state, resolveAuthoritativeTimestampMs(state, ctx))
        );
      }

      if (stateChanged) {
        state.viewRev += 1;
      }

      const playerViews = viewCache.projectForRoster(state, roster);

      return {
        state,
        playerViews,
        broadcasts: stateChanged
          ? [
              {
                type: 'state',
                viewRev: state.viewRev,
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
      state: AuthoritativeChessState,
      players?: readonly string[]
    ): PlayerEventResult<AuthoritativeChessState> {
      const next = structuredClone(state);
      next.viewRev = (typeof next.viewRev === 'number' ? next.viewRev : 0) + 1;
      if (next.seats.w.playerId === playerId) next.seats.w.connected = true;
      if (next.seats.b.playerId === playerId) next.seats.b.connected = true;
      asyncWorker.bumpSeatGeneration(next.matchId, playerId);
      // Non-blocking background refresh so returning players receive latest cross-room cloud Elo/stats
      asyncWorker.scheduleSeatHydration(next.matchId, playerId, { force: true });
      if (
        next.status !== 'active' &&
        next.resultEmitted &&
        !next.persistence?.durableSaved &&
        next.persistence?.status !== 'disabled'
      ) {
        const ts = resolveAuthoritativeTimestampMs(next, {
          elapsedSeconds: next.clocks.lastElapsedSeconds,
          serverTimeMs: next.clocks.lastServerTimeMs || undefined,
        });
        asyncWorker.scheduleMatchSettlement(buildSettlementJobParams(next, ts));
      }
      const roster = resolveEffectiveRoster(next, players);
      return {
        state: next,
        playerViews: viewCache.projectForRoster(next, roster),
        joinable: false,
      };
    },

    onPlayerLeave(
      playerId: string,
      state: AuthoritativeChessState,
      players?: readonly string[]
    ): PlayerEventResult<AuthoritativeChessState> {
      const next = structuredClone(state);
      next.viewRev = (typeof next.viewRev === 'number' ? next.viewRev : 0) + 1;
      if (next.seats.w.playerId === playerId) next.seats.w.connected = false;
      if (next.seats.b.playerId === playerId) next.seats.b.connected = false;
      asyncWorker.bumpSeatGeneration(next.matchId, playerId);
      const roster = resolveEffectiveRoster(next, players);
      return {
        state: next,
        playerViews: viewCache.projectForRoster(next, roster),
        joinable: false,
      };
    },

    isGameOver(state: AuthoritativeChessState): GameResult {
      const over = state.status !== 'active';
      if (!over) {
        return { over: false };
      }
      const winnerPlayerId = state.winner ? state.seats[state.winner].playerId : undefined;
      const settlement = computeArchiveSettlementPreview(state);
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
            mode: state.mode,
            rated: state.rated,
            timeControlId: state.timeControlId,
            seats: { w: state.seats.w, b: state.seats.b },
            settlement,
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
      state: AuthoritativeChessState,
      players?: readonly string[]
    ): Promise<CommandResult<AuthoritativeChessState>> {
      const next = structuredClone(state);
      next.viewRev = (typeof next.viewRev === 'number' ? next.viewRev : 0) + 1;
      const roster = resolveEffectiveRoster(next, players);

      if (cmd.type === 'read_seat_stats' && typeof cmd.data?.playerId === 'string') {
        const res = await dataStore.readSeatStats(cmd.data.playerId);
        next.persistence = sanitizePersistenceOutcome(res.outcome);
        return {
          state: next,
          playerViews: viewCache.projectForRoster(next, roster),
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
          playerViews: viewCache.projectForRoster(next, roster),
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
          playerViews: viewCache.projectForRoster(next, roster),
          broadcasts: [
            {
              type: 'recent_matches',
              outcome: next.persistence,
              items: res.items,
            },
          ],
        };
      }
      return {
        state: next,
        playerViews: viewCache.projectForRoster(next, roster),
        broadcasts: [],
      };
    },

    flushBackgroundJobs: () => asyncWorker.flushAll(),
    resetInMemoryCaches: () => {
      asyncWorker.resetAll();
      viewCache.clear();
    },
  } satisfies GameServer<AuthoritativeChessState, ChessActionPayload, Record<string, unknown>> & {
    applyPlayerAction: typeof applyChessPlayerAction;
    flushBackgroundJobs: () => Promise<void>;
    resetInMemoryCaches: () => void;
  };
}

export const randseedChessGameServer = createRandseedChessGameServer();
