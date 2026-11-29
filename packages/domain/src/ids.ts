import { v5 as uuidv5, v7 as uuidv7 } from 'uuid';

/** Namespace for every deterministic id in this product. Never change it: ids already stored depend on it. */
export const ALATIF_NAMESPACE = '6f1c7a52-3c1e-4c2a-9a37-2f0b6f0d8e11';

export function newId(): string {
  return uuidv7();
}

export function journalEntryId(documentId: string, postingVersion: number): string {
  return uuidv5(`journal-entry:${documentId}:${postingVersion}`, ALATIF_NAMESPACE);
}

export function journalLineId(entryId: string, lineNo: number): string {
  return uuidv5(`journal-line:${entryId}:${lineNo}`, ALATIF_NAMESPACE);
}
