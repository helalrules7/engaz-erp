import type { FontWeight } from './tokens';

/** Native family names = the keys the app loads with expo-font (`@expo-google-fonts/changa` 0.4.2). */
export const TEXT_FAMILIES: Record<FontWeight, string> = {
  300: 'Changa_300Light',
  400: 'Changa_400Regular',
  500: 'Changa_500Medium',
  600: 'Changa_600SemiBold',
  700: 'Changa_700Bold',
};

/** `@expo-google-fonts/saira` 0.4.2. No 300 is bundled: light numbers use 400. */
export const NUM_FAMILIES: Record<FontWeight, string> = {
  300: 'Saira_400Regular',
  400: 'Saira_400Regular',
  500: 'Saira_500Medium',
  600: 'Saira_600SemiBold',
  700: 'Saira_700Bold',
};

/** Web @font-face names the app registers (apps/app/src/fonts.web.ts). */
export const WEB_TEXT_FAMILY = 'EngazText';
export const WEB_NUM_FAMILY = 'EngazNum';
const WEB_FALLBACK = 'system-ui, sans-serif';

/** Spec 9.2: on the web Saira draws these inside every text: % + , - . / the digits : and the minus sign U+2212. */
export const DIGITS_UNICODE_RANGE = 'U+0025, U+002B-002F, U+0030-003A, U+2212';

export interface FontStyle {
  fontFamily: string;
  fontWeight?: '300' | '400' | '500' | '600' | '700';
}

const weightName = (weight: FontWeight) => String(weight) as NonNullable<FontStyle['fontWeight']>;

/** Native: one family per weight (Android ignores fontWeight for custom fonts). Web: one family with real weights. */
export function textFont(weight: FontWeight, isWeb: boolean): FontStyle {
  return isWeb ? { fontFamily: `${WEB_TEXT_FAMILY}, ${WEB_FALLBACK}`, fontWeight: weightName(weight) } : { fontFamily: TEXT_FAMILIES[weight] };
}

export function numFont(weight: FontWeight, isWeb: boolean): FontStyle {
  return isWeb
    ? { fontFamily: `${WEB_NUM_FAMILY}, ${WEB_TEXT_FAMILY}, ${WEB_FALLBACK}`, fontWeight: weightName(weight) }
    : { fontFamily: NUM_FAMILIES[weight] };
}
