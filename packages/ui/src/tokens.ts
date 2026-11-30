/**
 * Design tokens copied from the approved screens (Design-System, Main = dark, Dashboard-Light, Accountant-Home and the
 * Mobile-* boards of the UI canvas). The canvas HTML is not in the repo: these values are the record. Pure TypeScript
 * with no react-native import, so tests and the app's pure modules can read it (`@engaz/ui/tokens`).
 */

export type Scheme = 'light' | 'dark';
export type Density = 'desktop' | 'mobile';
export type FontWeight = 300 | 400 | 500 | 600 | 700;
export type StatusTone = 'ok' | 'offline' | 'upload' | 'wait' | 'done' | 'danger';
export type ChipColor = 'amber' | 'violet' | 'sky' | 'rose' | 'green';
export type TextVariant = 'display' | 'hero' | 'count' | 'kpi' | 'title' | 'section' | 'body' | 'small' | 'micro';

/** Spec 9.1 accent scale (the Design-System swatches). */
export const amber = { 100: '#fde68a', 200: '#fcd34d', 400: '#f59e0b', 600: '#d97706', 700: '#b45309' } as const;
export const glow = 'rgba(245,158,11,.45)';

export interface Palette {
  background: string;
  /** CSS radial gradients over `background` (web only; native draws two soft orbs instead). */
  backgroundImage: string;
  text: string;
  muted: string;
  tabInactive: string;
  tabActive: string;
  glassBg: string;
  glassBorder: string;
  glassShadow: string;
  solidBg: string;
  solidBorder: string;
  solidShadow: string | null;
  divider: string;
  /** Flat fallback under clayGradient (lite mode, or no gradient support). */
  clayBg: string;
  clayGradient: string;
  clayText: string;
  clayShadow: string;
  clayPressedBg: string;
  clayPressedShadow: string;
  primaryBg: string;
  primaryGradient: string;
  primaryText: string;
  primaryShadow: string;
  fieldBg: string;
  fieldShadow: string;
  fieldFocusBg: string;
  fieldFocusRing: string;
  insetBg: string;
  insetShadow: string;
  kbdBg: string;
  hover: string;
  userCardBg: string;
  pos: string;
  neg: string;
  warn: string;
  status: Record<StatusTone, { fg: string; bg: string }>;
  badgeBg: string;
  badgeGradient: string;
  badgeText: string;
  reviewBg: string;
  reviewBorder: string;
  reviewText: string;
  orbPrimary: string;
  orbSecondary: string;
  collapseBg: string;
  collapseFg: string;
  overlay: string;
}

const PRIMARY_GRADIENT = `linear-gradient(180deg, ${amber[200]}, ${amber[400]} 55%, ${amber[700]})`;
const PRIMARY_SHADOW = `inset 0 1px 0 rgba(255,255,255,.55), inset 0 -3px 0 rgba(0,0,0,.18), 0 8px 22px ${glow}`;
const BADGE_GRADIENT = 'linear-gradient(180deg, #fb7185, #e11d48)';
const FOCUS_RING = `0 0 0 2px ${amber[400]}, 0 0 0 6px rgba(245,158,11,.18)`;

export const palettes: Record<Scheme, Palette> = {
  light: {
    background: '#edf0f4',
    backgroundImage:
      'radial-gradient(900px 480px at 88% -8%, rgba(251,191,36,.34), transparent 62%), radial-gradient(700px 480px at 6% 108%, rgba(251,146,60,.24), transparent 60%)',
    text: '#1e2430',
    muted: '#566070',
    tabInactive: '#4a5262',
    tabActive: '#92400e',
    glassBg: 'rgba(255,255,255,.6)',
    glassBorder: 'rgba(255,255,255,.9)',
    glassShadow: '0 10px 30px rgba(15,23,42,.08), inset 0 1px 0 #fff',
    solidBg: '#ffffff',
    solidBorder: '#e4e8ee',
    solidShadow: '0 6px 18px rgba(15,23,42,.05)',
    divider: '#eef0f3',
    clayBg: '#f6f7f9',
    clayGradient: 'linear-gradient(180deg, #fff, #eef1f5)',
    clayText: '#2c3242',
    clayShadow: 'inset 0 1px 0 #fff, inset 0 -2px 0 rgba(15,23,42,.07), 0 4px 10px rgba(15,23,42,.09)',
    clayPressedBg: '#e9ecf1',
    clayPressedShadow: 'inset 0 3px 7px rgba(15,23,42,.18)',
    primaryBg: amber[400],
    primaryGradient: PRIMARY_GRADIENT,
    primaryText: '#2b1800',
    primaryShadow: PRIMARY_SHADOW,
    fieldBg: '#f1f3f6',
    fieldShadow: 'inset 0 2px 4px rgba(15,23,42,.08)',
    fieldFocusBg: '#ffffff',
    fieldFocusRing: FOCUS_RING,
    insetBg: '#e4e8ee',
    insetShadow: 'inset 0 2px 5px rgba(15,23,42,.13)',
    kbdBg: '#ffffff',
    hover: 'rgba(255,255,255,.7)',
    userCardBg: 'rgba(255,255,255,.75)',
    pos: '#047857',
    neg: '#c81e1e',
    warn: '#b45309',
    status: {
      ok: { fg: '#047857', bg: 'rgba(5,150,105,.12)' },
      offline: { fg: '#92400e', bg: 'rgba(245,158,11,.2)' },
      upload: { fg: '#0369a1', bg: 'rgba(56,189,248,.15)' },
      wait: { fg: '#92400e', bg: 'rgba(245,158,11,.16)' },
      done: { fg: '#047857', bg: 'rgba(16,185,129,.1)' },
      danger: { fg: '#c81e1e', bg: 'rgba(200,30,30,.1)' },
    },
    badgeBg: '#e11d48',
    badgeGradient: BADGE_GRADIENT,
    badgeText: '#ffffff',
    reviewBg: '#fffaf0',
    reviewBorder: '#fde7b6',
    reviewText: '#92400e',
    orbPrimary: 'rgba(251,191,36,.18)',
    orbSecondary: 'rgba(251,146,60,.12)',
    collapseBg: '#1e2430',
    collapseFg: '#ffffff',
    overlay: 'rgba(15,23,42,.35)',
  },
  dark: {
    background: '#090c13',
    backgroundImage:
      'radial-gradient(900px 480px at 88% -8%, rgba(245,158,11,.26), transparent 62%), radial-gradient(700px 480px at 6% 108%, rgba(234,88,12,.22), transparent 60%)',
    text: '#e7ebf2',
    muted: '#a9b2c1',
    tabInactive: '#a9b2c1',
    tabActive: '#fbbf24',
    glassBg: 'rgba(255,255,255,.055)',
    glassBorder: 'rgba(255,255,255,.09)',
    glassShadow: 'inset 0 1px 0 rgba(255,255,255,.06), 0 12px 32px rgba(0,0,0,.35)',
    solidBg: '#10151f',
    solidBorder: 'rgba(255,255,255,.08)',
    solidShadow: null,
    divider: 'rgba(127,127,127,.16)',
    clayBg: '#20252f',
    clayGradient: 'linear-gradient(180deg, #262c38, #1a1f29)',
    clayText: '#d5dbe6',
    clayShadow: 'inset 0 1px 0 rgba(255,255,255,.08), inset 0 -2px 0 rgba(0,0,0,.38), 0 4px 10px rgba(0,0,0,.35)',
    clayPressedBg: '#161a22',
    clayPressedShadow: 'inset 0 3px 7px rgba(0,0,0,.5)',
    primaryBg: amber[400],
    primaryGradient: PRIMARY_GRADIENT,
    primaryText: '#2b1800',
    primaryShadow: PRIMARY_SHADOW,
    fieldBg: '#161b25',
    fieldShadow: 'inset 0 2px 4px rgba(0,0,0,.4)',
    fieldFocusBg: '#10151f',
    fieldFocusRing: FOCUS_RING,
    insetBg: 'rgba(0,0,0,.30)',
    insetShadow: 'inset 0 2px 7px rgba(0,0,0,.6)',
    kbdBg: 'rgba(255,255,255,.08)',
    hover: 'rgba(255,255,255,.05)',
    userCardBg: 'rgba(255,255,255,.05)',
    pos: '#34d399',
    neg: '#f87171',
    warn: '#f59e0b',
    status: {
      ok: { fg: '#34d399', bg: 'rgba(52,211,153,.12)' },
      offline: { fg: '#fbbf24', bg: 'rgba(245,158,11,.18)' },
      upload: { fg: '#7dd3fc', bg: 'rgba(56,189,248,.13)' },
      wait: { fg: '#fbbf24', bg: 'rgba(245,158,11,.14)' },
      done: { fg: '#34d399', bg: 'rgba(16,185,129,.12)' },
      danger: { fg: '#f87171', bg: 'rgba(248,113,113,.14)' },
    },
    badgeBg: '#e11d48',
    badgeGradient: BADGE_GRADIENT,
    badgeText: '#ffffff',
    reviewBg: 'rgba(245,158,11,.10)',
    reviewBorder: 'rgba(245,158,11,.30)',
    reviewText: '#fbbf24',
    orbPrimary: 'rgba(245,158,11,.10)',
    orbSecondary: 'rgba(234,88,12,.08)',
    collapseBg: '#e7ebf2',
    collapseFg: '#111111',
    overlay: 'rgba(0,0,0,.55)',
  },
};

/** The icon chips of the KPI cards and task tiles. `fallback` is the flat color where gradients are off. */
export const chipGradients: Record<ChipColor, { gradient: string; fallback: string; text: string }> = {
  amber: { gradient: `linear-gradient(180deg, ${amber[200]}, ${amber[400]} 60%, ${amber[600]})`, fallback: amber[400], text: '#2b1800' },
  violet: { gradient: 'linear-gradient(180deg, #c4b5fd, #8b5cf6 60%, #6d28d9)', fallback: '#8b5cf6', text: '#ffffff' },
  sky: { gradient: 'linear-gradient(180deg, #7dd3fc, #0ea5e9 60%, #0369a1)', fallback: '#0ea5e9', text: '#ffffff' },
  rose: { gradient: 'linear-gradient(180deg, #fda4af, #f43f5e 60%, #be123c)', fallback: '#f43f5e', text: '#ffffff' },
  green: { gradient: 'linear-gradient(180deg, #86efac, #22c55e 60%, #15803d)', fallback: '#22c55e', text: '#ffffff' },
};
export const chipShadow = 'inset 0 1px 0 rgba(255,255,255,.5), inset 0 -2px 0 rgba(0,0,0,.2), 0 5px 12px rgba(0,0,0,.18)';

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, gutter: 14, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const radius = { sm: 10, md: 12, iconTile: 13, lg: 16, xl: 18, xxl: 22, bar: 24, pill: 999 } as const;

/** Decision D5: 900 px and up gets the sidebar; below it, bottom tabs. */
export const layout = {
  desktopBreakpoint: 900,
  sidebarWidth: 240,
  railWidth: 76,
  railItem: 44,
  pagePadding: 16,
  tabBarHeight: 64,
  tabBarInset: 14,
  tabBarRadius: 24,
  mobileContentBottom: 96,
  kpiMinWidth: 210,
} as const;

export interface DensityTokens {
  controlHeight: number;
  controlHeightSm: number;
  radiusGlass: number;
  radiusSolid: number;
  radiusClay: number;
  cardPadding: number;
  /** CSS backdrop-filter for glass on the web (decision D4). */
  blur: string;
}

export const density: Record<Density, DensityTokens> = {
  desktop: { controlHeight: 36, controlHeightSm: 32, radiusGlass: 18, radiusSolid: 16, radiusClay: 12, cardPadding: 14, blur: 'blur(18px) saturate(140%)' },
  mobile: { controlHeight: 44, controlHeightSm: 36, radiusGlass: 20, radiusSolid: 18, radiusClay: 14, cardPadding: 13, blur: 'blur(16px) saturate(140%)' },
};

const TYPE: Record<TextVariant, { desktop: number; mobile: number; weight: FontWeight; tight?: true }> = {
  display: { desktop: 30, mobile: 26, weight: 700, tight: true },
  hero: { desktop: 30, mobile: 30, weight: 700, tight: true },
  count: { desktop: 26, mobile: 24, weight: 700, tight: true },
  kpi: { desktop: 24, mobile: 19, weight: 700 },
  title: { desktop: 20, mobile: 20, weight: 700 },
  section: { desktop: 15, mobile: 14.5, weight: 700 },
  body: { desktop: 13, mobile: 14, weight: 400 },
  small: { desktop: 12, mobile: 12.5, weight: 400 },
  micro: { desktop: 11.5, mobile: 11.5, weight: 500 },
};

export function textSpec(variant: TextVariant, densityName: Density): { size: number; weight: FontWeight; lineHeight: number } {
  const spec = TYPE[variant];
  return { size: spec[densityName], weight: spec.weight, lineHeight: spec.tight ? 1.3 : densityName === 'desktop' ? 1.6 : 1.55 };
}
