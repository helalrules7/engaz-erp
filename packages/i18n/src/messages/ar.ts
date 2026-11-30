/**
 * The Arabic catalog is the source (Egyptian Arabic, as in M1a). Every key must exist in en.ts with the same
 * {placeholders}: the type of `en` and messages.test.ts enforce both. Each task appends its keys at the end, under a
 * comment that names the task. Messages avoid plural grammar (a label with the number after it), except daysAgo.
 */
export const ar = {
  // core (M1b Task 2)
  'app.name': 'إنجاز',
  'common.save': 'حفظ',
  'common.cancel': 'إلغاء',
  'common.back': 'رجوع',
  'common.retry': 'حاول تاني',
  'common.close': 'قفل',
  'common.continue': 'كمّل',
  'common.loading': 'بيحمّل…',
  'common.comingSoon': 'قريباً',
  'common.none': 'مفيش',
  'common.currency': 'ج.م',
  'common.dash': '—',
  'language.ar': 'العربية',
  'language.en': 'English',
} as const satisfies Record<string, string>;

export type MessageKey = keyof typeof ar;
