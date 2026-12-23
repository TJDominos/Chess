import type { ChessColor } from './types';

/**
 * RandSeed platform actionGuard wire format:
 * 1-128 ASCII bytes restricted strictly to letters, digits, and `._:-`.
 */
export const ACTION_GUARD_MAX_BYTES = 128;
export const ACTION_GUARD_REGEX = /^[A-Za-z0-9._:-]{1,128}$/;

export function isValidActionGuard(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= ACTION_GUARD_MAX_BYTES &&
    ACTION_GUARD_REGEX.test(value)
  );
}

function sanitizeGuardSegment(raw: string, maxLen = 40): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : 'm';
}

function fnv1aHex8(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export interface MoveActionGuardParams {
  matchId: string;
  ply: number;
  fen: string;
  turn: ChessColor;
  seatPlayerId: string;
}

/**
 * Builds a deterministic 1-128 byte ASCII `[A-Za-z0-9._:-]` guard token for `move`.
 * Example: `mv:roomdo-a1b2c3d4:0:w:7c3f9a12`
 */
export function buildMoveActionGuard(params: MoveActionGuardParams): string {
  const safeMatch = sanitizeGuardSegment(params.matchId, 48);
  const ply = Math.max(0, Math.floor(params.ply));
  const digest = fnv1aHex8(
    `${params.matchId}|${ply}|${params.fen}|${params.turn}|${params.seatPlayerId}`
  );
  const token = `mv:${safeMatch}:${ply}:${params.turn}:${digest}`;
  return token.slice(0, ACTION_GUARD_MAX_BYTES);
}

export interface JoinSeatActionGuardParams {
  matchId: string;
  seat?: ChessColor;
  ply: number;
  whitePlayerId: string;
  blackPlayerId: string;
}

/**
 * Builds a deterministic 1-128 byte ASCII `[A-Za-z0-9._:-]` guard token for `join_seat`.
 * Example: `js:roomdo-a1b2c3d4:b:0:4b8e11d0`
 */
export function buildJoinSeatActionGuard(params: JoinSeatActionGuardParams): string {
  const safeMatch = sanitizeGuardSegment(params.matchId, 48);
  const seatTag = params.seat ?? 'auto';
  const ply = Math.max(0, Math.floor(params.ply));
  const digest = fnv1aHex8(
    `${params.matchId}|${seatTag}|${ply}|${params.whitePlayerId}|${params.blackPlayerId}`
  );
  const token = `js:${safeMatch}:${seatTag}:${ply}:${digest}`;
  return token.slice(0, ACTION_GUARD_MAX_BYTES);
}

export type MatchControlActionType = 'resign' | 'offer_draw' | 'accept_draw' | 'decline_draw';

export interface MatchControlActionGuardParams {
  matchId: string;
  action: MatchControlActionType;
  ply: number;
  status: string;
  drawOfferBy: ChessColor | null;
  seatPlayerId: string;
}

const CONTROL_ACTION_TAG: Record<MatchControlActionType, string> = {
  resign: 'rs',
  offer_draw: 'od',
  accept_draw: 'ad',
  decline_draw: 'dd',
};

/**
 * Builds a deterministic 1-128 byte ASCII `[A-Za-z0-9._:-]` guard token for
 * `resign`, `offer_draw`, `accept_draw`, and `decline_draw`.
 */
export function buildMatchControlActionGuard(params: MatchControlActionGuardParams): string {
  const safeMatch = sanitizeGuardSegment(params.matchId, 48);
  const tag = CONTROL_ACTION_TAG[params.action];
  const ply = Math.max(0, Math.floor(params.ply));
  const drawTag = params.drawOfferBy ?? 'n';
  const digest = fnv1aHex8(
    `${params.matchId}|${params.action}|${ply}|${params.status}|${drawTag}|${params.seatPlayerId}`
  );
  const token = `${tag}:${safeMatch}:${ply}:${drawTag}:${digest}`;
  return token.slice(0, ACTION_GUARD_MAX_BYTES);
}
