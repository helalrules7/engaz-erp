import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { density as DENSITIES, palettes, type Density, type DensityTokens, type Palette, type Scheme } from './tokens';

export interface Theme {
  scheme: Scheme;
  palette: Palette;
  density: Density;
  d: DensityTokens;
  /** Decision D4: solid surfaces, no blur, no shadows, no gradients. */
  lite: boolean;
  isWeb: boolean;
}

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ scheme, lite, density, children }: { scheme: Scheme; lite: boolean; density: Density; children: ReactNode }) {
  const value = useMemo<Theme>(
    () => ({ scheme, palette: palettes[scheme], density, d: DENSITIES[density], lite, isWeb: Platform.OS === 'web' }),
    [scheme, lite, density],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside ThemeProvider');
  return theme;
}
