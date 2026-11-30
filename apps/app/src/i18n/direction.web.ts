import { directionOf, type Language } from '@engaz/i18n';

/** React Native Web writes logical CSS (margin-inline-start, ...), so <html dir> flips the layout with no reload (D16). */
export async function applyDirection(language: Language): Promise<'ready' | 'restarting'> {
  if (typeof document !== 'undefined') {
    document.documentElement.dir = directionOf(language);
    document.documentElement.lang = language;
  }
  return 'ready';
}
