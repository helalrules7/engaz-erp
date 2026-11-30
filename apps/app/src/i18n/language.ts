import { DEFAULT_LANGUAGE, isLanguage, type Language } from '@engaz/i18n';

export function initialLanguage(stored: string | null): Language {
  return isLanguage(stored) ? stored : DEFAULT_LANGUAGE;
}

/** Native lays out the whole app in one direction, fixed at start (I18nManager): a mismatch needs one restart (spec 9.5). */
export function needsDirectionRestart(language: Language, isRTL: boolean): boolean {
  return (language === 'ar') !== isRTL;
}

/**
 * Review m8: what native does at start. 'restart': reload once with the direction forced. 'render': that reload already
 * happened and the direction still does not match, so the app opens in the wrong direction instead of reloading on
 * every start (which would leave local work out of reach behind an endless reload).
 */
export function directionStep(language: Language, isRTL: boolean, restartedOnce: boolean): 'ready' | 'restart' | 'render' {
  if (!needsDirectionRestart(language, isRTL)) return 'ready';
  return restartedOnce ? 'render' : 'restart';
}
