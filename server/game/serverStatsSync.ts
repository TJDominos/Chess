import {
  calculatePlayerSettlement,
  DEFAULT_STARTING_ELO,
  getLeagueTierInfo,
  hydratePlayerProfile,
} from '../../src/shared/league.ts';
import { toSeatStatsKey } from '../../src/shared/seatKey.ts';
import type { ChessColor, RatingDeltaSummary, TableSeat } from '../../src/shared/types.ts';
import type {
  ChessPlatformDataStore,
  ChessSeatStatsDoc,
  MatchCompletionPersistenceResult,
  PersistenceOutcome,
} from './chessDataStore.ts';
import type { MatchAsyncDrain } from './roomAsyncWorker.ts';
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

export function makeBaselineSeatStats(playerId: string, elo: number): ChessSeatStatsDoc {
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

export function applyStatsToSeat(seat: TableSeat, stats: ChessSeatStatsDoc): void {
  if (typeof stats.elo !== 'number' || !Number.isFinite(stats.elo)) return;
  seat.elo = stats.elo;
  const tier = getLeagueTierInfo(stats.elo);
  seat.level = tier.level;
  seat.titleCode = tier.titleCode;
}

/**
 * Hydrates human seat stats and the top server leaderboard from RandSeed `platform.data`
 * in parallel. Fail-closed: never falls back to container-local files or fabricated rows.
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

  const humanSeats = seats.filter((seat) => seat.kind === 'human');
  const [seatReads, lbRes] = await Promise.all([
    Promise.all(humanSeats.map((seat) => dataStore.readSeatStats(seat.playerId))),
    dataStore.queryLeaderboard(sortBy, DEFAULT_LEADERBOARD_LIMIT),
  ]);

  for (let i = 0; i < humanSeats.length; i++) {
    const seat = humanSeats[i];
    const read = seatReads[i];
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
 * Synchronously merges completed background IO results drained from `RoomAsyncWorker`
 * into `AuthoritativeChessState`. Zero `await`; returns true if any view field changed.
 */
export function applyDrainedAsyncJobsToState(
  state: AuthoritativeChessState,
  drain: MatchAsyncDrain | null
): boolean {
  if (!drain) return false;
  let changed = false;

  for (const job of drain.seatHydrations) {
    state.persistence = sanitizePersistenceOutcome(job.outcome);
    changed = true;
    if (job.outcome.status !== 'ready') continue;
    const seat =
      state.seats.w.playerId === job.playerId
        ? state.seats.w
        : state.seats.b.playerId === job.playerId
          ? state.seats.b
          : null;
    if (job.stats) {
      state.seatStats[job.playerId] = job.stats;
      if (seat && seat.kind === 'human') {
        applyStatsToSeat(seat, job.stats);
      }
    } else if (seat && seat.kind === 'human' && !state.seatStats[job.playerId]) {
      state.seatStats[job.playerId] = makeBaselineSeatStats(job.playerId, seat.elo);
    }
  }

  for (const lbJob of drain.leaderboardUpdates) {
    state.persistence = sanitizePersistenceOutcome(lbJob.outcome);
    changed = true;
    if (lbJob.outcome.status === 'ready') {
      state.leaderboardSortBy = lbJob.sortBy;
      state.leaderboard = lbJob.items;
    }
  }

  if (drain.settlement) {
    const { persistResult, leaderboard } = drain.settlement;
    applySettlementResultSync(state, persistResult, leaderboard);
    changed = true;
  }

  return changed;
}

/**
 * Computes authoritative or deterministic preview Elo settlement deltas for finished matches
 * so RandSeed Archive `summary.extra.settlement` always carries per-player Elo changes.
 */
export function computeArchiveSettlementPreview(
  state: AuthoritativeChessState
): RatingDeltaSummary[] {
  if (Array.isArray(state.ratingSettlement) && state.ratingSettlement.length > 0) {
    return state.ratingSettlement;
  }
  if (state.status === 'active') return [];

  const summaries: RatingDeltaSummary[] = [];
  const colors: ChessColor[] = ['w', 'b'];
  for (const color of colors) {
    const seat = state.seats[color];
    if (seat.kind !== 'human') continue;
    const opp = state.seats[color === 'w' ? 'b' : 'w'];
    const stats = state.seatStats[seat.playerId] ?? makeBaselineSeatStats(seat.playerId, seat.elo);
    const profile = hydratePlayerProfile({
      playerId: seat.playerId,
      displayName: seat.displayName,
      elo: stats.elo,
      peakElo: stats.peakElo,
      seasonScore: stats.seasonScore,
      wins: stats.wins,
      draws: stats.draws,
      losses: stats.losses,
      currentStreak: stats.currentStreak,
      bestStreak: stats.bestStreak,
      ratedGamesCount: stats.ratedGames,
      updatedAt: stats.updatedAtMs,
    });
    const score: 1 | 0.5 | 0 = state.winner === null ? 0.5 : state.winner === color ? 1 : 0;
    const { summary } = calculatePlayerSettlement({
      profile,
      color,
      opponentElo: opp.elo,
      score,
      isBotOpponent: opp.kind === 'bot',
      rated: state.rated,
    });
    summaries.push(summary);
  }
  return summaries;
}

export function applySettlementResultSync(
  state: AuthoritativeChessState,
  persistRes: MatchCompletionPersistenceResult,
  refreshedLeaderboard: ChessSeatStatsDoc[] | null
): void {
  state.persistence = sanitizePersistenceOutcome(persistRes);

  for (const [playerId, stats] of Object.entries(persistRes.settledSeatStats)) {
    state.seatStats[playerId] = stats;
    if (state.seats.w.playerId === playerId) applyStatsToSeat(state.seats.w, stats);
    if (state.seats.b.playerId === playerId) applyStatsToSeat(state.seats.b, stats);
  }

  state.ratingSettlement = persistRes.settlements.length > 0 ? persistRes.settlements : null;

  if (refreshedLeaderboard) {
    state.leaderboard = refreshedLeaderboard;
  }
}

export function buildSettlementJobParams(
  state: AuthoritativeChessState,
  completedAtMs: number
) {
  return {
    matchId: state.matchId,
    mode: state.mode,
    timeControlId: state.timeControlId,
    status: state.status,
    winner: state.winner,
    plyCount: state.history.length,
    rated: state.rated,
    finalFen: state.fen,
    completedAtMs,
    leaderboardSortBy: state.leaderboardSortBy,
    white: { playerId: state.seats.w.playerId, kind: state.seats.w.kind, elo: state.seats.w.elo },
    black: { playerId: state.seats.b.playerId, kind: state.seats.b.kind, elo: state.seats.b.elo },
  };
}
