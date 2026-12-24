import type { JsonValue } from '@randseed/game-sdk';
import { buildJoinSeatActionGuard, buildMoveActionGuard } from '../../shared/actionGuard';
import { DEFAULT_STARTING_ELO, hydratePlayerProfile } from '../../shared/league';
import type {
  ChessActionPayload,
  ChessColor,
  MatchHistoryRecord,
  PlayerProfile,
  RoomTableSnapshot,
} from '../../shared/types';
import {
  createEmptyLobbySnapshot,
  type AgentRecordingFrame,
  type ChessBackendState,
  type RandseedShellStatus,
} from '../contracts/chessBackendContract';
import { soundEngine } from '../sound';
import { mergeAndDeduplicateMatchHistory } from './roomLifecycleGuard';

const LIVE_PLAYER_ID_KEY = 'chess_pro_live_player_id_v1';
const LIVE_PLAYER_NAME_KEY = 'chess_pro_live_player_name_v1';

export function getOrCreateLivePlayerId(): string {
  try {
    const existing = localStorage.getItem(LIVE_PLAYER_ID_KEY);
    if (existing && /^[A-Za-z0-9_-]{4,64}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const generated = `live_${hex}`;
    localStorage.setItem(LIVE_PLAYER_ID_KEY, generated);
    return generated;
  } catch {
    return `live_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function getSavedLiveDisplayName(): string | undefined {
  try {
    const val = localStorage.getItem(LIVE_PLAYER_NAME_KEY)?.trim();
    return val || undefined;
  } catch {
    return undefined;
  }
}

export function saveLiveDisplayName(name: string): void {
  try {
    localStorage.setItem(LIVE_PLAYER_NAME_KEY, name);
  } catch {
    // Storage unavailable in restricted iframe sandbox
  }
}

export function buildInitialLiveProfile(): PlayerProfile {
  return hydratePlayerProfile({
    playerId: '',
    displayName: getSavedLiveDisplayName() ?? 'Chess Player',
    elo: DEFAULT_STARTING_ELO,
    peakElo: DEFAULT_STARTING_ELO,
    seasonScore: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    currentStreak: 0,
    bestStreak: 0,
    ratedGamesCount: 0,
    updatedAt: Date.now(),
  });
}

/**
 * Clears session-scoped public Room profile fields (`avatarUrl` and room displayName)
 * whenever the player disconnects, is denied access, or switches Rooms, falling back to
 * the local game display setting or safe neutral placeholder.
 */
export function clearRoomProfileOverlay(profile: PlayerProfile | null): PlayerProfile | null {
  if (!profile) return null;
  const { avatarUrl: _removedAvatar, ...rest } = profile;
  return {
    ...rest,
    displayName: getSavedLiveDisplayName() ?? 'Chess Player',
  };
}

export function buildSessionResetPatch(
  state: ChessBackendState,
  overrides: Partial<ChessBackendState> = {}
): Partial<ChessBackendState> {
  return {
    connected: false,
    activeTable: null,
    profile: clearRoomProfileOverlay(state.profile),
    lobby: { ...state.lobby, onlineCount: null, onlinePlayers: [] },
    ...overrides,
  };
}

export function applyRosterProfileUpdate(
  profile: PlayerProfile | null,
  rosterEntry: { displayName?: string; avatarUrl?: string } | undefined
): PlayerProfile | null {
  if (!profile || !rosterEntry) return profile;
  const name = rosterEntry.displayName?.trim();
  const avatarUrl = rosterEntry.avatarUrl?.trim();
  return {
    ...profile,
    ...(name ? { displayName: name } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
  };
}

export function buildRoomStatusPatch(
  state: ChessBackendState,
  status: string,
  awaitingFreshSnapshot: boolean
): { resetRoster: boolean; patch: Partial<ChessBackendState> } {
  const isConnected = status === 'connected';
  const resetRoster =
    status === 'reconnecting' ||
    status === 'matching' ||
    status === 'error' ||
    status === 'closed';
  const patch: Partial<ChessBackendState> = {
    roomSdkStatus: status as ChessBackendState['roomSdkStatus'],
    connected: isConnected && !awaitingFreshSnapshot,
    roomTransitioning:
      status === 'matching' || status === 'connecting' || status === 'reconnecting',
    ...(isConnected ? { connectionError: null } : {}),
    ...(resetRoster
      ? {
          lobby: { ...state.lobby, onlineCount: null, onlinePlayers: [] },
          ...(status === 'error'
            ? { activeTable: null, profile: clearRoomProfileOverlay(state.profile) }
            : {}),
        }
      : {}),
  };
  return { resetRoster, patch };
}

export function createInitialLiveBackendState(
  shellStatus: RandseedShellStatus
): ChessBackendState {
  return {
    mode: 'live',
    playerId: '',
    connected: false,
    connectionError: null,
    profile: buildInitialLiveProfile(),
    lobby: createEmptyLobbySnapshot(),
    leaderboard: [],
    history: [],
    historyStatus: 'idle',
    historyError: null,
    activeTable: null,
    activeRole: 'player',
    actionPending: false,
    pendingActionId: null,
    roomTransitioning: false,
    shellStatus,
    roomSdkStatus: 'idle',
    recordedFrames: [],
  };
}

export function appendRecordedMoveFrame(
  frames: AgentRecordingFrame[],
  fenBefore: string,
  uci: string
): AgentRecordingFrame[] {
  return [
    ...frames.slice(-199),
    {
      sequence: frames.length + 1,
      fenBefore,
      uci,
      recordedAt: Date.now(),
    },
  ];
}

const BRIDGE_GUARDED_ACTIONS = new Set<ChessActionPayload['type']>([
  'move',
  'join_seat',
  'resign',
  'offer_draw',
  'accept_draw',
  'decline_draw',
]);

export function serializeActionForBridge(action: ChessActionPayload): JsonValue {
  const payload: Record<string, JsonValue> = { type: action.type };
  if (BRIDGE_GUARDED_ACTIONS.has(action.type)) {
    payload.action = action.type;
  }
  if (action.uci) payload.uci = action.uci;
  if (action.seat) payload.seat = action.seat;
  if (action.actionGuard) payload.actionGuard = action.actionGuard;
  return payload;
}

export function formatArchiveHistoryError(error: unknown): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return `Unable to read match history from Archive: ${error.message.trim()}`;
  }
  return 'Unable to read match history from RandSeed Archive. Please retry.';
}

export function formatActionRejectionNotice(code?: string): string | null {
  const normalized = code ?? 'INVALID_ACTION';
  if (normalized === 'BOT_DECLINED_DRAW') {
    return null;
  }
  if (normalized === 'DRAW_OFFER_PENDING') {
    return 'Please respond to the pending draw offer first.';
  }
  if (normalized === 'ACTION_PRECONDITION_FAILED') {
    return 'Board state changed — please confirm your action on the latest position.';
  }
  if (normalized === 'NOT_YOUR_TURN' || normalized === 'MATCH_STARTING') {
    return null;
  }
  return `Action rejected: ${normalized.toLowerCase().replace(/_/g, ' ')}`;
}

export function mergeHydratedHistory(
  existing: MatchHistoryRecord[],
  incoming: MatchHistoryRecord[]
): MatchHistoryRecord[] {
  return mergeAndDeduplicateMatchHistory(existing, incoming);
}

export function tableSnapshotToHistoryRecord(table: RoomTableSnapshot): MatchHistoryRecord {
  return {
    tableId: table.tableId,
    roomDoId: table.roomDoId,
    playedAt: table.updatedAt || Date.now(),
    mode: table.mode,
    rated: table.rated,
    timeControlId: table.timeControl.id,
    status: table.status,
    winner: table.winner,
    white: table.seats.w,
    black: table.seats.b,
    plyCount: table.history.length,
    initialFen: table.initialFen,
    finalFen: table.fen,
    moves: table.history,
    settlement: table.ratingSettlement ?? [],
  };
}

export function playTableMoveSound(
  prev: RoomTableSnapshot | null,
  next: RoomTableSnapshot
): void {
  if (!prev || prev.tableId !== next.tableId) return;
  if (next.history.length > prev.history.length) {
    const lastMove = next.history[next.history.length - 1];
    if (next.status !== 'active') {
      soundEngine.playGameOver();
    } else if (lastMove.san.includes('+') || lastMove.san.includes('#')) {
      soundEngine.playCheck();
    } else if (lastMove.captured) {
      soundEngine.playCapture();
    } else {
      soundEngine.playMove();
    }
  } else if (prev.status === 'active' && next.status !== 'active') {
    soundEngine.playGameOver();
  }
}

export function buildMoveGuardFromTable(table: RoomTableSnapshot, playerId: string): string {
  return buildMoveActionGuard({
    matchId: table.roomDoId,
    ply: table.history.length,
    fen: table.fen,
    turn: table.turn,
    seatPlayerId: playerId,
  });
}

export function buildJoinSeatGuardFromTable(
  table: RoomTableSnapshot,
  seat?: ChessColor
): string {
  return buildJoinSeatActionGuard({
    matchId: table.roomDoId,
    seat,
    ply: table.history.length,
    whitePlayerId: table.seats.w.playerId,
    blackPlayerId: table.seats.b.playerId,
  });
}
