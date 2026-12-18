import {
  PlatformClient,
  PlatformDataError,
  PlatformDataTransportError,
  type GameDataRecord,
  type GameDataSchema,
  type GameDataWriteReceipt,
  type PlatformClientOptions,
} from '@randseed/server-sdk';
import {
  calculatePlayerSettlement,
  DEFAULT_STARTING_ELO,
  hydratePlayerProfile,
} from '../../src/shared/league.ts';
import type { ChessColor, GameStatus, RoomMode, TimeControlId } from '../../src/shared/types.ts';

export const CHESS_MATCH_RECORDS_COLLECTION = 'chess_match_records';
export const CHESS_SEAT_STATS_COLLECTION = 'chess_seat_stats';

/**
 * Forward-only v1 schema for immutable completed match records in `platform.data`.
 * Contains strictly game-authored public match data (no profiles, principals, or secrets).
 */
export const CHESS_MATCH_RECORD_SCHEMA: GameDataSchema = {
  version: 1,
  fields: {
    matchId: 'string',
    mode: 'string',
    timeControlId: 'string',
    status: 'string',
    winnerColor: 'string',
    plyCount: 'number',
    rated: 'boolean',
    completedAtMs: 'number',
    finalFen: 'string',
  },
  indexes: ['mode', 'completedAtMs', 'timeControlId'],
  compoundIndexes: [['mode', 'completedAtMs']],
};

/**
 * Forward-only v1 schema for durable gameplay progression & rating counters in `platform.data`.
 * Keyed by opaque sanitized seat key; stores zero display names, principals, or PII.
 */
export const CHESS_SEAT_STATS_SCHEMA: GameDataSchema = {
  version: 1,
  fields: {
    seatKey: 'string',
    elo: 'number',
    peakElo: 'number',
    seasonScore: 'number',
    wins: 'number',
    draws: 'number',
    losses: 'number',
    ratedGames: 'number',
    currentStreak: 'number',
    bestStreak: 'number',
    lastMatchId: 'string',
    updatedAtMs: 'number',
  },
  indexes: ['elo', 'seasonScore', 'updatedAtMs'],
};

export interface ChessMatchRecordDoc {
  [key: string]: string | number | boolean;
  matchId: string;
  mode: RoomMode;
  timeControlId: TimeControlId;
  status: GameStatus;
  winnerColor: 'w' | 'b' | 'draw';
  plyCount: number;
  rated: boolean;
  completedAtMs: number;
  finalFen: string;
}

export interface ChessSeatStatsDoc {
  [key: string]: string | number | boolean;
  seatKey: string;
  elo: number;
  peakElo: number;
  seasonScore: number;
  wins: number;
  draws: number;
  losses: number;
  ratedGames: number;
  currentStreak: number;
  bestStreak: number;
  lastMatchId: string;
  updatedAtMs: number;
}

export interface PersistenceOutcome {
  status: 'ready' | 'saved' | 'disabled' | 'unavailable' | 'conflict' | 'error';
  durableSaved: boolean;
  errorCode?: string;
  matchRecordRevision?: number;
}

function safeToken(raw: string, maxLen: number): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._:-]/g, '_').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : 'x';
}

function safeInt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const n = Math.trunc(value);
  return Object.is(n, -0) || n === 0 ? 0 : n;
}

export function toSeatStatsKey(playerId: string): string {
  return `seat_${safeToken(playerId, 56)}`;
}

export function classifyDataError(error: unknown): {
  status: PersistenceOutcome['status'];
  code: string;
  retryable: boolean;
} {
  if (error instanceof PlatformDataError) {
    if (error.code === 'GAME_DATA_DISABLED') {
      return { status: 'disabled', code: 'GAME_DATA_DISABLED', retryable: false };
    }
    if (error.code === 'DATA_REVISION_CONFLICT') {
      return { status: 'conflict', code: 'DATA_REVISION_CONFLICT', retryable: false };
    }
    if (
      error.code === 'GAME_DATA_UNAVAILABLE' ||
      error.code === 'GAME_DATA_SCOPE_UNAVAILABLE' ||
      error.code === 'GAME_DATA_RETIRED'
    ) {
      return { status: 'unavailable', code: error.code, retryable: error.retryable };
    }
    return { status: 'error', code: error.code, retryable: error.retryable };
  }
  if (error instanceof PlatformDataTransportError) {
    return { status: 'unavailable', code: error.code, retryable: false };
  }
  return { status: 'error', code: 'GAME_DATA_UNKNOWN_ERROR', retryable: false };
}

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
  }): Promise<PersistenceOutcome> {
    const schemaCheck = await this.ensureSchemas();
    if (schemaCheck.status !== 'ready') {
      return schemaCheck;
    }

    const safeMatchId = safeToken(params.matchId, 64);
    const matchDoc: ChessMatchRecordDoc = {
      matchId: safeMatchId,
      mode: params.mode,
      timeControlId: params.timeControlId,
      status: params.status,
      winnerColor: params.winner ?? 'draw',
      plyCount: safeInt(params.plyCount),
      rated: Boolean(params.rated),
      completedAtMs: safeInt(params.completedAtMs),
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
        return { status: info.status, durableSaved: false, errorCode: info.code };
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
        completedAtMs: safeInt(params.completedAtMs),
      });
      if (!seatRes.durableSaved) {
        return seatRes;
      }
    }

    return {
      status: 'saved',
      durableSaved: true,
      ...(matchRecordRevision !== undefined ? { matchRecordRevision } : {}),
    };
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
  }): Promise<PersistenceOutcome> {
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
        return { status: info.status, durableSaved: false, errorCode: info.code };
      }

      // Already settled durably for this exact matchId — idempotent no-op
      if (existing && !existing.deleted && existing.value?.lastMatchId === params.matchId) {
        return { status: 'saved', durableSaved: true };
      }

      const prev = existing && !existing.deleted ? existing.value : null;
      const expectedRevision = existing ? existing.revision : 0;

      const baseProfile = hydratePlayerProfile({
        playerId: seatKey,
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

      const { nextProfile } = calculatePlayerSettlement({
        profile: baseProfile,
        color: params.color,
        opponentElo: params.opponentElo,
        score: params.score,
        isBotOpponent: params.isBotOpponent,
        rated: params.rated,
      });

      const nextDoc: ChessSeatStatsDoc = {
        seatKey,
        elo: safeInt(nextProfile.elo),
        peakElo: safeInt(nextProfile.peakElo),
        seasonScore: safeInt(nextProfile.seasonScore),
        wins: safeInt(nextProfile.wins),
        draws: safeInt(nextProfile.draws),
        losses: safeInt(nextProfile.losses),
        ratedGames: safeInt(nextProfile.ratedGamesCount),
        currentStreak: safeInt(nextProfile.currentStreak),
        bestStreak: safeInt(nextProfile.bestStreak),
        lastMatchId: params.matchId,
        updatedAtMs: safeInt(params.completedAtMs),
      };

      try {
        await this.platform.data.put<ChessSeatStatsDoc>({
          idempotencyKey: `settle:${safeToken(params.matchId, 48)}:${safeToken(seatKey, 40)}:r${expectedRevision}`,
          collection: CHESS_SEAT_STATS_COLLECTION,
          id: seatKey,
          expectedRevision,
          value: nextDoc,
        });
        return { status: 'saved', durableSaved: true };
      } catch (error) {
        const info = classifyDataError(error);
        if (info.status === 'conflict' && attempt < 2) {
          // 409 DATA_REVISION_CONFLICT -> loop rereads fresh record and reconciles intent
          continue;
        }
        if (info.status === 'disabled') this.permanentlyDisabled = true;
        return { status: info.status, durableSaved: false, errorCode: info.code };
      }
    }

    return { status: 'conflict', durableSaved: false, errorCode: 'DATA_REVISION_CONFLICT' };
  }
}

export const chessPlatformDataStore = new ChessPlatformDataStore();
