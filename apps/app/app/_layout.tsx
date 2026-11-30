import '../src/polyfills';
import type { Language } from '@engaz/i18n';
import { AppBackground } from '@engaz/ui';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { AppProvider } from '../src/app-state';
import { loadFonts } from '../src/fonts';
import { Gate } from '../src/Gate';
import { applyDirection } from '../src/i18n/direction';
import { I18nProvider } from '../src/i18n/I18nProvider';
import { initialLanguage } from '../src/i18n/language';
import { setRuntimeLanguage } from '../src/i18n/runtime';
import { readPref } from '../src/prefs';
import { AppTheme } from '../src/theme/AppTheme';
import { parseLitePref, parseThemePref, type LitePref, type ThemePref } from '../src/theme/preferences';

interface Boot {
  language: Language;
  theme: ThemePref;
  lite: LitePref;
}

const FONT_WAIT_MS = 3000;

/**
 * Language and layout direction before the first screen (a wrong direction would cost a restart after the PIN), then
 * the fonts, for at most 3 s: a slow font load falls back to system fonts instead of holding the app.
 * null: native is restarting to change direction.
 */
async function bootPreferences(): Promise<Boot | null> {
  const [language, theme, lite] = await Promise.all([readPref('language'), readPref('theme'), readPref('lite')]);
  const boot: Boot = { language: initialLanguage(language), theme: parseThemePref(theme, Platform.OS !== 'web'), lite: parseLitePref(lite) };
  setRuntimeLanguage(boot.language);
  if ((await applyDirection(boot.language)) === 'restarting') return null;
  await Promise.race([loadFonts().catch(() => undefined), new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
  return boot;
}

export default function RootLayout() {
  const [boot, setBoot] = useState<Boot | null>(null);

  useEffect(() => {
    let alive = true;
    bootPreferences()
      .then((value) => {
        if (alive && value) setBoot(value);
      })
      .catch(() => {
        if (alive) setBoot({ language: 'ar', theme: 'system', lite: 'auto' });
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!boot) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  return (
    <I18nProvider initial={boot.language}>
      <AppTheme initialTheme={boot.theme} initialLite={boot.lite}>
        <AppBackground>
          <AppProvider>
            <Gate />
          </AppProvider>
        </AppBackground>
      </AppTheme>
    </I18nProvider>
  );
}
