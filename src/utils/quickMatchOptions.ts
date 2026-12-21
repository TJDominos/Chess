import type { SidePreference, TimeControlId } from '../shared/types';

export type QuickOpponentId = 'novice' | 'club' | 'tactician';

export const QUICK_OPPONENT_STEPS: readonly QuickOpponentId[] = [
  'novice',
  'club',
  'tactician',
] as const;

export const QUICK_SIDE_OPTIONS: readonly SidePreference[] = [
  'white',
  'black',
  'random',
] as const;

export const QUICK_CLOCK_OPTIONS: readonly TimeControlId[] = [
  '5+0',
  '10+0',
  'unlimited',
] as const;

export function opponentToStepIndex(id: QuickOpponentId): number {
  const idx = QUICK_OPPONENT_STEPS.indexOf(id);
  return idx >= 0 ? idx : 1;
}

export function stepIndexToOpponent(index: number): QuickOpponentId {
  const clamped = Math.max(0, Math.min(QUICK_OPPONENT_STEPS.length - 1, Math.round(index)));
  return QUICK_OPPONENT_STEPS[clamped];
}

export function sideToOptionIndex(side: SidePreference): number {
  const idx = QUICK_SIDE_OPTIONS.indexOf(side);
  return idx >= 0 ? idx : 0;
}

export function clockToOptionIndex(tc: TimeControlId): number {
  const idx = QUICK_CLOCK_OPTIONS.indexOf(tc);
  return idx >= 0 ? idx : 0;
}

export function formatCompactClockToken(tc: TimeControlId): string {
  switch (tc) {
    case '5+0':
      return '5m';
    case '10+0':
      return '10m';
    case 'unlimited':
      return '∞';
    default:
      return tc;
  }
}
