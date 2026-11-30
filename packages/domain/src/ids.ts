import { v5 as uuidv5, v7 as uuidv7 } from 'uuid';

/** Namespace for every deterministic id in this product. Never change it: ids already stored depend on it. */
export const ENGAZ_NAMESPACE = '6f1c7a52-3c1e-4c2a-9a37-2f0b6f0d8e11';

export function newId(): string {
  return uuidv7();
}

export function journalEntryId(documentId: string, postingVersion: number): string {
  return uuidv5(`journal-entry:${documentId}:${postingVersion}`, ENGAZ_NAMESPACE);
}

export function journalLineId(entryId: string, lineNo: number): string {
  return uuidv5(`journal-line:${entryId}:${lineNo}`, ENGAZ_NAMESPACE);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Any UUID in its canonical text form, either case (final review M7: one pattern instead of copies in the API). */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}
