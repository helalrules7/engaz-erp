import { ar, type MessageKey } from './messages/ar';
import { en } from './messages/en';

export type Language = 'ar' | 'en';
export const LANGUAGES: readonly Language[] = ['ar', 'en'];
/** Decision 14: Arabic first. */
export const DEFAULT_LANGUAGE: Language = 'ar';

export type MessageParams = Readonly<Record<string, string | number>>;
export type Translate = (key: MessageKey, params?: MessageParams) => string;

const CATALOGS: Record<Language, Record<MessageKey, string>> = { ar, en };
const PLACEHOLDER = /\{(\w+)\}/g;

export function isLanguage(value: unknown): value is Language {
  return value === 'ar' || value === 'en';
}

export function directionOf(language: Language): 'rtl' | 'ltr' {
  return language === 'ar' ? 'rtl' : 'ltr';
}

/** {name} takes params.name; a placeholder without a value stays visible, so a missing param shows up in review. */
export function interpolate(template: string, params: MessageParams = {}): string {
  return template.replace(PLACEHOLDER, (match, name: string) => (Object.hasOwn(params, name) ? String(params[name]) : match));
}

export function placeholders(template: string): string[] {
  return [...new Set([...template.matchAll(PLACEHOLDER)].map((match) => match[1] ?? ''))].sort();
}

/**
 * M1b final review m3: a key built from synced data (a status or a cash-box kind that a newer server added) must not
 * crash an older device: the Arabic source text if only English lacks it, else the key itself.
 */
export function createTranslator(language: Language): Translate {
  const catalog: Readonly<Record<string, string>> = CATALOGS[language];
  const source: Readonly<Record<string, string>> = CATALOGS.ar;
  return (key, params) => interpolate(catalog[key] ?? source[key] ?? key, params);
}
