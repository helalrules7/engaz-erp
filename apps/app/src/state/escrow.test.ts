import { describe, expect, it } from 'vitest';
import { escrowKeysFrom, openEscrowCopy, shouldWriteEscrowAfterLogin } from './escrow';

describe('escrow keys after a master key rotation (R-M6, D1)', () => {
  it('reads the keys of a login refusal body, and nothing from a body without one', () => {
    expect(escrowKeysFrom({ error: 'user_disabled', dbKeyEscrowHex: 'aa' })).toEqual({ current: 'aa', previous: [] });
    expect(escrowKeysFrom({ error: 'user_disabled', dbKeyEscrowHex: 'aa', dbKeyEscrowPreviousHex: ['bb', 'cc'] })).toEqual({ current: 'aa', previous: ['bb', 'cc'] });
    expect(escrowKeysFrom({ error: 'device_revoked', wipe: true })).toBeNull();
  });

  it('opens with the current key first, then each previous one in order, and says whether an older one did', () => {
    const copyFor = (keyHex: string) => (hex: string) => (hex === keyHex ? 'db-key' : null);
    const keys = { current: 'aa', previous: ['bb', 'cc'] };
    expect(openEscrowCopy(keys, copyFor('aa'))).toEqual({ key: 'db-key', previous: false });
    expect(openEscrowCopy(keys, copyFor('cc'))).toEqual({ key: 'db-key', previous: true });
  });

  it('gives nothing when no key opens the copy', () => {
    expect(openEscrowCopy({ current: 'aa', previous: [] }, () => null)).toBeNull();
    expect(openEscrowCopy({ current: 'aa', previous: ['bb'] }, () => null)).toBeNull();
  });

  it('after a password login writes a missing copy only where no PIN setup will write it, and wraps an old one again on every vault (review N7)', () => {
    // The browser, first login: the PIN setup writes the copy with this login's key. Writing it now would leave an escrow-only profile when the tab closes before the PIN, which M1b never did.
    expect(shouldWriteEscrowAfterLogin({ exists: false, opensWithCurrent: false }, true)).toBe(false);
    // The desktop (no PIN copy of the key) writes its copy here; native has no copy and its vault does nothing.
    expect(shouldWriteEscrowAfterLogin({ exists: false, opensWithCurrent: false }, false)).toBe(true);
    // A copy that opened only with an older master's key is wrapped again, with or without a PIN copy; one that opens already stays.
    expect([true, false].map((pinUnlocksKey) => shouldWriteEscrowAfterLogin({ exists: true, opensWithCurrent: false }, pinUnlocksKey))).toEqual([true, true]);
    expect([true, false].map((pinUnlocksKey) => shouldWriteEscrowAfterLogin({ exists: true, opensWithCurrent: true }, pinUnlocksKey))).toEqual([false, false]);
  });
});
