import type { JsonValue, RoomPlayer, RoomSnapshot } from '@randseed/game-sdk';
import { DEFAULT_STARTING_ELO, getLeagueTierInfo, hydratePlayerProfile } from '../../shared/league';
import { formatSeatKeyCallsign, toSeatStatsKey } from '../../shared/seatKey';
import {
  TIME_CONTROLS,
  type BotLevel,
  type ChessColor,
  type GameStatus,
  type MoveRecord,
  type OnlinePlayerSummary,
  type PlayerProfile,
  type RatingDeltaSummary,
  type RoomMode,
  type RoomTableSnapshot,
  type TableSeat,
  type TimeControlId,
} from '../../shared/types';
import type { AuthoritativeWireState } from './randseedRoomAdapter';

interface WireSeatStats {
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
  updatedAtMs: number;
}

function readNum(obj: Record<string, JsonValue>, key: string, fallback: number): number {
  const val = obj[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function parseWireSeatStats(raw: JsonValue | undefined): WireSeatStats | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, JsonValue>;
  if (typeof obj.seatKey !== 'string' || !obj.seatKey) return null;
  const elo = readNum(obj, 'elo', DEFAULT_STARTING_ELO);
  return {
    seatKey: obj.seatKey,
    elo,
    peakElo: readNum(obj, 'peakElo', elo),
    seasonScore: readNum(obj, 'seasonScore', 0),
    wins: readNum(obj, 'wins', 0),
    draws: readNum(obj, 'draws', 0),
    losses: readNum(obj, 'losses', 0),
    ratedGames: readNum(obj, 'ratedGames', 0),
    currentStreak: readNum(obj, 'currentStreak', 0),
    bestStreak: readNum(obj, 'bestStreak', 0),
    updatedAtMs: readNum(obj, 'updatedAtMs', 0),
  };
}

function parseSeatStatsMap(raw: JsonValue | undefined): Map<string, WireSeatStats> {
  const out = new Map<string, WireSeatStats>();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [playerId, value] of Object.entries(raw as Record<string, JsonValue>)) {
    const parsed = parseWireSeatStats(value);
    if (parsed) {
      out.set(playerId, parsed);
    }
  }
  return out;
}

function parseRatingSettlement(raw: JsonValue | undefined): RatingDeltaSummary[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const items: RatingDeltaSummary[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, JsonValue>;
    if (typeof obj.playerId !== 'string') continue;
    items.push({
      playerId: obj.playerId,
      color: obj.color === 'b' ? 'b' : 'w',
      eloBefore: readNum(obj, 'eloBefore', DEFAULT_STARTING_ELO),
      eloAfter: readNum(obj, 'eloAfter', DEFAULT_STARTING_ELO),
      eloDelta: readNum(obj, 'eloDelta', 0),
      seasonPointsDelta: readNum(obj, 'seasonPointsDelta', 0),
      upsetBonus: readNum(obj, 'upsetBonus', 0),
      streakBonus: readNum(obj, 'streakBonus', 0),
      levelBefore: readNum(obj, 'levelBefore', 0),
      levelAfter: readNum(obj, 'levelAfter', 0),
      promoted: Boolean(obj.promoted),
      titleAfter: typeof obj.titleAfter === 'string' ? obj.titleAfter : '',
      winRateAfter: readNum(obj, 'winRateAfter', 0),
    });
  }
  return items.length > 0 ? items : null;
}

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
  const rosterAvatar = rosterEntry?.avatarUrl?.trim();
  const wireName = typeof obj.displayName === 'string' ? obj.displayName.trim() : '';

  return {
    playerId,
    displayName: rosterName || wireName || `Player ${playerId.slice(-4).toUpperCase()}`,
    ...(rosterAvatar ? { avatarUrl: rosterAvatar } : {}),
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
 * Projects server-persisted `platform.data` (`chess_seat_stats`) standings into UI `PlayerProfile[]`.
 * Resolves live platform `displayName` for the local player and any active room roster members
 * while keeping opaque non-PII callsigns for remote server entries.
 */
export function projectServerLeaderboard(
  rawLeaderboard: JsonValue | undefined,
  currentPlayerId: string,
  roomPlayers: RoomPlayer[],
  seats?: { w: TableSeat; b: TableSeat }
): PlayerProfile[] {
  if (!Array.isArray(rawLeaderboard)) return [];

  const seatKeyToIdentity = new Map<string, { playerId: string; displayName: string }>();
  for (const rp of roomPlayers) {
    const key = toSeatStatsKey(rp.playerId);
    const name = rp.displayName?.trim() || `Player ${rp.playerId.slice(-4).toUpperCase()}`;
    seatKeyToIdentity.set(key, { playerId: rp.playerId, displayName: name });
  }
  if (seats) {
    for (const seat of [seats.w, seats.b]) {
      if (seat.kind !== 'human') continue;
      const key = toSeatStatsKey(seat.playerId);
      if (!seatKeyToIdentity.has(key)) {
        seatKeyToIdentity.set(key, { playerId: seat.playerId, displayName: seat.displayName });
      }
    }
  }
  if (currentPlayerId) {
    const myKey = toSeatStatsKey(currentPlayerId);
    if (!seatKeyToIdentity.has(myKey)) {
      seatKeyToIdentity.set(myKey, {
        playerId: currentPlayerId,
        displayName: `Player ${currentPlayerId.slice(-4).toUpperCase()}`,
      });
    }
  }

  const profiles: PlayerProfile[] = [];
  for (const item of rawLeaderboard) {
    const stats = parseWireSeatStats(item);
    if (!stats) continue;
    const identity = seatKeyToIdentity.get(stats.seatKey);
    profiles.push(
      hydratePlayerProfile({
        playerId: identity?.playerId ?? stats.seatKey,
        displayName: identity?.displayName ?? formatSeatKeyCallsign(stats.seatKey),
        elo: stats.elo,
        peakElo: stats.peakElo,
        seasonScore: stats.seasonScore,
        wins: stats.wins,
        draws: stats.draws,
        losses: stats.losses,
        currentStreak: stats.currentStreak,
        bestStreak: stats.bestStreak,
        ratedGamesCount: stats.ratedGames,
        updatedAt: stats.updatedAtMs || Date.now(),
      })
    );
  }
  return profiles;
}

/**
 * Maps trusted public `RoomPlayer[]` roster entries into `OnlinePlayerSummary[]`,
 * enriched with server-persisted `seatStats` whenever present.
 */
export function projectRoomPlayersToOnlineSummaries(
  players: RoomPlayer[],
  table: RoomTableSnapshot | null,
  rawSeatStats?: JsonValue
): OnlinePlayerSummary[] {
  const seatStatsMap = parseSeatStatsMap(rawSeatStats);
  return players.map((player) => {
    const seat =
      table?.seats.w.playerId === player.playerId
        ? table.seats.w
        : table?.seats.b.playerId === player.playerId
          ? table.seats.b
          : null;
    const persisted = seatStatsMap.get(player.playerId);
    const elo = persisted?.elo ?? seat?.elo ?? DEFAULT_STARTING_ELO;
    const tier = getLeagueTierInfo(elo);
    const wins = persisted?.wins ?? 0;
    const draws = persisted?.draws ?? 0;
    const losses = persisted?.losses ?? 0;
    const total = wins + draws + losses;
    const winRate = total > 0 ? Math.round(((wins + draws * 0.5) / total) * 1000) / 10 : 0;

    const avatarUrl = player.avatarUrl?.trim() || seat?.avatarUrl;
    return {
      playerId: player.playerId,
      displayName:
        player.displayName?.trim() ||
        seat?.displayName ||
        `Player ${player.playerId.slice(-4).toUpperCase()}`,
      ...(avatarUrl ? { avatarUrl } : {}),
      elo,
      level: seat?.level ?? tier.level,
      titleCode: seat?.titleCode ?? tier.titleCode,
      wins,
      draws,
      losses,
      winRate,
      seasonScore: persisted?.seasonScore ?? 0,
      connectedAt: player.joinedAt,
      inMatch: Boolean(seat && table?.status === 'active'),
    };
  });
}

/**
 * Pure projection from `@randseed/game-sdk` `RoomSnapshot` + validated `AuthoritativeWireState`
 * into the UI `RoomTableSnapshot`, authoritative personal `PlayerProfile`, and server `leaderboard`.
 */
export function projectRoomSnapshotToTable(
  wire: AuthoritativeWireState,
  snapshot: RoomSnapshot,
  roomId: string,
  playerId: string,
  roomPlayers?: RoomPlayer[]
): {
  table: RoomTableSnapshot;
  role: 'player' | 'spectator';
  profile: PlayerProfile | null;
  leaderboard: PlayerProfile[] | null;
} {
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
  const seatStatsMap = parseSeatStatsMap(wire.seatStats);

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
    ratingSettlement: parseRatingSettlement(wire.ratingSettlement),
    createdAt: now,
    updatedAt: now,
  };

  const mySeat =
    whiteSeat.playerId === playerId
      ? whiteSeat
      : blackSeat.playerId === playerId
        ? blackSeat
        : null;

  const myStats = parseWireSeatStats(wire.viewerStats) ?? seatStatsMap.get(playerId);
  const rosterEntry = rosterById.get(playerId);
  const displayName =
    rosterEntry?.displayName?.trim() ||
    mySeat?.displayName ||
    (playerId ? `Player ${playerId.slice(-4).toUpperCase()}` : '');
  const avatarUrl = rosterEntry?.avatarUrl?.trim() || mySeat?.avatarUrl;

  const profile =
    mySeat || myStats
      ? hydratePlayerProfile({
          playerId: mySeat?.playerId ?? playerId,
          displayName,
          ...(avatarUrl ? { avatarUrl } : {}),
          elo: myStats?.elo ?? mySeat?.elo ?? DEFAULT_STARTING_ELO,
          peakElo: myStats?.peakElo ?? myStats?.elo ?? mySeat?.elo ?? DEFAULT_STARTING_ELO,
          seasonScore: myStats?.seasonScore ?? 0,
          wins: myStats?.wins ?? 0,
          draws: myStats?.draws ?? 0,
          losses: myStats?.losses ?? 0,
          currentStreak: myStats?.currentStreak ?? 0,
          bestStreak: myStats?.bestStreak ?? 0,
          ratedGamesCount: myStats?.ratedGames ?? 0,
          updatedAt: myStats?.updatedAtMs || now,
        })
      : null;

  const hasLeaderboardField = Array.isArray(wire.leaderboard);
  const leaderboard = hasLeaderboardField
    ? projectServerLeaderboard(wire.leaderboard, playerId, effectiveRoster, table.seats)
    : null;

  return {
    table,
    role: mySeat ? 'player' : 'spectator',
    profile,
    leaderboard,
  };
}
