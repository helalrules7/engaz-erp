import { describe, expect, it } from 'vitest';
import { ENGAZ_NAMESPACE, journalEntryId, journalLineId, newId } from './ids';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UUID_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DOC = '0193a0c4-0000-7000-8000-000000000001';

describe('ids', () => {
  it('creates v7 ids', () => {
    expect(newId()).toMatch(UUID_V7);
    expect(newId()).not.toBe(newId());
  });

  it('derives the same journal ids from the same inputs on any device', () => {
    expect(journalEntryId(DOC, 1)).toBe(journalEntryId(DOC, 1));
    expect(journalEntryId(DOC, 1)).toMatch(UUID_V5);
    expect(journalEntryId(DOC, 2)).not.toBe(journalEntryId(DOC, 1));
    const entryId = journalEntryId(DOC, 1);
    expect(journalLineId(entryId, 1)).not.toBe(journalLineId(entryId, 2));
  });

  it('pins ENGAZ_NAMESPACE with golden values', () => {
    expect(ENGAZ_NAMESPACE).toBe('6f1c7a52-3c1e-4c2a-9a37-2f0b6f0d8e11');
    expect(journalEntryId(DOC, 1)).toBe('759d5167-5bcd-5f3c-a779-8c6b3b983031');
    expect(journalLineId('759d5167-5bcd-5f3c-a779-8c6b3b983031', 1)).toBe('a4b5a39a-566c-5279-913d-d72dc608cb56');
  });
});
