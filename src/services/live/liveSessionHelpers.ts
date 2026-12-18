import { buildJoinSeatActionGuard, buildMoveActionGuard } from '../../shared/actionGuard';
import type { ChessColor, RoomTableSnapshot } from '../../shared/types';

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
