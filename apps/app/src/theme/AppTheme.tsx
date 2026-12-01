import { ThemeProvider } from '@engaz/ui';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';
import { writePref } from '../prefs';
import { densityFor, resolveLite, resolveScheme, type LitePref, type ThemePref } from './preferences';
import { isWeakDevice } from './weak-device';

interface ThemePrefsState {
  themePref: ThemePref;
  litePref: LitePref;
  setThemePref(pref: ThemePref): Promise<void>;
  setLitePref(pref: LitePref): Promise<void>;
}

const ThemePrefsContext = createContext<ThemePrefsState | null>(null);

export function AppTheme({ initialTheme, initialLite, children }: { initialTheme: ThemePref; initialLite: LitePref; children: ReactNode }) {
  const system = useColorScheme();
  const { width } = useWindowDimensions();
  const [themePref, setTheme] = useState(initialTheme);
  const [litePref, setLite] = useState(initialLite);
  const weak = useMemo(() => isWeakDevice(), []);
  const prefs = useMemo<ThemePrefsState>(
    () => ({
      themePref,
      litePref,
      // M1b T14-m2: the choice applies now even if the device refuses to store it, and these promises never reject.
      async setThemePref(pref) {
        setTheme(pref);
        await writePref('theme', pref).catch((cause: unknown) => console.warn('ENGAZ: the theme choice was not saved', cause));
      },
      async setLitePref(pref) {
        setLite(pref);
        await writePref('lite', pref).catch((cause: unknown) => console.warn('ENGAZ: the light-mode choice was not saved', cause));
      },
    }),
    [themePref, litePref],
  );
  return (
    <ThemePrefsContext.Provider value={prefs}>
      <ThemeProvider scheme={resolveScheme(themePref, system)} lite={resolveLite(litePref, weak)} density={densityFor(width)}>
        {children}
      </ThemeProvider>
    </ThemePrefsContext.Provider>
  );
}

export function useThemePrefs(): ThemePrefsState {
  const value = useContext(ThemePrefsContext);
  if (!value) throw new Error('useThemePrefs must be used inside AppTheme');
  return value;
}
