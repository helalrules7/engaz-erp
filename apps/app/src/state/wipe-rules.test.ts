import { describe, expect, it } from 'vitest';
import { covers, failsOpen, forgetAfterFailedWipe } from './wipe-rules';

/** The answers of countPending, one per call; null: the upload queue could not be read. */
function counts(...values: (number | null)[]): () => Promise<number | null> {
  let call = 0;
  return async () => values[Math.min(call++, values.length - 1)] ?? null;
}

describe('wipe rules', () => {
  it('lets a running wipe cover a later one only when it may discard at least as much', () => {
    expect(covers({ discardPending: true }, { discardPending: false })).toBe(true);
    expect(covers({ discardPending: false }, { discardPending: true })).toBe(false);
    expect(covers({ discardPending: true, expectedPending: 3 }, { discardPending: true })).toBe(false);
    expect(covers({ discardPending: true }, { discardPending: true, expectedPending: 3 })).toBe(true);
  });

  it('documents that covers ignores unreadable: a running wipe that keeps work covers a later confirmed-unreadable wipe', () => {
    const unreadable = { discardPending: false, unreadable: true };
    expect(covers({ discardPending: false }, unreadable)).toBe(true);
    expect(covers({ discardPending: true }, unreadable)).toBe(true);
  });

  it('drops the key after a failed wipe only for the owner revoke + wipe or a confirmed unreadable wipe (final review M1)', () => {
    expect(failsOpen({ discardPending: true })).toBe(true);
    expect(failsOpen({ discardPending: false, unreadable: true })).toBe(true);
    expect(failsOpen({ discardPending: true, expectedPending: 3 })).toBe(false);
    expect(failsOpen({ discardPending: false })).toBe(false);
  });
});

describe('forget the data after a failed wipe (review m6, owner round 2)', () => {
  it('is offered when the upload queue was read and is empty, and forgets only after the yes', async () => {
    const answers: boolean[] = [];
    const yes = async () => {
      answers.push(true);
      return true;
    };
    const no = async () => {
      answers.push(false);
      return false;
    };
    const forget = await forgetAfterFailedWipe(counts(0), yes);
    expect(forget).toEqual({ discardPending: false, unreadable: true });
    expect(failsOpen(forget ?? { discardPending: false })).toBe(true);
    expect(await forgetAfterFailedWipe(counts(0), no)).toBeNull();
    expect(answers).toEqual([true, false]);
  });

  it('is never offered while the queue holds work, and a yes is void if work arrived meanwhile', async () => {
    let asked = 0;
    const yes = async () => {
      asked += 1;
      return true;
    };
    expect(await forgetAfterFailedWipe(counts(3), yes)).toBeNull();
    expect(asked).toBe(0);
    expect(await forgetAfterFailedWipe(counts(0, 1), yes)).toBeNull();
    expect(asked).toBe(1);
  });

  it('is never offered when the queue cannot be read', async () => {
    let asked = 0;
    const yes = async () => {
      asked += 1;
      return true;
    };
    expect(await forgetAfterFailedWipe(counts(null), yes)).toBeNull();
    expect(asked).toBe(0);
  });

  it('is void when the queue becomes unreadable after the yes', async () => {
    let asked = 0;
    const yes = async () => {
      asked += 1;
      return true;
    };
    expect(await forgetAfterFailedWipe(counts(0, null), yes)).toBeNull();
    expect(asked).toBe(1);
  });
});
