import { createTranslator, type MessageKey, type MessageParams } from '@engaz/i18n';

const arabic = createTranslator('ar');
const english = createTranslator('en');

/** The main process does not know the user's language, so a dialog says it in Arabic, then in English. */
export function desktopText(key: MessageKey, params?: MessageParams): string {
  return `${arabic(key, params)}\n\n${english(key, params)}`;
}
