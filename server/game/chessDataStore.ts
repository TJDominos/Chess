import {
  PlatformClient,
  type GameDataRecord,
  type GameDataWriteReceipt,
  type PlatformClientOptions,
} from '@randseed/server-sdk';
import {
  calculatePlayerSettlement,
  DEFAULT_STARTING_ELO,
  hydratePlayerProfile,
} from '../../src/shared/league.ts';
import { safeDataInt, safeDataToken, toSeatStatsKey } from '../../src/shared/seatKey.ts';
import type {
  ChessColor,
  GameStatus,
  RatingDeltaSummary,
  RoomMode,
  TimeControlId,
} from '../../src/shared/types.ts';
import {
  CHESS_MATCH_RECORD_SCHEMA,
  CHESS_MATCH_RECORDS_COLLECTION,
  CHESS_SEAT_STATS_COLLECTION,
  CHESS_SEAT_STATS_SCHEMA,
  classifyDataError,
  type ChessMatchRecordDoc,
  type ChessSeatStatsDoc,
  type MatchCompletionPersistenceResult,
  type PersistenceOutcome,
} from './chessDataSchema.ts';

export {
  CHESS_MATCH_RECORD_SCHEMA,
  CHESS_MATCH_RECORDS_COLLECTION,
  CHESS_SEAT_STATS_COLLECTION,
  CHESS_SEAT_STATS_SCHEMA,
  classifyDataError,
  toSeatStatsKey,
  type ChessMatchRecordDoc,
  type ChessSeatStatsDoc,
  type MatchCompletionPersistenceResult,
  type PersistenceOutcome,
};

/**
 * Trusted Room-Server persistence adapter backed exclusively by `@randseed/server-sdk`
 * `PlatformClient.data` (`platform.data` protocol v1).
 *
 * - Never falls back to in-memory or container-local SQLite files.
 * - Never treats a failed `get()` as a missing record (`revision: 0`).
 * - Treats `GAME_DATA_DISABLED` (503) as non-retryable operator misconfiguration.
 * - Treats `PlatformDataTransportError` as unknown outcome without mutating payload/revision.
 * - Reconciles `DATA_REVISION_CONFLICT` (409) by rereading the latest record & idempotency marker.
 */
export class ChessPlatformDataStore {
  private readonly platform: PlatformClient;
  private schemasRegistered = false;
  private permanentlyDisabled = false;

  constructor(options?: PlatformClientOptions) {
    const envVhost = process.env.RANDSEED_PLATFORM_DATA_URL?.trim();
    const resolvedOptions: PlatformClientOptions = {
      ...options,
      vhostMap: {
        ...(envVhost ? { 'platform.data': envVhost } : {}),
        ...(options?.vhostMap ?? {}),
      },
    };
    this.platform = new PlatformClient(resolvedOptions);
  }

  async ensureSchemas(): Promise<PersistenceOutcome> {
    if (this.permanentlyDisabled) {
      return { status: 'disabled', durableSaved: false, errorCode: 'GAME_DATA_DISABLED' };
    }
    if (this.schemasRegistered) {
      return { status: 'ready', durableSaved: false };
    }
    try {
      await this.platform.data.registerSchema(
        CHESS_MATCH_RECORDS_COLLECTION,
        CHESS_MATCH_RECORD_SCHEMA
      );
      await this.platform.data.registerSchema(
        CHESS_SEAT_STATS_COLLECTION,
        CHESS_SEAT_STATS_SCHEMA
      );
      this.schemasRegistered = true;
      return { status: 'ready', durableSaved: false };
    } catch (error) {
      const info = classifyDataError(error);
      if (info.status === 'disabled') {
        this.permanentlyDisabled = true;
      }
      return { status: info.status, durableSaved: false, errorCode: info.code };
    }
  }

  async readSeatStats(playerId: string): Promise<{
    outcome: PersistenceOutcome;
    record: GameDataRecord<ChessSeatStatsDoc> | null;
  }> {
    const schemaCheck = await this.ensureSchemas();
    if (schemaCheck.status !== 'ready') {
      return { outcome: schemaCheck, record: null };
    }
    try {
      const record = await this.platform.data.get<ChessSeatStatsDoc>(
        CHESS_SEAT_STATS_COLLECTION,
        toSeatStatsKey(playerId)
      );
      return { outcome: { status: 'ready', durableSaved: false }, record };
    } catch (error) {
      const info = classifyDataError(error);
      if (info.status === 'disabled') this.permanentlyDisabled = true;
      return {
        outcome: { status: info.status, durableSaved: false, errorCode: info.code },
        record: null,
      };
    }
  }

  async persistMatchCompletion(params: {
    matchId: string;
    mode: RoomMode;
    timeControlId: TimeControlId;
    status: GameStatus;
    winner: ChessColor | null;
    plyCount: number;
    rated: boolean;
    finalFen: string;
    completedAtMs: number;
    white: { playerId: string; kind: 'human' | 'bot'; elo: number };
    black: { playerId: string; kind: 'human' | 'bot'; elo: number };
  }): Promise<MatchCompletionPersistenceResult> {
    const schemaCheck = await this.ensureSchemas();
    if (schemaCheck.status !== 'ready') {
      return { ...schemaCheck, settledSeatStats: {}, settlements: [] };
    }

    const safeMatchId = safeDataToken(params.matchId, 64);
    const matchDoc: ChessMatchRecordDoc = {
      matchId: safeMatchId,
      mode: params.mode,
      timeControlId: params.timeControlId,
      status: params.status,
      winnerColor: params.winner ?? 'draw',
      plyCount: safeDataInt(params.plyCount),
      rated: Boolean(params.rated),
      completedAtMs: safeDataInt(params.completedAtMs),
      finalFen: params.finalFen.slice(0, 128),
    };

    // 1. Write immutable completed match record (idempotent by matchId with CAS reread)
    let matchRecordRevision: number | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const existing = await this.platform.data.get<ChessMatchRecordDoc>(
          CHESS_MATCH_RECORDS_COLLECTION,
          safeMatchId
        );
        if (existing && !existing.deleted && existing.value) {
          matchRecordRevision = existing.revision;
          break;
        }
        const expectedRevision = existing ? existing.revision : 0;
        const receipt: GameDataWriteReceipt = await this.platform.data.put<ChessMatchRecordDoc>({
          idempotencyKey: `match:${safeMatchId}:r${expectedRevision}`,
          collection: CHESS_MATCH_RECORDS_COLLECTION,
          id: safeMatchId,
          expectedRevision,
          value: matchDoc,
        });
        matchRecordRevision = receipt.items[0]?.revision;
        break;
      } catch (error) {
        const info = classifyDataError(error);
        if (info.status === 'conflict' && attempt === 0) {
          continue;
        }
        if (info.status === 'disabled') this.permanentlyDisabled = true;
        return {
          status: info.status,
          durableSaved: false,
          errorCode: info.code,
          settledSeatStats: {},
          settlements: [],
        };
      }
    }

    // 2. Reconcile & persist each human seat's durable progression stats via CAS
    const participants: Array<{
      seat: { playerId: string; kind: 'human' | 'bot'; elo: number };
      color: ChessColor;
      score: 1 | 0.5 | 0;
      opponent: { kind: 'human' | 'bot'; elo: number };
    }> = [
      {
        seat: params.white,
        color: 'w',
        score: params.winner === 'w' ? 1 : params.winner === 'b' ? 0 : 0.5,
        opponent: params.black,
      },
      {
        seat: params.black,
        color: 'b',
        score: params.winner === 'b' ? 1 : params.winner === 'w' ? 0 : 0.5,
        opponent: params.white,
      },
    ];

    const settledSeatStats: Record<string, ChessSeatStatsDoc> = {};
    const settlements: RatingDeltaSummary[] = [];

    for (const p of participants) {
      if (p.seat.kind !== 'human') continue;
      const seatRes = await this.settleHumanSeatWithCas({
        matchId: safeMatchId,
        playerId: p.seat.playerId,
        color: p.color,
        score: p.score,
        opponentElo: p.opponent.elo,
        isBotOpponent: p.opponent.kind === 'bot',
        rated: params.rated,
        completedAtMs: safeDataInt(params.completedAtMs),
      });
      if (!seatRes.outcome.durableSaved) {
        return { ...seatRes.outcome, settledSeatStats, settlements };
      }
      if (seatRes.stats) {
        settledSeatStats[p.seat.playerId] = seatRes.stats;
      }
      if (seatRes.delta) {
        settlements.push(seatRes.delta);
      }
    }

    return {
      status: 'saved',
      durableSaved: true,
      ...(matchRecordRevision !== undefined ? { matchRecordRevision } : {}),
      settledSeatStats,
      settlements,
    };
  }

  async queryLeaderboard(
    sortBy: 'elo' | 'seasonScore' = 'elo',
    limit = 35
  ): Promise<{
    outcome: PersistenceOutcome;
    items: ChessSeatStatsDoc[];
  }> {
    const schemaCheck = await this.ensureSchemas();
    if (schemaCheck.status !== 'ready') {
      return { outcome: schemaCheck, items: [] };
    }
    try {
      const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
      const orderField = sortBy === 'seasonScore' ? 'seasonScore' : 'elo';
      const res = await this.platform.data.query<ChessSeatStatsDoc>({
        collection: CHESS_SEAT_STATS_COLLECTION,
        orderBy: { field: orderField, direction: 'desc' },
        limit: safeLimit,
      });
      const items: ChessSeatStatsDoc[] = [];
      for (const rec of res.items) {
        if (!rec.deleted && rec.value && typeof rec.value.seatKey === 'string') {
          items.push(rec.value);
        }
      }
      return { outcome: { status: 'ready', durableSaved: false }, items };
    } catch (error) {
      const info = classifyDataError(error);
      if (info.status === 'disabled') this.permanentlyDisabled = true;
      return {
        outcome: { status: info.status, durableSaved: false, errorCode: info.code },
        items: [],
      };
    }
  }

  async queryRecentMatches(limit = 20): Promise<{
    outcome: PersistenceOutcome;
    items: GameDataRecord<ChessMatchRecordDoc>[];
  }> {
    const schemaCheck = await this.ensureSchemas();
    if (schemaCheck.status !== 'ready') {
      return { outcome: schemaCheck, items: [] };
    }
    try {
      const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
      const res = await this.platform.data.query<ChessMatchRecordDoc>({
        collection: CHESS_MATCH_RECORDS_COLLECTION,
        orderBy: { field: 'completedAtMs', direction: 'desc' },
        limit: safeLimit,
      });
      return { outcome: { status: 'ready', durableSaved: false }, items: res.items };
    } catch (error) {
      const info = classifyDataError(error);
      if (info.status === 'disabled') this.permanentlyDisabled = true;
      return {
        outcome: { status: info.status, durableSaved: false, errorCode: info.code },
        items: [],
      };
    }
  }

  private async settleHumanSeatWithCas(params: {
    matchId: string;
    playerId: string;
    color: ChessColor;
    score: 1 | 0.5 | 0;
    opponentElo: number;
    isBotOpponent: boolean;
    rated: boolean;
    completedAtMs: number;
  }): Promise<{
    outcome: PersistenceOutcome;
    stats: ChessSeatStatsDoc | null;
    delta: RatingDeltaSummary | null;
  }> {
    const seatKey = toSeatStatsKey(params.playerId);

    for (let attempt = 0; attempt < 3; attempt++) {
      let existing: GameDataRecord<ChessSeatStatsDoc> | null;
      try {
        existing = await this.platform.data.get<ChessSeatStatsDoc>(
          CHESS_SEAT_STATS_COLLECTION,
          seatKey
        );
      } catch (error) {
        const info = classifyDataError(error);
        if (info.status === 'disabled') this.permanentlyDisabled = true;
        return {
          outcome: { status: info.status, durableSaved: false, errorCode: info.code },
          stats: null,
          delta: null,
        };
      }

      // Already settled durably for this exact matchId — idempotent no-op
      if (existing && !existing.deleted && existing.value?.lastMatchId === params.matchId) {
        return {
          outcome: { status: 'saved', durableSaved: true },
          stats: existing.value,
          delta: null,
        };
      }

      const prev = existing && !existing.deleted ? existing.value : null;
      const expectedRevision = existing ? existing.revision : 0;

      const baseProfile = hydratePlayerProfile({
        playerId: params.playerId,
        displayName: seatKey,
        elo: prev?.elo ?? DEFAULT_STARTING_ELO,
        peakElo: prev?.peakElo ?? DEFAULT_STARTING_ELO,
        seasonScore: prev?.seasonScore ?? 0,
        wins: prev?.wins ?? 0,
        draws: prev?.draws ?? 0,
        losses: prev?.losses ?? 0,
        currentStreak: prev?.currentStreak ?? 0,
        bestStreak: prev?.bestStreak ?? 0,
        ratedGamesCount: prev?.ratedGames ?? 0,
        updatedAt: prev?.updatedAtMs ?? params.completedAtMs,
      });

      const { nextProfile, summary } = calculatePlayerSettlement({
        profile: baseProfile,
        color: params.color,
        opponentElo: params.opponentElo,
        score: params.score,
        isBotOpponent: params.isBotOpponent,
        rated: params.rated,
      });

      const nextDoc: ChessSeatStatsDoc = {
        seatKey,
        elo: safeDataInt(nextProfile.elo),
        peakElo: safeDataInt(nextProfile.peakElo),
        seasonScore: safeDataInt(nextProfile.seasonScore),
        wins: safeDataInt(nextProfile.wins),
        draws: safeDataInt(nextProfile.draws),
        losses: safeDataInt(nextProfile.losses),
        ratedGames: safeDataInt(nextProfile.ratedGamesCount),
        currentStreak: safeDataInt(nextProfile.currentStreak),
        bestStreak: safeDataInt(nextProfile.bestStreak),
        lastMatchId: params.matchId,
        updatedAtMs: safeDataInt(params.completedAtMs),
      };

      try {
        await this.platform.data.put<ChessSeatStatsDoc>({
          idempotencyKey: `settle:${safeDataToken(params.matchId, 48)}:${safeDataToken(seatKey, 40)}:r${expectedRevision}`,
          collection: CHESS_SEAT_STATS_COLLECTION,
          id: seatKey,
          expectedRevision,
          value: nextDoc,
        });
        return {
          outcome: { status: 'saved', durableSaved: true },
          stats: nextDoc,
          delta: summary,
        };
      } catch (error) {
        const info = classifyDataError(error);
        if (info.status === 'conflict' && attempt < 2) {
          // 409 DATA_REVISION_CONFLICT -> loop rereads fresh record and reconciles intent
          continue;
        }
        if (info.status === 'disabled') this.permanentlyDisabled = true;
        return {
          outcome: { status: info.status, durableSaved: false, errorCode: info.code },
          stats: null,
          delta: null,
        };
      }
    }

    return {
      outcome: { status: 'conflict', durableSaved: false, errorCode: 'DATA_REVISION_CONFLICT' },
      stats: null,
      delta: null,
    };
  }
}

export const chessPlatformDataStore = new ChessPlatformDataStore();
