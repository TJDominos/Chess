import { TIME_CONTROLS, type ChessColor } from '../../src/shared/types.ts';
import type { AuthoritativeChessState, RandseedTickContext } from './types.ts';

export const BOT_THINK_DELAY_SEC = 0.45;

export function isValidServerTimeMs(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/**
 * Resolves a purely deterministic authoritative timestamp in ms for server-side records.
 * Uses `ctx.serverTimeMs` when provided, otherwise the last authoritative `serverTimeMs`
 * observed in this match, or deterministic elapsed milliseconds — NEVER `Date.now()`.
 */
export function resolveAuthoritativeTimestampMs(
  state: AuthoritativeChessState,
  ctx: Pick<RandseedTickContext, 'elapsedSeconds' | 'serverTimeMs'>
): number {
  if (isValidServerTimeMs(ctx.serverTimeMs)) {
    return ctx.serverTimeMs;
  }
  const lastServerMs = state.clocks.lastServerTimeMs;
  if (isValidServerTimeMs(lastServerMs)) {
    const deltaMs = Math.max(0, Math.round((ctx.elapsedSeconds - state.clocks.lastElapsedSeconds) * 1000));
    return lastServerMs + deltaMs;
  }
  return Math.max(0, Math.round(ctx.elapsedSeconds * 1000));
}

/**
 * Recomputes the authoritative active-turn deadline timestamp (in `serverTimeMs`)
 * whenever turn ownership, countdown completion, or move increments change state.
 */
export function syncTurnDeadline(
  state: AuthoritativeChessState,
  serverTimeMs?: number
): void {
  const tc = TIME_CONTROLS[state.timeControlId];
  const effectiveServerMs = isValidServerTimeMs(serverTimeMs)
    ? serverTimeMs
    : isValidServerTimeMs(state.clocks.lastServerTimeMs)
      ? state.clocks.lastServerTimeMs
      : 0;

  if (
    state.status !== 'active' ||
    state.countdownRemainingSec > 0 ||
    !tc ||
    tc.initialMs <= 0 ||
    effectiveServerMs <= 0
  ) {
    state.clocks.turnDeadlineServerMs = null;
    return;
  }

  const activeRemainingMs =
    state.turn === 'w' ? state.clocks.whiteMs : state.clocks.blackMs;
  state.clocks.turnDeadlineServerMs = effectiveServerMs + Math.max(0, activeRemainingMs);
}

/**
 * Applies all clock & timer updates when a legal move completes (increment, bot think timer,
 * and authoritative turn deadline recalculation) in one centralized place.
 */
export function applyMoveClockTransition(
  state: AuthoritativeChessState,
  moverColor: ChessColor,
  serverTimeMs?: number
): void {
  const tc = TIME_CONTROLS[state.timeControlId];
  if (tc && tc.initialMs > 0 && tc.incrementMs > 0) {
    if (moverColor === 'w') state.clocks.whiteMs += tc.incrementMs;
    else state.clocks.blackMs += tc.incrementMs;
  }
  state.botThinkRemainingSec = BOT_THINK_DELAY_SEC;
  syncTurnDeadline(state, serverTimeMs);
}

export interface ClockAdvanceResult {
  stateChanged: boolean;
  clockDeltaSec: number;
  timedOut: boolean;
}

/**
 * Advances start countdown and authoritative match clocks deterministically BEFORE any
 * player inputs are validated.
 *
 * Single clock source priority:
 * 1. If `ctx.serverTimeMs` is present and a previous `lastServerTimeMs` exists, uses
 *    exact monotonic `serverTimeMs` delta (and enforces `turnDeadlineServerMs`).
 * 2. Otherwise falls back to monotonic `ctx.elapsedSeconds` delta (never `Date.now()`).
 */
export function advanceAuthoritativeClock(
  state: AuthoritativeChessState,
  ctx: Pick<RandseedTickContext, 'elapsedSeconds' | 'serverTimeMs'>
): ClockAdvanceResult {
  const tc = TIME_CONTROLS[state.timeControlId];
  const hasServerTime = isValidServerTimeMs(ctx.serverTimeMs);
  const prevServerTimeMs = state.clocks.lastServerTimeMs;
  const canDiffServerTime =
    hasServerTime &&
    isValidServerTimeMs(prevServerTimeMs) &&
    state.clocks.prevTickHadServerTime === true;

  let deltaSec: number;
  if (canDiffServerTime) {
    const deltaMs = Math.max(0, ctx.serverTimeMs! - prevServerTimeMs);
    deltaSec = deltaMs / 1000;
  } else {
    deltaSec = Math.max(0, ctx.elapsedSeconds - state.clocks.lastElapsedSeconds);
  }

  state.clocks.lastElapsedSeconds = ctx.elapsedSeconds;
  state.clocks.prevTickHadServerTime = hasServerTime;
  if (hasServerTime) {
    state.clocks.lastServerTimeMs = ctx.serverTimeMs!;
  }

  let stateChanged = false;
  let timedOut = false;
  let clockDeltaSec = deltaSec;

  // 1. Advance 3-2-1 start countdown first
  if (state.status === 'active' && state.countdownRemainingSec > 0) {
    const prevCountdown = state.countdownRemainingSec;
    const prevCeil = Math.ceil(prevCountdown);
    state.countdownRemainingSec = Math.max(0, prevCountdown - deltaSec);
    clockDeltaSec = Math.max(0, deltaSec - prevCountdown);
    if (
      Math.ceil(state.countdownRemainingSec) !== prevCeil ||
      state.countdownRemainingSec === 0
    ) {
      stateChanged = true;
    }
  }

  // 2. Advance active turn clock and settle timeout BEFORE validating actions
  if (
    state.status === 'active' &&
    state.countdownRemainingSec <= 0 &&
    tc &&
    tc.initialMs > 0
  ) {
    const deadlineHit =
      hasServerTime &&
      typeof state.clocks.turnDeadlineServerMs === 'number' &&
      ctx.serverTimeMs! >= state.clocks.turnDeadlineServerMs;

    const deltaMs = Math.round(clockDeltaSec * 1000);
    if (deadlineHit || deltaMs > 0) {
      if (state.turn === 'w') {
        state.clocks.whiteMs = deadlineHit ? 0 : Math.max(0, state.clocks.whiteMs - deltaMs);
        if (state.clocks.whiteMs === 0) {
          state.status = 'timeout';
          state.winner = 'b';
          state.drawOfferBy = null;
          stateChanged = true;
          timedOut = true;
        }
      } else {
        state.clocks.blackMs = deadlineHit ? 0 : Math.max(0, state.clocks.blackMs - deltaMs);
        if (state.clocks.blackMs === 0) {
          state.status = 'timeout';
          state.winner = 'w';
          state.drawOfferBy = null;
          stateChanged = true;
          timedOut = true;
        }
      }
    }
  }

  syncTurnDeadline(state, ctx.serverTimeMs);
  return { stateChanged, clockDeltaSec, timedOut };
}
