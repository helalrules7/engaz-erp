import { amountSchema } from '@engaz/domain';
import { amountInWords, type Language } from '@engaz/i18n';

/** The amount in words under the field (spec 9.4), or null while the text is not a valid positive amount. */
export function amountPreview(text: string, language: Language): string | null {
  const parsed = amountSchema.safeParse(text.trim());
  return parsed.success ? amountInWords(parsed.data, language) : null;
}
