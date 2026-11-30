import type { Language } from '@engaz/i18n';
import { reloadAppAsync } from 'expo';
import { I18nManager } from 'react-native';
import { readPref, writePref } from '../prefs';
import { directionStep } from './language';

const RESTARTED = '1';

/**
 * Spec 9.5 + decision D16: native flips the whole layout once, then reloads (in production too). Review m8: the
 * directionRestart mark allows one reload per start; if forceRTL did not take effect, the app opens anyway.
 */
export async function applyDirection(language: Language): Promise<'ready' | 'restarting'> {
  I18nManager.allowRTL(true);
  const restartedOnce = (await readPref('directionRestart')) === RESTARTED;
  const step = directionStep(language, I18nManager.isRTL, restartedOnce);
  if (step !== 'restart') {
    // Either the reload worked or it did not: the next language change may reload again.
    if (restartedOnce) await writePref('directionRestart', '0').catch(() => undefined);
    return 'ready';
  }
  I18nManager.forceRTL(language === 'ar');
  try {
    await writePref('directionRestart', RESTARTED);
  } catch {
    // No mark, no loop guard: do not reload now; forceRTL applies at the next cold start.
    return 'ready';
  }
  await reloadAppAsync('layout direction changed');
  return 'restarting';
}
