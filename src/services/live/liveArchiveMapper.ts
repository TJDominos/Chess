import type {
  ArchiveHistoryEntry,
  JsonValue,
  MatchReplayResult,
} from '@randseed/game-sdk';
import { INITIAL_FEN } from '../../shared/chessEngine';
import { DEFAULT_STARTING_ELO, getLeagueTierInfo } from '../../shared/league';
import {
  TIME_CONTROLS,
  type ChessColor,
  type GameStatus,
  type MatchHistoryRecord,
  type MoveRecord,
  type RoomMode,
  type TableSeat,
  type TimeControlId,
} from '../../shared/types';

function isRecord(value: JsonValue | undefined): value is Record<string, JsonValue> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function makeFallbackSeat(playerId: string, label: string, kind: 'human' | 'bot' = 'human'): TableSeat {
  const tier = getLeagueTierInfo(DEFAULT_STARTING_ELO);
  return {
    playerId,
    displayName: label,
    kind,
    elo: DEFAULT_STARTING_ELO,
    level: tier.level,
    titleCode: tier.titleCode,
    connected: false,
  };
}

function parseSeatFromJson(raw: JsonValue | undefined, fallbackId: string, fallbackLabel: string): TableSeat {
  if (!isRecord(raw)) {
    return makeFallbackSeat(fallbackId, fallbackLabel);
  }
  const playerId = typeof raw.playerId === 'string' && raw.playerId ? raw.playerId : fallbackId;
  const elo =
    typeof raw.elo === 'number' && Number.isFinite(raw.elo) ? raw.elo : DEFAULT_STARTING_ELO;
  const tier = getLeagueTierInfo(elo);
  return {
    playerId,
    displayName:
      typeof raw.displayName === 'string' && raw.displayName ? raw.displayName : fallbackLabel,
    kind: raw.kind === 'bot' ? 'bot' : 'human',
    elo,
    level: typeof raw.level === 'number' ? raw.level : tier.level,
    titleCode: typeof raw.titleCode === 'string' ? raw.titleCode : tier.titleCode,
    connected: raw.connected === true,
  };
}

function parseMovesFromJson(raw: JsonValue | undefined): MoveRecord[] {
  if (!Array.isArray(raw)) return [];
  const moves: MoveRecord[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.ply !== 'number' ||
      typeof item.san !== 'string' ||
      typeof item.uci !== 'string' ||
      typeof item.from !== 'string' ||
      typeof item.to !== 'string'
    ) {
      continue;
    }
    moves.push({
      ply: item.ply,
      san: item.san,
      uci: item.uci,
      from: item.from,
      to: item.to,
      color: item.color === 'b' ? 'b' : 'w',
      piece: typeof item.piece === 'string' ? (item.piece as MoveRecord['piece']) : 'p',
      ...(typeof item.captured === 'string'
        ? { captured: item.captured as MoveRecord['captured'] }
        : {}),
      ...(typeof item.promotion === 'string'
        ? { promotion: item.promotion as MoveRecord['promotion'] }
        : {}),
      fenAfter: typeof item.fenAfter === 'string' ? item.fenAfter : '',
      whiteClockMs: typeof item.whiteClockMs === 'number' ? item.whiteClockMs : 0,
      blackClockMs: typeof item.blackClockMs === 'number' ? item.blackClockMs : 0,
    });
  }
  return moves;
}

const VALID_GAME_STATUSES = new Set<GameStatus>([
  'active',
  'checkmate',
  'stalemate',
  'draw_repetition',
  'draw_fifty_move',
  'draw_insufficient',
  'draw_agreement',
  'resigned',
  'timeout',
]);

function parseStatus(raw: JsonValue | undefined, fallback: GameStatus = 'checkmate'): GameStatus {
  if (typeof raw === 'string' && VALID_GAME_STATUSES.has(raw as GameStatus)) {
    return raw as GameStatus;
  }
  return fallback;
}

/**
 * Pure mapper converting `@randseed/game-sdk@0.16.6` `ArchiveHistoryEntry[]`
 * into UI `MatchHistoryRecord[]` entries.
 */
export function mapArchiveHistoryToRecords(
  items: ArchiveHistoryEntry[],
  currentPlayerId: string
): MatchHistoryRecord[] {
  const selfId = currentPlayerId || 'self';
  return items.map((entry) => {
    const summary = isRecord(entry.summary) ? entry.summary : {};
    const extra = isRecord(summary.extra) ? summary.extra : {};
    const scores = isRecord(summary.scores) ? summary.scores : {};
    const scorePlayerIds = Object.keys(scores);

    const whiteId = scorePlayerIds[0] ?? selfId;
    const blackId =
      scorePlayerIds.find((id) => id !== whiteId) ??
      (whiteId === selfId ? 'opponent' : selfId);

    const status = parseStatus(extra.status, entry.winnerPlayerId ? 'checkmate' : 'draw_agreement');
    const winner: ChessColor | null =
      entry.winnerPlayerId === whiteId
        ? 'w'
        : entry.winnerPlayerId === blackId
          ? 'b'
          : null;

    const plyCount =
      typeof extra.plyCount === 'number' && Number.isFinite(extra.plyCount)
        ? Math.max(0, Math.trunc(extra.plyCount))
        : 0;

    const mode: RoomMode = entry.playerCount >= 2 ? 'pvp' : 'bot';
    const whiteSeat = makeFallbackSeat(
      whiteId,
      whiteId === selfId ? 'You' : `Player ${whiteId.slice(-4).toUpperCase()}`,
      whiteId.startsWith('bot-') ? 'bot' : 'human'
    );
    const blackSeat = makeFallbackSeat(
      blackId,
      blackId === selfId ? 'You' : mode === 'bot' ? 'Chess Bot' : `Player ${blackId.slice(-4).toUpperCase()}`,
      blackId.startsWith('bot-') || mode === 'bot' ? 'bot' : 'human'
    );

    return {
      tableId: entry.matchId,
      roomDoId: entry.matchId,
      playedAt: entry.endTime || entry.startTime || Date.now(),
      mode,
      rated: true,
      timeControlId: '5+0',
      status,
      winner,
      white: whiteSeat,
      black: blackSeat,
      plyCount,
      initialFen: INITIAL_FEN,
      finalFen: INITIAL_FEN,
      moves: [],
      settlement: [],
    };
  });
}

/**
 * Pure hydrator decoding a `@randseed/game-sdk@0.16.6` `MatchReplayResult`
 * (primarily `PlatformReplayBundle` NDJSON frames) into a playable `MatchHistoryRecord`.
 */
export function hydrateHistoryRecordFromReplay(
  base: MatchHistoryRecord,
  replay: MatchReplayResult
): MatchHistoryRecord {
  if (replay.kind !== 'platform-stream' || replay.frames.length === 0) {
    return base;
  }

  let finalState: Record<string, JsonValue> | null = null;
  for (let i = replay.frames.length - 1; i >= 0; i -= 1) {
    const candidate = replay.frames[i]?.state;
    if (isRecord(candidate)) {
      finalState = candidate;
      break;
    }
  }

  if (!finalState) {
    return base;
  }

  const moves = parseMovesFromJson(finalState.history);
  const seats = isRecord(finalState.seats) ? finalState.seats : {};
  const timeControlId: TimeControlId =
    typeof finalState.timeControlId === 'string' && finalState.timeControlId in TIME_CONTROLS
      ? (finalState.timeControlId as TimeControlId)
      : base.timeControlId;
  const winner: ChessColor | null =
    finalState.winner === 'w' || finalState.winner === 'b' ? finalState.winner : base.winner;

  return {
    ...base,
    mode: finalState.mode === 'pvp' ? 'pvp' : finalState.mode === 'bot' ? 'bot' : base.mode,
    rated: typeof finalState.rated === 'boolean' ? finalState.rated : base.rated,
    timeControlId,
    status: parseStatus(finalState.status, base.status),
    winner,
    white: parseSeatFromJson(seats.w, base.white.playerId, base.white.displayName),
    black: parseSeatFromJson(seats.b, base.black.playerId, base.black.displayName),
    initialFen:
      typeof finalState.initialFen === 'string' && finalState.initialFen
        ? finalState.initialFen
        : base.initialFen,
    finalFen:
      typeof finalState.fen === 'string' && finalState.fen
        ? finalState.fen
        : moves.length > 0
          ? moves[moves.length - 1].fenAfter
          : base.finalFen,
    plyCount: moves.length > 0 ? moves.length : base.plyCount,
    moves,
  };
}
