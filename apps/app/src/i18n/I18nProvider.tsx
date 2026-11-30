import { createTranslator, directionOf, type Language, type Translate } from '@engaz/i18n';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { writePref } from '../prefs';
import { applyDirection } from './direction';
import { setRuntimeLanguage } from './runtime';

interface I18nState {
  language: Language;
  dir: 'rtl' | 'ltr';
  t: Translate;
  /** Saves the choice; native then reloads (spec 9.5), the web switches in place (decision D16). */
  setLanguage(language: Language): Promise<void>;
}

const I18nContext = createContext<I18nState | null>(null);

export function I18nProvider({ initial, children }: { initial: Language; children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(initial);
  const value = useMemo<I18nState>(
    () => ({
      language,
      dir: directionOf(language),
      t: createTranslator(language),
      async setLanguage(next) {
        await writePref('language', next);
        setRuntimeLanguage(next);
        if ((await applyDirection(next)) === 'restarting') return;
        setLanguageState(next);
      },
    }),
    [language],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nState {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside I18nProvider');
  return value;
}
