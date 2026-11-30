import { layout, type Density, type Scheme } from '@engaz/ui/tokens';

export type ThemePref = 'system' | 'light' | 'dark';
export type LitePref = 'auto' | 'on' | 'off';

/** Spec 9.1 + decision D3: the user chooses; the default follows the system, and the phone starts light. */
export function parseThemePref(value: string | null, isMobile: boolean): ThemePref {
  if (value === 'system' || value === 'light' || value === 'dark') return value;
  return isMobile ? 'light' : 'system';
}

export function parseLitePref(value: string | null): LitePref {
  return value === 'on' || value === 'off' ? value : 'auto';
}

export function resolveScheme(pref: ThemePref, system: string | null | undefined): Scheme {
  if (pref !== 'system') return pref;
  return system === 'dark' ? 'dark' : 'light';
}

/** Decision D4: lite mode by hand, or by itself on a weak device. */
export function resolveLite(pref: LitePref, weakDevice: boolean): boolean {
  return pref === 'on' || (pref === 'auto' && weakDevice);
}

/** Decision D5: the sidebar from 900 px; bottom tabs below. */
export function densityFor(width: number): Density {
  return width >= layout.desktopBreakpoint ? 'desktop' : 'mobile';
}
