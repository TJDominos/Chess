import type { ChessColor, GameStatus, RoomMode, TimeControlId } from '../../src/shared/types.ts';
import type {
  ChessPlatformDataStore,
  ChessSeatStatsDoc,
  MatchCompletionPersistenceResult,
  PersistenceOutcome,
} from './chessDataStore.ts';
import { DEFAULT_LEADERBOARD_LIMIT, sanitizePersistenceOutcome } from './serverStatsSync.ts';

export interface SeatHydrationJobResult {
  playerId: string;
  outcome: PersistenceOutcome;
  stats: ChessSeatStatsDoc | null;
}

export interface LeaderboardJobResult {
  sortBy: 'elo' | 'seasonScore';
  outcome: PersistenceOutcome;
  items: ChessSeatStatsDoc[];
}

export interface SettlementJobResult {
  persistResult: MatchCompletionPersistenceResult;
  leaderboard: ChessSeatStatsDoc[] | null;
}

export interface MatchAsyncDrain {
  seatHydrations: SeatHydrationJobResult[];
  leaderboardUpdates: LeaderboardJobResult[];
  settlement: SettlementJobResult | null;
}

interface MatchInbox {
  seatHydrations: SeatHydrationJobResult[];
  leaderboardUpdates: LeaderboardJobResult[];
  settlement: SettlementJobResult | null;
  inFlightSeats: Map<string, number>;
  seatGenerations: Map<string, number>;
  inFlightLeaderboard: Set<'elo' | 'seasonScore'>;
  settlementScheduled: boolean;
}

export interface MatchSettlementJobParams {
  matchId: string;
  mode: RoomMode;
  timeControlId: TimeControlId;
  status: GameStatus;
  winner: ChessColor | null;
  plyCount: number;
  rated: boolean;
  finalFen: string;
  completedAtMs: number;
  leaderboardSortBy: 'elo' | 'seasonScore';
  white: { playerId: string; kind: 'human' | 'bot'; elo: number };
  black: { playerId: string; kind: 'human' | 'bot'; elo: number };
}

/**
 * Non-blocking background IO coordinator for RandSeed Room tick loops.
 *
 * - `tick()` and `onPlayerJoin()` NEVER `await` cloud `platform.data` reads/writes.
 * - Background jobs execute off the tick path, cache results in memory, and enqueue
 *   completed payloads into per-match inboxes drained synchronously on the next idle tick.
 */
export class RoomAsyncWorker {
  private readonly dataStore: ChessPlatformDataStore;
  private readonly inboxes = new Map<string, MatchInbox>();
  private readonly seatStatsCache = new Map<string, ChessSeatStatsDoc>();
  private readonly leaderboardCache = new Map<
    'elo' | 'seasonScore',
    { items: ChessSeatStatsDoc[]; outcome: PersistenceOutcome }
  >();
  private readonly settledMatches = new Set<string>();
  private readonly activePromises = new Set<Promise<void>>();

  constructor(dataStore: ChessPlatformDataStore) {
    this.dataStore = dataStore;
  }

  private getOrCreateInbox(matchId: string): MatchInbox {
    let inbox = this.inboxes.get(matchId);
    if (!inbox) {
      inbox = {
        seatHydrations: [],
        leaderboardUpdates: [],
        settlement: null,
        inFlightSeats: new Map(),
        seatGenerations: new Map(),
        inFlightLeaderboard: new Set(),
        settlementScheduled: false,
      };
      this.inboxes.set(matchId, inbox);
    }
    return inbox;
  }

  /**
   * Advances a player's membership generation within a match (called on leave/join)
   * so any older slow read from before departure is discarded on completion.
   */
  bumpSeatGeneration(matchId: string, playerId: string): number {
    const inbox = this.getOrCreateInbox(matchId);
    const nextGen = (inbox.seatGenerations.get(playerId) ?? 0) + 1;
    inbox.seatGenerations.set(playerId, nextGen);
    inbox.inFlightSeats.delete(playerId);
    inbox.seatHydrations = inbox.seatHydrations.filter((item) => item.playerId !== playerId);
    return nextGen;
  }

  private track(promise: Promise<void>): void {
    this.activePromises.add(promise);
    void promise.finally(() => {
      this.activePromises.delete(promise);
    });
  }

  getCachedSeatStats(playerId: string): ChessSeatStatsDoc | undefined {
    return this.seatStatsCache.get(playerId);
  }

  getCachedLeaderboard(sortBy: 'elo' | 'seasonScore'): ChessSeatStatsDoc[] | undefined {
    return this.leaderboardCache.get(sortBy)?.items;
  }

  updateCachesFromHydration(
    seatStats: Record<string, ChessSeatStatsDoc>,
    sortBy: 'elo' | 'seasonScore',
    leaderboard: ChessSeatStatsDoc[],
    outcome: PersistenceOutcome
  ): void {
    for (const [playerId, stats] of Object.entries(seatStats)) {
      this.seatStatsCache.set(playerId, stats);
    }
    if (outcome.status === 'ready') {
      this.leaderboardCache.set(sortBy, {
        items: leaderboard,
        outcome: sanitizePersistenceOutcome(outcome),
      });
    }
  }

  scheduleSeatHydration(
    matchId: string,
    playerId: string,
    options?: { force?: boolean }
  ): void {
    if (!playerId) return;
    const inbox = this.getOrCreateInbox(matchId);
    const generation = inbox.seatGenerations.get(playerId) ?? 0;
    if (inbox.inFlightSeats.get(playerId) === generation) return;

    if (!options?.force && this.seatStatsCache.has(playerId)) {
      inbox.seatHydrations.push({
        playerId,
        outcome: { status: 'ready', durableSaved: false },
        stats: this.seatStatsCache.get(playerId)!,
      });
      return;
    }

    inbox.inFlightSeats.set(playerId, generation);
    const job = this.dataStore
      .readSeatStats(playerId)
      .then((res) => {
        if ((inbox.seatGenerations.get(playerId) ?? 0) !== generation) {
          return;
        }
        const stats = res.record && !res.record.deleted ? res.record.value : null;
        if (res.outcome.status === 'ready' && stats) {
          this.seatStatsCache.set(playerId, stats);
        }
        inbox.seatHydrations.push({
          playerId,
          outcome: sanitizePersistenceOutcome(res.outcome),
          stats,
        });
      })
      .catch(() => {
        if ((inbox.seatGenerations.get(playerId) ?? 0) !== generation) {
          return;
        }
        inbox.seatHydrations.push({
          playerId,
          outcome: { status: 'error', durableSaved: false, errorCode: 'TRANSPORT_ERROR' },
          stats: null,
        });
      })
      .finally(() => {
        if (inbox.inFlightSeats.get(playerId) === generation) {
          inbox.inFlightSeats.delete(playerId);
        }
      });

    this.track(job);
  }

  scheduleLeaderboardRefresh(
    matchId: string,
    sortBy: 'elo' | 'seasonScore',
    options?: { force?: boolean }
  ): void {
    const normalized: 'elo' | 'seasonScore' = sortBy === 'seasonScore' ? 'seasonScore' : 'elo';
    const inbox = this.getOrCreateInbox(matchId);

    if (!options?.force) {
      const cached = this.leaderboardCache.get(normalized);
      if (cached) {
        inbox.leaderboardUpdates.push({
          sortBy: normalized,
          outcome: cached.outcome,
          items: cached.items,
        });
        return;
      }
    }

    if (inbox.inFlightLeaderboard.has(normalized)) return;
    inbox.inFlightLeaderboard.add(normalized);

    const job = this.dataStore
      .queryLeaderboard(normalized, DEFAULT_LEADERBOARD_LIMIT)
      .then((res) => {
        const outcome = sanitizePersistenceOutcome(res.outcome);
        if (outcome.status === 'ready') {
          this.leaderboardCache.set(normalized, { items: res.items, outcome });
        }
        inbox.leaderboardUpdates.push({
          sortBy: normalized,
          outcome,
          items: res.items,
        });
      })
      .catch(() => {
        inbox.leaderboardUpdates.push({
          sortBy: normalized,
          outcome: { status: 'error', durableSaved: false, errorCode: 'TRANSPORT_ERROR' },
          items: [],
        });
      })
      .finally(() => {
        inbox.inFlightLeaderboard.delete(normalized);
      });

    this.track(job);
  }

  scheduleMatchSettlement(params: MatchSettlementJobParams): void {
    if (this.settledMatches.has(params.matchId)) return;
    const inbox = this.getOrCreateInbox(params.matchId);
    if (inbox.settlementScheduled) return;

    inbox.settlementScheduled = true;
    const job = this.dataStore
      .persistMatchCompletion({
        matchId: params.matchId,
        mode: params.mode,
        timeControlId: params.timeControlId,
        status: params.status,
        winner: params.winner,
        plyCount: params.plyCount,
        rated: params.rated,
        finalFen: params.finalFen,
        completedAtMs: params.completedAtMs,
        white: params.white,
        black: params.black,
      })
      .then(async (persistResult) => {
        for (const [playerId, stats] of Object.entries(persistResult.settledSeatStats)) {
          this.seatStatsCache.set(playerId, stats);
        }
        let leaderboard: ChessSeatStatsDoc[] | null = null;
        if (persistResult.durableSaved) {
          this.settledMatches.add(params.matchId);
          const lbRes = await this.dataStore.queryLeaderboard(
            params.leaderboardSortBy,
            DEFAULT_LEADERBOARD_LIMIT
          );
          if (lbRes.outcome.status === 'ready') {
            leaderboard = lbRes.items;
            this.leaderboardCache.set(params.leaderboardSortBy, {
              items: lbRes.items,
              outcome: sanitizePersistenceOutcome(lbRes.outcome),
            });
          }
        }
        inbox.settlement = { persistResult, leaderboard };
      })
      .catch(() => {
        inbox.settlement = {
          persistResult: {
            status: 'error',
            durableSaved: false,
            errorCode: 'TRANSPORT_ERROR',
            settledSeatStats: {},
            settlements: [],
          },
          leaderboard: null,
        };
      })
      .finally(() => {
        inbox.settlementScheduled = false;
      });

    this.track(job);
  }

  /**
   * Synchronously drains completed background IO jobs for `matchId`. Zero `await`, O(1).
   */
  drainCompletedJobs(matchId: string): MatchAsyncDrain | null {
    const inbox = this.inboxes.get(matchId);
    if (!inbox) return null;
    if (
      inbox.seatHydrations.length === 0 &&
      inbox.leaderboardUpdates.length === 0 &&
      inbox.settlement === null
    ) {
      return null;
    }

    const drained: MatchAsyncDrain = {
      seatHydrations: inbox.seatHydrations.splice(0),
      leaderboardUpdates: inbox.leaderboardUpdates.splice(0),
      settlement: inbox.settlement,
    };
    inbox.settlement = null;
    return drained;
  }

  async flushAll(): Promise<void> {
    while (this.activePromises.size > 0) {
      await Promise.allSettled(Array.from(this.activePromises));
    }
  }

  resetAll(): void {
    this.inboxes.clear();
    this.seatStatsCache.clear();
    this.leaderboardCache.clear();
    this.settledMatches.clear();
  }
}
