import { RoomClientError, type RoomConnectionStatus } from '@randseed/game-sdk';
import type { MatchHistoryRecord } from '../../shared/types';

/**
 * Resolves the canonical multi-segment base URL for RandSeed Room & Archive requests.
 * Preserves multi-segment deployment prefixes (e.g. `https://host/g/chess/v2/index.html`
 * -> `https://host/g/chess/v2/`), strips query/hash, and handles bare directory prefixes cleanly.
 */
export function resolveRoomBaseUrl(href?: string): string {
  const raw =
    href ??
    (typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : 'http://localhost/');
  const parsed = new URL(raw);
  parsed.search = '';
  parsed.hash = '';

  const pathname = parsed.pathname || '/';
  if (pathname.endsWith('/')) {
    return parsed.href;
  }

  const lastSegment = pathname.slice(pathname.lastIndexOf('/') + 1);
  // If the trailing segment looks like a file (e.g. index.html), resolve to its parent directory.
  if (lastSegment.includes('.')) {
    parsed.pathname = pathname.slice(0, pathname.lastIndexOf('/') + 1) || '/';
    return parsed.href;
  }

  // Multi-segment mounted route prefix (e.g. /sandbox/games/chess) -> append trailing slash
  parsed.pathname = `${pathname}/`;
  return parsed.href;
}

const TERMINAL_ROOM_STATUSES = new Set<string>(['closed', 'error']);
const TRANSITION_ROOM_STATUSES = new Set<string>([
  'idle',
  'matching',
  'connecting',
  'reconnecting',
  'paused',
]);

/**
 * Pure generational Input Gate + terminal-state latch for RandSeed Room sessions.
 *
 * Guarantees:
 * - Every room switch increments `roomEpoch`; stale callbacks/requests are dropped.
 * - During first join, reconnect, idle pause, or failover, interaction stays locked
 *   until `status === 'connected'` AND a fresh authoritative snapshot has landed.
 * - Terminal states (`closed` / `error`) can NEVER be reopened by late snapshots.
 */
export class RoomEpochGate {
  private epoch = 0;
  private status: RoomConnectionStatus | 'closed' | 'paused' = 'idle';
  private terminal = false;
  private awaitingFreshSnapshot = true;
  private terminalSnapshotAccepted = false;

  get currentEpoch(): number {
    return this.epoch;
  }

  get currentStatus(): RoomConnectionStatus | 'closed' | 'paused' {
    return this.status;
  }

  get isTerminal(): boolean {
    return this.terminal;
  }

  get isAwaitingFreshSnapshot(): boolean {
    return this.awaitingFreshSnapshot;
  }

  /**
   * Advances to a new room generation (called on every new `connectRoom` or `leaveCurrentRoom`).
   */
  nextEpoch(): number {
    this.epoch += 1;
    this.status = 'idle';
    this.terminal = false;
    this.awaitingFreshSnapshot = true;
    this.terminalSnapshotAccepted = false;
    return this.epoch;
  }

  isCurrentEpoch(epoch: number): boolean {
    return epoch === this.epoch;
  }

  /**
   * Explicitly closes the current generation (e.g. user leave or fatal teardown).
   * Late snapshots for this epoch will be rejected.
   */
  markClosed(epoch: number): boolean {
    if (epoch !== this.epoch) return false;
    this.status = 'closed';
    this.terminal = true;
    this.awaitingFreshSnapshot = true;
    return true;
  }

  /**
   * Handles SDK status transitions for a given epoch.
   * Returns `false` if the callback belongs to a stale epoch or attempts to reopen a terminal state.
   */
  onStatusChange(
    epoch: number,
    nextStatus: RoomConnectionStatus | 'closed' | 'paused'
  ): boolean {
    if (epoch !== this.epoch) return false;
    if (this.terminal && nextStatus !== 'closed') {
      return false;
    }

    const prevStatus = this.status;
    this.status = nextStatus;

    if (TERMINAL_ROOM_STATUSES.has(nextStatus)) {
      this.terminal = true;
      this.awaitingFreshSnapshot = true;
      return true;
    }

    if (TRANSITION_ROOM_STATUSES.has(nextStatus)) {
      // Lock input gate until reconnect/pause finishes AND a fresh authoritative snapshot lands
      if (prevStatus === 'connected' || nextStatus === 'reconnecting' || nextStatus === 'paused') {
        this.awaitingFreshSnapshot = true;
      }
    }

    return true;
  }

  /**
   * Validates whether an incoming snapshot for `epoch` may be accepted and unlock the Input Gate.
   * Supports BOTH delivery orders:
   * - `connected` then `snapshot` (input unlocks when snapshot lands)
   * - `snapshot` then `connected` (fresh snapshot recorded while connecting; input unlocks on `connected`)
   * Terminal states (`closed`/`error`) NEVER reopen input.
   */
  acceptSnapshot(epoch: number): boolean {
    if (epoch !== this.epoch) return false;
    if (this.terminal) return false;
    if (
      this.status === 'connected' ||
      this.status === 'connecting' ||
      this.status === 'reconnecting' ||
      this.status === 'idle'
    ) {
      this.awaitingFreshSnapshot = false;
    }
    return true;
  }

  /**
   * Returns `true` when a final terminal snapshot arrives for the CURRENT epoch after `closed`,
   * allowing the UI to render the final match result once while keeping `isTerminal === true`
   * and `canAcceptInput() === false` and blocking any subsequent stale `active` snapshots.
   */
  canRenderTerminalSnapshot(epoch: number, isTerminalFrame = true): boolean {
    if (epoch !== this.epoch || !this.terminal || this.status !== 'closed') {
      return false;
    }
    if (!isTerminalFrame || this.terminalSnapshotAccepted) {
      return false;
    }
    this.terminalSnapshotAccepted = true;
    return true;
  }

  /**
   * Input Gate check: requires active epoch, non-terminal state, connected status,
   * fresh authoritative snapshot landed after connect/reconnect, and no pending action.
   */
  canAcceptInput(epoch: number, actionPending: boolean): boolean {
    return (
      epoch === this.epoch &&
      !this.terminal &&
      this.status === 'connected' &&
      !this.awaitingFreshSnapshot &&
      !actionPending
    );
  }
}

/**
 * Restrained room-connection retry policy:
 * Allows at most ONE bounded retry ONLY for `ROOM_SCOPE_CHANGED` or an explicit fast transient
 * disconnect (`ROOM_DISCONNECTED` without 4xx status). Timeouts and permanent 4xx errors fail immediately.
 */
export function shouldRetryRoomConnectOnce(error: unknown, attempt: number): boolean {
  if (attempt >= 1) return false;
  if (!(error instanceof RoomClientError)) return false;

  if (error.code === 'ROOM_SCOPE_CHANGED') {
    return true;
  }

  const status = error.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return false;
  }

  if (
    error.code === 'ROOM_START_TIMEOUT' ||
    error.code === 'ROOM_PING_TIMEOUT' ||
    error.code === 'ROOM_TIMEOUT' ||
    error.code === 'GAME_ID_UNAVAILABLE'
  ) {
    return false;
  }

  return error.code === 'ROOM_DISCONNECTED';
}

function recordDetailScore(record: MatchHistoryRecord): number {
  let score = 0;
  if (record.moves.length > 0) score += 100 + record.moves.length;
  if (record.settlement.length > 0) score += 50;
  if (record.finalFen && record.finalFen.length > 10) score += 10;
  if (record.winner !== null) score += 5;
  if (record.status && record.status !== 'active') score += 5;
  return score;
}

/**
 * Unified dual-source match history deduplicator keyed by `tableId` (`matchId`).
 * Merges live completed matches with paginated cloud archive records regardless of
 * arrival order so no match is double-counted and richer live status/moves/settlements
 * are never overwritten by sparse archive summaries.
 */
export function mergeAndDeduplicateMatchHistory(
  existing: MatchHistoryRecord[],
  incoming: MatchHistoryRecord[]
): MatchHistoryRecord[] {
  const byMatchId = new Map<string, MatchHistoryRecord>();

  const upsert = (record: MatchHistoryRecord) => {
    if (!record || !record.tableId) return;
    const prev = byMatchId.get(record.tableId);
    if (!prev) {
      byMatchId.set(record.tableId, record);
      return;
    }
    const prevRicher = recordDetailScore(prev) >= recordDetailScore(record);
    const primary = prevRicher ? prev : record;
    const secondary = prevRicher ? record : prev;

    byMatchId.set(record.tableId, {
      ...secondary,
      ...primary,
      playedAt: Math.max(prev.playedAt, record.playedAt),
      plyCount: Math.max(prev.plyCount, record.plyCount),
      moves: primary.moves.length >= secondary.moves.length ? primary.moves : secondary.moves,
      settlement:
        primary.settlement.length >= secondary.settlement.length
          ? primary.settlement
          : secondary.settlement,
      finalFen: primary.finalFen || secondary.finalFen,
      winner: primary.winner ?? secondary.winner,
    });
  };

  for (const item of existing) upsert(item);
  for (const item of incoming) upsert(item);

  return Array.from(byMatchId.values()).sort((a, b) => b.playedAt - a.playedAt);
}
