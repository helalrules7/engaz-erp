import { describe, expect, it } from 'vitest';
import { isOpenDraftState } from './documents';

describe('open drafts', () => {
  it('keeps a draft, and a draft that ingest held, open to its own device; nothing else (final review M7)', () => {
    expect(isOpenDraftState('draft', null)).toBe(true);
    expect(isOpenDraftState('quarantined', 'draft')).toBe(true);
    expect(isOpenDraftState('quarantined', 'posted')).toBe(false);
    expect(isOpenDraftState('posted', null)).toBe(false);
  });
});
