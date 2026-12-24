import {
  listBotProfiles,
  normalizeBotId,
} from '../shared/bots/botRegistry';
import type { BotLevel, SidePreference, TimeControlId } from '../shared/types';

export type QuickOpponentId = BotLevel;

export function getQuickOpponentSteps(): readonly QuickOpponentId[] {
  return listBotProfiles().map((profile) => profile.id);
}

export const QUICK_OPPONENT_STEPS: readonly QuickOpponentId[] = getQuickOpponentSteps();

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
  const steps = getQuickOpponentSteps();
  const canonical = normalizeBotId(id);
  const idx = steps.indexOf(canonical);
  return idx >= 0 ? idx : Math.min(2, Math.max(0, steps.length - 1));
}

export function stepIndexToOpponent(index: number): QuickOpponentId {
  const steps = getQuickOpponentSteps();
  const clamped = Math.max(0, Math.min(steps.length - 1, Math.round(index)));
  return steps[clamped] ?? 'lv2_valkyrie';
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
