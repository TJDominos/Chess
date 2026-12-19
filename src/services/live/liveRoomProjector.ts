import type { JsonValue, RoomPlayer, RoomSnapshot } from '@randseed/game-sdk';
import { DEFAULT_STARTING_ELO, getLeagueTierInfo, hydratePlayerProfile } from '../../shared/league';
import {
  TIME_CONTROLS,
  type BotLevel,
  type ChessColor,
  type GameStatus,
  type MoveRecord,
  type OnlinePlayerSummary,
  type PlayerProfile,
  type RoomMode,
  type RoomTableSnapshot,
  type TableSeat,
  type TimeControlId,
} from '../../shared/types';
import type { AuthoritativeWireState } from './randseedRoomAdapter';

function parseSeat(
  raw: JsonValue | undefined,
  fallbackId: string,
  rosterById: Map<string, RoomPlayer>
): TableSeat {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, JsonValue>)
      : {};
  const playerId = typeof obj.playerId === 'string' && obj.playerId ? obj.playerId : fallbackId;
  const rosterEntry = rosterById.get(playerId);
  const elo =
    typeof obj.elo === 'number' && Number.isFinite(obj.elo) ? obj.elo : DEFAULT_STARTING_ELO;
  const tier = getLeagueTierInfo(elo);
  const rosterName = rosterEntry?.displayName?.trim();
  const wireName = typeof obj.displayName === 'string' ? obj.displayName.trim() : '';

  return {
    playerId,
    displayName: rosterName || wireName || `Player ${playerId.slice(-4).toUpperCase()}`,
    kind: obj.kind === 'bot' ? 'bot' : 'human',
    elo,
    level: typeof obj.level === 'number' ? obj.level : tier.level,
    titleCode: typeof obj.titleCode === 'string' ? obj.titleCode : tier.titleCode,
    connected: obj.connected !== false,
  };
}

function parseHistory(raw: JsonValue | undefined): MoveRecord[] {
  if (!Array.isArray(raw)) return [];
  const moves: MoveRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const m = item as Record<string, JsonValue>;
    if (
      typeof m.ply !== 'number' ||
      typeof m.san !== 'string' ||
      typeof m.uci !== 'string' ||
      typeof m.from !== 'string' ||
      typeof m.to !== 'string'
    ) {
      continue;
    }
    moves.push({
      ply: m.ply,
      san: m.san,
      uci: m.uci,
      from: m.from,
      to: m.to,
      color: m.color === 'b' ? 'b' : 'w',
      piece: typeof m.piece === 'string' ? (m.piece as MoveRecord['piece']) : 'p',
      ...(typeof m.captured === 'string'
        ? { captured: m.captured as MoveRecord['captured'] }
        : {}),
      ...(typeof m.promotion === 'string'
        ? { promotion: m.promotion as MoveRecord['promotion'] }
        : {}),
      fenAfter: typeof m.fenAfter === 'string' ? m.fenAfter : '',
      whiteClockMs: typeof m.whiteClockMs === 'number' ? m.whiteClockMs : 0,
      blackClockMs: typeof m.blackClockMs === 'number' ? m.blackClockMs : 0,
    });
  }
  return moves;
}

/**
 * Maps trusted public `RoomPlayer[]` roster entries into `OnlinePlayerSummary[]`.
 * Never uses `isGameCreator` as an authorization grant.
 */
export function projectRoomPlayersToOnlineSummaries(
  players: RoomPlayer[],
  table: RoomTableSnapshot | null
): OnlinePlayerSummary[] {
  return players.map((player) => {
    const seat =
      table?.seats.w.playerId === player.playerId
        ? table.seats.w
        : table?.seats.b.playerId === player.playerId
          ? table.seats.b
          : null;
    const elo = seat?.elo ?? DEFAULT_STARTING_ELO;
    const tier = getLeagueTierInfo(elo);
    return {
      playerId: player.playerId,
      displayName:
        player.displayName?.trim() ||
        seat?.displayName ||
        `Player ${player.playerId.slice(-4).toUpperCase()}`,
      elo,
      level: seat?.level ?? tier.level,
      titleCode: seat?.titleCode ?? tier.titleCode,
      wins: 0,
      draws: 0,
      losses: 0,
      winRate: 0,
      seasonScore: 0,
      connectedAt: player.joinedAt,
      inMatch: Boolean(seat && table?.status === 'active'),
    };
  });
}

/**
 * Pure projection from `@randseed/game-sdk` `RoomSnapshot` + validated `AuthoritativeWireState`
 * into the UI `RoomTableSnapshot` so rendering and `RoomClient.sendAction()` always share
 * one single authoritative snapshot stream.
 */
export function projectRoomSnapshotToTable(
  wire: AuthoritativeWireState,
  snapshot: RoomSnapshot,
  roomId: string,
  playerId: string,
  roomPlayers?: RoomPlayer[]
): { table: RoomTableSnapshot; role: 'player' | 'spectator'; profile: PlayerProfile | null } {
  const effectiveRoster = roomPlayers ?? snapshot.players ?? [];
  const rosterById = new Map<string, RoomPlayer>();
  for (const player of effectiveRoster) {
    rosterById.set(player.playerId, player);
  }

  const rawSeats =
    wire.seats && typeof wire.seats === 'object' && !Array.isArray(wire.seats)
      ? (wire.seats as Record<string, JsonValue>)
      : {};
  const whiteSeat = parseSeat(rawSeats.w, 'white', rosterById);
  const blackSeat = parseSeat(rawSeats.b, 'black', rosterById);

  const timeControlId: TimeControlId =
    typeof wire.timeControlId === 'string' && wire.timeControlId in TIME_CONTROLS
      ? (wire.timeControlId as TimeControlId)
      : '5+0';
  const tc = TIME_CONTROLS[timeControlId];

  const rawClocks =
    wire.clocks && typeof wire.clocks === 'object' && !Array.isArray(wire.clocks)
      ? (wire.clocks as Record<string, JsonValue>)
      : {};
  const whiteMs =
    typeof rawClocks.whiteMs === 'number' && Number.isFinite(rawClocks.whiteMs)
      ? rawClocks.whiteMs
      : tc.initialMs;
  const blackMs =
    typeof rawClocks.blackMs === 'number' && Number.isFinite(rawClocks.blackMs)
      ? rawClocks.blackMs
      : tc.initialMs;

  const mode: RoomMode = wire.mode === 'pvp' ? 'pvp' : 'bot';
  const botLevel: BotLevel | null =
    wire.botLevel === 'novice' || wire.botLevel === 'club' || wire.botLevel === 'tactician'
      ? wire.botLevel
      : null;
  const winner: ChessColor | null =
    wire.winner === 'w' || wire.winner === 'b' ? wire.winner : null;
  const drawOfferBy: ChessColor | null =
    wire.drawOfferBy === 'w' || wire.drawOfferBy === 'b' ? wire.drawOfferBy : null;
  const rematchVotes = Array.isArray(wire.rematchVotes)
    ? wire.rematchVotes.filter((v): v is string => typeof v === 'string')
    : [];

  const now = Date.now();
  const table: RoomTableSnapshot = {
    tableId: snapshot.matchId || wire.matchId,
    roomDoId: roomId,
    mode,
    rated: wire.rated !== false,
    botLevel,
    timeControl: tc,
    initialFen: typeof wire.initialFen === 'string' ? wire.initialFen : wire.fen,
    fen: wire.fen,
    turn: wire.turn,
    status: wire.status as GameStatus,
    winner,
    seats: { w: whiteSeat, b: blackSeat },
    clocks: {
      whiteMs,
      blackMs,
      lastTickAtMs: now,
    },
    history: parseHistory(wire.history),
    drawOfferBy,
    rematchVotes,
    rematchTableId: null,
    allowSpectators: true,
    spectatorCount: Math.max(0, effectiveRoster.length - 2),
    countdownMs:
      typeof wire.countdownRemainingSec === 'number'
        ? Math.max(0, Math.round(wire.countdownRemainingSec * 1000))
        : 0,
    ratingSettlement: null,
    createdAt: now,
    updatedAt: now,
  };

  const mySeat =
    whiteSeat.playerId === playerId
      ? whiteSeat
      : blackSeat.playerId === playerId
        ? blackSeat
        : null;

  const profile = mySeat
    ? hydratePlayerProfile({
        playerId: mySeat.playerId,
        displayName: mySeat.displayName,
        elo: mySeat.elo,
        peakElo: mySeat.elo,
        seasonScore: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        currentStreak: 0,
        bestStreak: 0,
        ratedGamesCount: 0,
        updatedAt: now,
      })
    : null;

  return {
    table,
    role: mySeat ? 'player' : 'spectator',
    profile,
  };
}
