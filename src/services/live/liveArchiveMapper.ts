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
  type RatingDeltaSummary,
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

function parseSettlementFromJson(raw: JsonValue | undefined): RatingDeltaSummary[] {
  if (!Array.isArray(raw)) return [];
  const items: RatingDeltaSummary[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.playerId !== 'string' || !entry.playerId) continue;
    const eloBefore =
      typeof entry.eloBefore === 'number' && Number.isFinite(entry.eloBefore)
        ? Math.trunc(entry.eloBefore)
        : DEFAULT_STARTING_ELO;
    const eloAfter =
      typeof entry.eloAfter === 'number' && Number.isFinite(entry.eloAfter)
        ? Math.trunc(entry.eloAfter)
        : eloBefore;
    const eloDelta =
      typeof entry.eloDelta === 'number' && Number.isFinite(entry.eloDelta)
        ? Math.trunc(entry.eloDelta)
        : eloAfter - eloBefore;
    const tierAfter = getLeagueTierInfo(eloAfter);
    const levelBefore =
      typeof entry.levelBefore === 'number' && Number.isFinite(entry.levelBefore)
        ? Math.trunc(entry.levelBefore)
        : getLeagueTierInfo(eloBefore).level;
    const levelAfter =
      typeof entry.levelAfter === 'number' && Number.isFinite(entry.levelAfter)
        ? Math.trunc(entry.levelAfter)
        : tierAfter.level;
    items.push({
      playerId: entry.playerId,
      color: entry.color === 'b' ? 'b' : 'w',
      eloBefore,
      eloAfter,
      eloDelta,
      seasonPointsDelta:
        typeof entry.seasonPointsDelta === 'number' ? Math.trunc(entry.seasonPointsDelta) : 0,
      upsetBonus: typeof entry.upsetBonus === 'number' ? Math.trunc(entry.upsetBonus) : 0,
      streakBonus: typeof entry.streakBonus === 'number' ? Math.trunc(entry.streakBonus) : 0,
      levelBefore,
      levelAfter,
      promoted: entry.promoted === true || levelAfter > levelBefore,
      titleAfter: typeof entry.titleAfter === 'string' ? entry.titleAfter : tierAfter.title,
      winRateAfter: typeof entry.winRateAfter === 'number' ? entry.winRateAfter : 0,
    });
  }
  return items;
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

    const mode: RoomMode =
      extra.mode === 'pvp' || extra.mode === 'bot'
        ? extra.mode
        : entry.playerCount >= 2
          ? 'pvp'
          : 'bot';
    const rated = typeof extra.rated === 'boolean' ? extra.rated : true;
    const timeControlId: TimeControlId =
      typeof extra.timeControlId === 'string' && extra.timeControlId in TIME_CONTROLS
        ? (extra.timeControlId as TimeControlId)
        : '5+0';
    const extraSeats = isRecord(extra.seats) ? extra.seats : null;
    const whiteFallbackLabel =
      whiteId === selfId ? 'You' : `Player ${whiteId.slice(-4).toUpperCase()}`;
    const blackFallbackLabel =
      blackId === selfId
        ? 'You'
        : mode === 'bot'
          ? 'Chess Bot'
          : `Player ${blackId.slice(-4).toUpperCase()}`;
    const whiteSeat = extraSeats
      ? parseSeatFromJson(extraSeats.w, whiteId, whiteFallbackLabel)
      : makeFallbackSeat(whiteId, whiteFallbackLabel, whiteId.startsWith('bot-') ? 'bot' : 'human');
    const blackSeat = extraSeats
      ? parseSeatFromJson(extraSeats.b, blackId, blackFallbackLabel)
      : makeFallbackSeat(
          blackId,
          blackFallbackLabel,
          blackId.startsWith('bot-') || mode === 'bot' ? 'bot' : 'human'
        );
    const settlement = parseSettlementFromJson(extra.settlement);

    return {
      tableId: entry.matchId,
      roomDoId: entry.matchId,
      playedAt: entry.endTime || entry.startTime || Date.now(),
      mode,
      rated,
      timeControlId,
      status,
      winner,
      white: whiteSeat,
      black: blackSeat,
      plyCount,
      initialFen: INITIAL_FEN,
      finalFen: INITIAL_FEN,
      moves: [],
      settlement,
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
  const replaySettlement = parseSettlementFromJson(finalState.ratingSettlement);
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
    settlement: replaySettlement.length > 0 ? replaySettlement : base.settlement,
  };
}
