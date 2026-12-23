import {
  RoomClientError,
  type JsonValue,
  type RoomConnectionStatus,
  type RoomSnapshot,
} from '@randseed/game-sdk';
import {
  buildJoinSeatActionGuard,
  buildMatchControlActionGuard,
  buildMoveActionGuard,
  isValidActionGuard,
} from '../../shared/actionGuard';
import type { ChessActionPayload, ChessColor } from '../../shared/types';

export const GUARDED_HUMAN_ACTIONS = new Set<ChessActionPayload['type']>([
  'move',
  'join_seat',
  'resign',
  'offer_draw',
  'accept_draw',
  'decline_draw',
]);

export interface AuthoritativeWireState {
  version: number;
  matchId: string;
  fen: string;
  turn: ChessColor;
  status: string;
  [key: string]: JsonValue;
}

export function isAuthoritativeWireState(value: JsonValue): value is AuthoritativeWireState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, JsonValue>;
  return (
    typeof obj.version === 'number' &&
    typeof obj.matchId === 'string' &&
    typeof obj.fen === 'string' &&
    (obj.turn === 'w' || obj.turn === 'b') &&
    typeof obj.status === 'string'
  );
}

function getSeatOwnerFromWireState(
  state: AuthoritativeWireState,
  color: ChessColor
): string {
  const seats = state.seats;
  if (!seats || typeof seats !== 'object' || Array.isArray(seats)) return '';
  const seat = (seats as Record<string, JsonValue>)[color];
  if (!seat || typeof seat !== 'object' || Array.isArray(seat)) return '';
  const pid = (seat as Record<string, JsonValue>).playerId;
  return typeof pid === 'string' ? pid : '';
}

type WireGuardKey =
  | 'move'
  | 'join_seat'
  | 'join_seat_w'
  | 'join_seat_b'
  | 'resign'
  | 'offer_draw'
  | 'accept_draw'
  | 'decline_draw';

function readIssuedGuardFromWireState(
  state: AuthoritativeWireState,
  key: WireGuardKey
): string | undefined {
  const guards = state.actionGuards;
  if (!guards || typeof guards !== 'object' || Array.isArray(guards)) return undefined;
  const val = (guards as Record<string, JsonValue>)[key];
  return typeof val === 'string' && isValidActionGuard(val) ? val : undefined;
}

export function buildGuardedActionToken(
  action: ChessActionPayload,
  state: AuthoritativeWireState,
  playerId: string
): string | undefined {
  const ply = Array.isArray(state.history) ? state.history.length : 0;
  if (action.type === 'move') {
    const issued = readIssuedGuardFromWireState(state, 'move');
    if (issued) return issued;
    return buildMoveActionGuard({
      matchId: state.matchId,
      ply,
      fen: state.fen,
      turn: state.turn,
      seatPlayerId: playerId,
    });
  }
  if (action.type === 'join_seat') {
    const issuedKey =
      action.seat === 'w' ? 'join_seat_w' : action.seat === 'b' ? 'join_seat_b' : 'join_seat';
    const issued = readIssuedGuardFromWireState(state, issuedKey);
    if (issued) return issued;
    return buildJoinSeatActionGuard({
      matchId: state.matchId,
      seat: action.seat,
      ply,
      whitePlayerId: getSeatOwnerFromWireState(state, 'w'),
      blackPlayerId: getSeatOwnerFromWireState(state, 'b'),
    });
  }
  if (
    action.type === 'resign' ||
    action.type === 'offer_draw' ||
    action.type === 'accept_draw' ||
    action.type === 'decline_draw'
  ) {
    const issued = readIssuedGuardFromWireState(state, action.type);
    if (issued) return issued;
    const drawOfferBy: ChessColor | null =
      state.drawOfferBy === 'w' || state.drawOfferBy === 'b' ? state.drawOfferBy : null;
    return buildMatchControlActionGuard({
      matchId: state.matchId,
      action: action.type,
      ply,
      status: state.status,
      drawOfferBy,
      seatPlayerId: playerId,
    });
  }
  return undefined;
}

export interface StaleTickRetryCheck {
  error: unknown;
  action: ChessActionPayload;
  initialGuard: string | undefined;
  initialRoomId: string;
  initialMatchId: string;
  initialPlayerId: string;
  initialTick: number;
  status: RoomConnectionStatus;
  currentRoomId: string | undefined;
  currentPlayerId: string | undefined;
  latestSnapshot: Pick<RoomSnapshot, 'matchId' | 'tick'> | null;
  latestState: AuthoritativeWireState | null;
}

/**
 * Pure policy check for bounded single retry after an explicit un-queued `409 stale_tick`.
 * Ordinary 409, timeout, network error, or unresolved receipt MUST NOT auto-retry.
 */
export function canRetryStaleTickAction(check: StaleTickRetryCheck): string | null {
  const isExplicitStaleTick =
    check.error instanceof RoomClientError &&
    check.error.status === 409 &&
    check.error.inputConflict === 'stale_tick';

  if (!isExplicitStaleTick) return null;
  if (!GUARDED_HUMAN_ACTIONS.has(check.action.type)) return null;
  if (!isValidActionGuard(check.initialGuard)) return null;
  if (check.status !== 'connected') return null;
  if (!check.currentRoomId || check.currentRoomId !== check.initialRoomId) return null;
  if (!check.currentPlayerId || check.currentPlayerId !== check.initialPlayerId) return null;
  if (!check.latestSnapshot || !check.latestState) return null;
  if (check.latestSnapshot.matchId !== check.initialMatchId) return null;
  if (check.latestSnapshot.tick <= check.initialTick) return null;
  if (check.latestState.status !== 'active') return null;

  const reconciledGuard = buildGuardedActionToken(
    check.action,
    check.latestState,
    check.currentPlayerId
  );
  if (reconciledGuard !== check.initialGuard || !isValidActionGuard(reconciledGuard)) {
    return null;
  }
  return reconciledGuard;
}
