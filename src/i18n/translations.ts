import { enTranslations } from './en';
import { esTranslations } from './es';
import { frTranslations } from './fr';
import { zhTranslations } from './zh';
import type { Locale, TranslationDict } from './types';

export {
  LOCALE_OPTIONS,
  detectInitialLocale,
  saveLocale,
  type Locale,
  type TranslationDict,
} from './types';

export const TRANSLATIONS: Record<Locale, TranslationDict> = {
  en: enTranslations,
  zh: zhTranslations,
  es: esTranslations,
  fr: frTranslations,
};

export function formatTimeControlHuman(
  initialMs: number,
  incrementMs: number,
  t: TranslationDict
): string {
  if (initialMs <= 0) return t.common.noClock;
  const mins = Math.round(initialMs / 60_000);
  const incSec = Math.round(incrementMs / 1000);
  if (incSec > 0) {
    return `${mins}${t.common.minUnit} + ${incSec}${t.common.secMoveUnit}`;
  }
  return `${mins}${t.common.minUnit}`;
}

export function formatRelativeTime(createdAtMs: number, nowMs: number, t: TranslationDict): string {
  const diffSec = Math.max(0, Math.floor((nowMs - createdAtMs) / 1000));
  if (diffSec < 45) return t.common.justNow;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}${t.common.minAgo}`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}${t.common.hrAgo}`;
}
