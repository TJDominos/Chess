import { DEFAULT_STARTING_ELO, getLeagueTierInfo } from '../../src/shared/league.ts';
import { toSeatStatsKey } from '../../src/shared/seatKey.ts';
import type { TableSeat } from '../../src/shared/types.ts';
import type {
  ChessPlatformDataStore,
  ChessSeatStatsDoc,
  MatchCompletionPersistenceResult,
  PersistenceOutcome,
} from './chessDataStore.ts';
import type { AuthoritativeChessState } from './types.ts';

export const DEFAULT_LEADERBOARD_LIMIT = 35;

export function sanitizePersistenceOutcome(outcome: PersistenceOutcome): PersistenceOutcome {
  return {
    status: outcome.status,
    durableSaved: outcome.durableSaved,
    ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
    ...(outcome.matchRecordRevision !== undefined
      ? { matchRecordRevision: outcome.matchRecordRevision }
      : {}),
  };
}

function makeBaselineSeatStats(playerId: string, elo: number): ChessSeatStatsDoc {
  const safeElo = Number.isFinite(elo) ? Math.trunc(elo) : DEFAULT_STARTING_ELO;
  return {
    seatKey: toSeatStatsKey(playerId),
    elo: safeElo,
    peakElo: safeElo,
    seasonScore: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    ratedGames: 0,
    currentStreak: 0,
    bestStreak: 0,
    lastMatchId: '',
    updatedAtMs: 0,
  };
}

function applyStatsToSeat(seat: TableSeat, stats: ChessSeatStatsDoc): void {
  if (typeof stats.elo !== 'number' || !Number.isFinite(stats.elo)) return;
  seat.elo = stats.elo;
  const tier = getLeagueTierInfo(stats.elo);
  seat.level = tier.level;
  seat.titleCode = tier.titleCode;
}

/**
 * Hydrates human seat stats and the top server leaderboard from RandSeed `platform.data`.
 * Fail-closed: never falls back to container-local files or fabricated leaderboard rows.
 */
export async function hydrateSeatsAndLeaderboard(
  dataStore: ChessPlatformDataStore,
  seats: TableSeat[],
  sortBy: 'elo' | 'seasonScore' = 'elo'
): Promise<{
  persistence: PersistenceOutcome;
  seatStats: Record<string, ChessSeatStatsDoc>;
  leaderboard: ChessSeatStatsDoc[];
}> {
  const seatStats: Record<string, ChessSeatStatsDoc> = {};
  let leaderboard: ChessSeatStatsDoc[] = [];

  let persistence: PersistenceOutcome = await dataStore.ensureSchemas();
  if (persistence.status !== 'ready') {
    return {
      persistence: sanitizePersistenceOutcome(persistence),
      seatStats,
      leaderboard,
    };
  }

  for (const seat of seats) {
    if (seat.kind !== 'human') continue;
    const read = await dataStore.readSeatStats(seat.playerId);
    persistence = read.outcome;
    if (read.outcome.status !== 'ready') {
      return {
        persistence: sanitizePersistenceOutcome(persistence),
        seatStats,
        leaderboard,
      };
    }
    const stats = read.record && !read.record.deleted ? read.record.value : null;
    if (stats) {
      applyStatsToSeat(seat, stats);
      seatStats[seat.playerId] = stats;
    } else {
      seatStats[seat.playerId] = makeBaselineSeatStats(seat.playerId, seat.elo);
    }
  }

  const lbRes = await dataStore.queryLeaderboard(sortBy, DEFAULT_LEADERBOARD_LIMIT);
  if (lbRes.outcome.status === 'ready') {
    leaderboard = lbRes.items;
  } else {
    persistence = lbRes.outcome;
  }

  return {
    persistence: sanitizePersistenceOutcome(persistence),
    seatStats,
    leaderboard,
  };
}

/**
 * Hydrates a newly seated human player's persisted stats from `platform.data` after `join_seat`.
 */
export async function hydrateJoinedSeatStats(
  dataStore: ChessPlatformDataStore,
  state: AuthoritativeChessState,
  playerId: string
): Promise<void> {
  if (state.seatStats[playerId]) return;
  const seat =
    state.seats.w.playerId === playerId
      ? state.seats.w
      : state.seats.b.playerId === playerId
        ? state.seats.b
        : null;
  if (!seat || seat.kind !== 'human') return;

  const read = await dataStore.readSeatStats(playerId);
  if (read.outcome.status !== 'ready') {
    state.persistence = sanitizePersistenceOutcome(read.outcome);
    return;
  }
  const stats = read.record && !read.record.deleted ? read.record.value : null;
  if (stats) {
    applyStatsToSeat(seat, stats);
    state.seatStats[playerId] = stats;
  } else {
    state.seatStats[playerId] = makeBaselineSeatStats(playerId, seat.elo);
  }
}

/**
 * Applies server-persisted match settlement to authoritative state & refreshes the leaderboard.
 */
export async function applySettlementAndRefreshLeaderboard(
  dataStore: ChessPlatformDataStore,
  state: AuthoritativeChessState,
  persistRes: MatchCompletionPersistenceResult
): Promise<void> {
  state.persistence = sanitizePersistenceOutcome(persistRes);

  for (const [playerId, stats] of Object.entries(persistRes.settledSeatStats)) {
    state.seatStats[playerId] = stats;
    if (state.seats.w.playerId === playerId) applyStatsToSeat(state.seats.w, stats);
    if (state.seats.b.playerId === playerId) applyStatsToSeat(state.seats.b, stats);
  }

  state.ratingSettlement = persistRes.settlements.length > 0 ? persistRes.settlements : null;

  if (persistRes.durableSaved) {
    const lbRes = await dataStore.queryLeaderboard(
      state.leaderboardSortBy,
      DEFAULT_LEADERBOARD_LIMIT
    );
    if (lbRes.outcome.status === 'ready') {
      state.leaderboard = lbRes.items;
    }
  }
}

/**
 * Refreshes `state.leaderboard` on demand from `platform.data` using the requested sort index.
 */
export async function refreshRoomLeaderboard(
  dataStore: ChessPlatformDataStore,
  state: AuthoritativeChessState,
  sortBy: 'elo' | 'seasonScore'
): Promise<boolean> {
  const normalizedSort: 'elo' | 'seasonScore' = sortBy === 'seasonScore' ? 'seasonScore' : 'elo';
  const lbRes = await dataStore.queryLeaderboard(normalizedSort, DEFAULT_LEADERBOARD_LIMIT);
  state.persistence = sanitizePersistenceOutcome(lbRes.outcome);
  if (lbRes.outcome.status !== 'ready') {
    return false;
  }
  state.leaderboardSortBy = normalizedSort;
  state.leaderboard = lbRes.items;
  return true;
}
