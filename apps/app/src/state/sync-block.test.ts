import { describe, expect, it } from 'vitest';
import { canPasswordLogin, SYNC_BLOCK_TEXT, syncBlockKindOf, type SyncBlockKind } from './sync-block';

describe('paused sync by kind (M1b final re-review)', () => {
  it('names the kind of every auth failure', () => {
    expect(syncBlockKindOf({ kind: 'device_revoked', wipe: false })).toBe('revoked');
    expect(syncBlockKindOf({ kind: 'device_unknown' })).toBe('unknown');
    expect(syncBlockKindOf({ kind: 'signed_out', reason: 'user_disabled' })).toBe('disabled');
    expect(syncBlockKindOf({ kind: 'signed_out', reason: 'invalid_refresh' })).toBe('expired');
  });

  it('offers the password login everywhere but on a device revoked without wipe (D3)', () => {
    const kinds: (SyncBlockKind | null)[] = ['expired', 'unknown', 'revoked', 'disabled', null];
    expect(kinds.map(canPasswordLogin)).toEqual([true, true, false, true, false]);
  });

  it('tells a revoked device to export, then erase; a disabled user to export, and to erase only if the account stays disabled (D3)', () => {
    expect(SYNC_BLOCK_TEXT.revoked).toBe('state.blocked.revoked');
    expect(SYNC_BLOCK_TEXT.disabled).toBe('state.blocked.disabled');
  });
});
