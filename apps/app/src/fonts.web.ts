import { Changa_300Light } from '@expo-google-fonts/changa/300Light';
import { Changa_400Regular } from '@expo-google-fonts/changa/400Regular';
import { Changa_500Medium } from '@expo-google-fonts/changa/500Medium';
import { Changa_600SemiBold } from '@expo-google-fonts/changa/600SemiBold';
import { Changa_700Bold } from '@expo-google-fonts/changa/700Bold';
import { Saira_400Regular } from '@expo-google-fonts/saira/400Regular';
import { Saira_500Medium } from '@expo-google-fonts/saira/500Medium';
import { Saira_600SemiBold } from '@expo-google-fonts/saira/600SemiBold';
import { Saira_700Bold } from '@expo-google-fonts/saira/700Bold';
import { DIGITS_UNICODE_RANGE, WEB_NUM_FAMILY, WEB_TEXT_FAMILY } from '@engaz/ui/fonts';
import { Asset } from 'expo-asset';

const TEXT: readonly [number, number][] = [
  [300, Changa_300Light],
  [400, Changa_400Regular],
  [500, Changa_500Medium],
  [600, Changa_600SemiBold],
  [700, Changa_700Bold],
];
const NUM: readonly [number, number][] = [
  [400, Saira_400Regular],
  [500, Saira_500Medium],
  [600, Saira_600SemiBold],
  [700, Saira_700Bold],
];

function face(family: string, uri: string, weight: number, range?: string): string {
  const unicode = range ? `unicode-range:${range};` : '';
  return `@font-face{font-family:'${family}';src:url('${uri}') format('truetype');font-weight:${weight};font-style:normal;font-display:swap;${unicode}}`;
}

/**
 * Spec 9.2 on the web: one family for all text. Saira comes after Changa with a unicode-range for the digits, and for a
 * character in that range the last matching face wins, so every number in running text is Saira. The files are in
 * the web export, so this also works offline inside Electron.
 */
export async function loadFonts(): Promise<void> {
  if (typeof document === 'undefined' || document.querySelector('style[data-engaz-fonts]')) return;
  const rules: string[] = [];
  for (const [weight, font] of TEXT) rules.push(face(WEB_TEXT_FAMILY, Asset.fromModule(font).uri, weight));
  for (const [weight, font] of NUM) {
    const uri = Asset.fromModule(font).uri;
    rules.push(face(WEB_TEXT_FAMILY, uri, weight, DIGITS_UNICODE_RANGE));
    rules.push(face(WEB_NUM_FAMILY, uri, weight));
  }
  const style = document.createElement('style');
  style.dataset.engazFonts = '1';
  style.textContent = rules.join('\n');
  document.head.appendChild(style);
  await Promise.all([
    ...TEXT.map(([weight]) => document.fonts.load(`${weight} 16px '${WEB_TEXT_FAMILY}'`)),
    ...NUM.map(([weight]) => document.fonts.load(`${weight} 16px '${WEB_NUM_FAMILY}'`)),
  ]).catch(() => undefined);
}
