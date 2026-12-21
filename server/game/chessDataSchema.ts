import {
  PlatformDataError,
  PlatformDataTransportError,
  type GameDataSchema,
} from '@randseed/server-sdk';
import type {
  GameStatus,
  RatingDeltaSummary,
  RoomMode,
  TimeControlId,
} from '../../src/shared/types.ts';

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

export interface MatchCompletionPersistenceResult extends PersistenceOutcome {
  settledSeatStats: Record<string, ChessSeatStatsDoc>;
  settlements: RatingDeltaSummary[];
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
