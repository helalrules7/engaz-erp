import { createTranslator, DEFAULT_LANGUAGE, type Language, type MessageKey, type MessageParams, type Translate } from '@engaz/i18n';

let current: { language: Language; translate: Translate } = { language: DEFAULT_LANGUAGE, translate: createTranslator(DEFAULT_LANGUAGE) };

/** For code outside React (app state, error texts, dialogs). The I18nProvider keeps it in step with the screen. */
export function t(key: MessageKey, params?: MessageParams): string {
  return current.translate(key, params);
}

export function currentLanguage(): Language {
  return current.language;
}

export function setRuntimeLanguage(language: Language): void {
  current = { language, translate: createTranslator(language) };
}
