/**
 * Pure, deterministic helpers shared between the RandSeed Room Server
 * (`platform.data`) and the Live Frontend projection layer so opaque
 * `chess_seat_stats` document keys always match across client and server.
 */

export function safeDataToken(raw: string, maxLen: number): string {
  const cleaned = raw.replace(/[^A-Za-z0-9._:-]/g, '_').slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : 'x';
}

export function safeDataInt(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const n = Math.trunc(value);
  return Object.is(n, -0) || n === 0 ? 0 : n;
}

export function toSeatStatsKey(playerId: string): string {
  return `seat_${safeDataToken(playerId, 56)}`;
}

export function formatSeatKeyCallsign(seatKey: string): string {
  const suffix = seatKey.replace(/^seat_/, '').slice(-4).toUpperCase();
  return `Player ${suffix || '0000'}`;
}
