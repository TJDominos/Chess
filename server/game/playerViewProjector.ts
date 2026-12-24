import type { JsonValue } from '@randseed/server-sdk';
import {
  buildJoinSeatActionGuard,
  buildMatchControlActionGuard,
  buildMoveActionGuard,
} from '../../src/shared/actionGuard.ts';
import { INITIAL_FEN } from '../../src/shared/chessEngine.ts';
import { TIME_CONTROLS, type ChessColor } from '../../src/shared/types.ts';
import type { AuthoritativeChessState } from './types.ts';

const MAX_CACHE_ENTRIES = 64;

/**
 * Projects a single player's private view from `AuthoritativeChessState` (fail-closed).
 *
 * - Strips server-internal secrets/queues (`rngSeed`, `processedActionIds`, `botThinkRemainingSec`).
 * - Defensively tolerates partially missing fields from older snapshots without throwing.
 * - Includes explicit `viewRev` and viewer-scoped private fields so caches invalidate cleanly.
 */
export function projectStateForPlayer(
  rawState: Partial<AuthoritativeChessState> | null | undefined,
  playerId: string
): JsonValue {
  const state = (rawState && typeof rawState === 'object' ? rawState : {}) as Partial<AuthoritativeChessState>;
  const timeControlId =
    state.timeControlId && state.timeControlId in TIME_CONTROLS ? state.timeControlId : '5+0';
  const tc = TIME_CONTROLS[timeControlId];

  const whiteSeat = state.seats?.w ?? null;
  const blackSeat = state.seats?.b ?? null;
  const viewerSeatColor: ChessColor | null =
    whiteSeat?.playerId === playerId ? 'w' : blackSeat?.playerId === playerId ? 'b' : null;

  const clocks = state.clocks ?? {
    whiteMs: tc.initialMs,
    blackMs: tc.initialMs,
    lastElapsedSeconds: 0,
    lastServerTimeMs: 0,
    turnDeadlineServerMs: null,
  };

  const seatStatsMap =
    state.seatStats && typeof state.seatStats === 'object' ? state.seatStats : {};
  const viewerStats = seatStatsMap[playerId] ?? null;

  const persistence = state.persistence ?? {
    status: 'unavailable' as const,
    durableSaved: false,
    errorCode: undefined,
    matchRecordRevision: undefined,
  };
  const safePersistence: Record<string, JsonValue> = {
    status: persistence.status,
    durableSaved: Boolean(persistence.durableSaved),
    ...(persistence.errorCode ? { errorCode: persistence.errorCode } : {}),
    ...(persistence.matchRecordRevision !== undefined
      ? { matchRecordRevision: persistence.matchRecordRevision }
      : {}),
  };

  const drawOfferBy: ChessColor | null =
    state.drawOfferBy === 'w' || state.drawOfferBy === 'b' ? state.drawOfferBy : null;
  const drawOfferedToViewer =
    state.status === 'active' &&
    viewerSeatColor !== null &&
    drawOfferBy !== null &&
    drawOfferBy !== viewerSeatColor;

  const viewRev = typeof state.viewRev === 'number' && Number.isFinite(state.viewRev) ? state.viewRev : 0;
  const matchId = typeof state.matchId === 'string' ? state.matchId : '';
  const fen = typeof state.fen === 'string' ? state.fen : INITIAL_FEN;
  const turn: ChessColor = state.turn === 'b' ? 'b' : 'w';
  const status = typeof state.status === 'string' ? state.status : 'active';
  const history = Array.isArray(state.history) ? state.history : [];
  const countdownRemainingSec =
    typeof state.countdownRemainingSec === 'number' ? state.countdownRemainingSec : 0;
  const whitePlayerId = whiteSeat?.playerId ?? '';
  const blackPlayerId = blackSeat?.playerId ?? '';

  const canActMove =
    status === 'active' &&
    countdownRemainingSec <= 0 &&
    drawOfferBy === null &&
    viewerSeatColor !== null &&
    turn === viewerSeatColor;
  const canJoinWhite = status === 'active' && Boolean(whiteSeat && whiteSeat.kind !== 'human');
  const canJoinBlack = status === 'active' && Boolean(blackSeat && blackSeat.kind !== 'human');
  const canResign = status === 'active' && viewerSeatColor !== null;
  const canOfferDraw = status === 'active' && viewerSeatColor !== null && drawOfferBy !== viewerSeatColor;

  const actionGuards: Record<string, JsonValue> = {
    move: canActMove
      ? buildMoveActionGuard({
          matchId,
          ply: history.length,
          fen,
          turn,
          seatPlayerId: playerId,
        })
      : null,
    join_seat:
      canJoinWhite || canJoinBlack
        ? buildJoinSeatActionGuard({
            matchId,
            ply: history.length,
            whitePlayerId,
            blackPlayerId,
          })
        : null,
    join_seat_w: canJoinWhite
      ? buildJoinSeatActionGuard({
          matchId,
          seat: 'w',
          ply: history.length,
          whitePlayerId,
          blackPlayerId,
        })
      : null,
    join_seat_b: canJoinBlack
      ? buildJoinSeatActionGuard({
          matchId,
          seat: 'b',
          ply: history.length,
          whitePlayerId,
          blackPlayerId,
        })
      : null,
    resign: canResign
      ? buildMatchControlActionGuard({
          matchId,
          action: 'resign',
          ply: history.length,
          status,
          drawOfferBy,
          seatPlayerId: playerId,
        })
      : null,
    offer_draw: canOfferDraw
      ? buildMatchControlActionGuard({
          matchId,
          action: 'offer_draw',
          ply: history.length,
          status,
          drawOfferBy,
          seatPlayerId: playerId,
        })
      : null,
    accept_draw: drawOfferedToViewer
      ? buildMatchControlActionGuard({
          matchId,
          action: 'accept_draw',
          ply: history.length,
          status,
          drawOfferBy,
          seatPlayerId: playerId,
        })
      : null,
    decline_draw: drawOfferedToViewer
      ? buildMatchControlActionGuard({
          matchId,
          action: 'decline_draw',
          ply: history.length,
          status,
          drawOfferBy,
          seatPlayerId: playerId,
        })
      : null,
  };

  return {
    version: typeof state.version === 'number' ? state.version : 1,
    viewRev,
    matchId,
    mode: state.mode === 'pvp' ? 'pvp' : 'bot',
    rated: state.rated !== false,
    botLevel: state.botLevel ?? null,
    timeControlId,
    initialFen: typeof state.initialFen === 'string' ? state.initialFen : INITIAL_FEN,
    fen,
    turn,
    status,
    winner: state.winner === 'w' || state.winner === 'b' ? state.winner : null,
    seats: {
      w: (whiteSeat ?? null) as unknown as JsonValue,
      b: (blackSeat ?? null) as unknown as JsonValue,
    },
    seatStats: seatStatsMap as unknown as JsonValue,
    viewerStats: (viewerStats ?? null) as unknown as JsonValue,
    viewerPlayerId: playerId,
    viewerSeatColor,
    drawOfferedToViewer,
    actionGuards,
    leaderboard: (Array.isArray(state.leaderboard) ? state.leaderboard : []) as unknown as JsonValue,
    leaderboardSortBy: state.leaderboardSortBy === 'seasonScore' ? 'seasonScore' : 'elo',
    ratingSettlement: (Array.isArray(state.ratingSettlement)
      ? state.ratingSettlement
      : null) as unknown as JsonValue,
    clocks: {
      whiteMs: typeof clocks.whiteMs === 'number' ? clocks.whiteMs : tc.initialMs,
      blackMs: typeof clocks.blackMs === 'number' ? clocks.blackMs : tc.initialMs,
      lastElapsedSeconds:
        typeof clocks.lastElapsedSeconds === 'number' ? clocks.lastElapsedSeconds : 0,
      lastServerTimeMs:
        typeof clocks.lastServerTimeMs === 'number' ? clocks.lastServerTimeMs : 0,
      turnDeadlineServerMs:
        typeof clocks.turnDeadlineServerMs === 'number' ? clocks.turnDeadlineServerMs : null,
    },
    history: history as unknown as JsonValue,
    drawOfferBy,
    rematchVotes: Array.isArray(state.rematchVotes) ? state.rematchVotes : [],
    countdownRemainingSec,
    resultEmitted: Boolean(state.resultEmitted),
    persistence: safePersistence,
  };
}

/**
 * Explicit versioned view projection cache keyed by `(matchId, viewRev, activeRoster, statsFingerprint)`.
 * Guarantees private views are projected ONLY for the authoritative active roster.
 */
export class ChessViewProjectionCache {
  private readonly cache = new Map<string, Record<string, JsonValue>>();

  projectForRoster(
    state: AuthoritativeChessState,
    players: readonly string[]
  ): Record<string, JsonValue> {
    const rosterKey = players.join(',');
    const clockKey = `${state.clocks.whiteMs}:${state.clocks.blackMs}:${Math.ceil(state.countdownRemainingSec)}`;
    const cacheKey = `${state.matchId}|v${state.viewRev}|c:${clockKey}|lb:${state.leaderboardSortBy}:${state.leaderboard.length}|r:${rosterKey}`;
    const hit = this.cache.get(cacheKey);
    if (hit) {
      return hit;
    }

    const views: Record<string, JsonValue> = {};
    for (const playerId of players) {
      views[playerId] = projectStateForPlayer(state, playerId);
    }

    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(cacheKey, views);
    return views;
  }

  clear(): void {
    this.cache.clear();
  }
}
