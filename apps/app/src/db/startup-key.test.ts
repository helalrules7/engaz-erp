import { describe, expect, it } from 'vitest';
import { startupKey } from './startup-key';

const STORED = 'ab'.repeat(32);
const NEW = 'cd'.repeat(32);

function vault(options: { stored?: string; unreadable?: boolean; escrow?: boolean }) {
  const created: string[] = [];
  return {
    created,
    loadKey: async () => {
      if (options.unreadable) throw new Error('safeStorage cannot decrypt this file');
      return options.stored ?? null;
    },
    createKey: async () => {
      created.push(NEW);
      return NEW;
    },
    hasEscrowCopy: () => options.escrow === true,
  };
}

describe('the key a start opens with (D2, review I5)', () => {
  it('opens with the stored key, and makes a new one only when no copy of any key is left', async () => {
    expect(await startupKey(vault({ stored: STORED, escrow: true }))).toBe(STORED);
    const fresh = vault({});
    expect([await startupKey(fresh), fresh.created]).toEqual([NEW, [NEW]]);
  });

  it('waits for the password login when the keychain copy is gone or unreadable beside an escrow copy; the error screen only without one', async () => {
    for (const options of [{ unreadable: true, escrow: true }, { escrow: true }]) {
      const waiting = vault(options);
      expect([await startupKey(waiting), waiting.created]).toEqual([null, []]);
    }
    await expect(startupKey(vault({ unreadable: true }))).rejects.toThrow('cannot decrypt');
  });
});
