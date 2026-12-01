import { describe, expect, it, vi } from 'vitest';
import type { WipeClearance } from './wipe-rules';
import { clearLocalData, decideClearance, type ClearanceSteps, type WipeSteps } from './wipe-flow';

class PendingWork extends Error {}

function clearanceSteps(overrides: Partial<ClearanceSteps> = {}): ClearanceSteps {
  return {
    countPending: async () => 0,
    askWipeLocked: async () => true,
    askExportFirst: async () => true,
    exportFile: async () => 3,
    askSentThenWipe: async () => true,
    countNow: async () => 3,
    countChanged: (exported, now) => new Error(`changed ${exported} -> ${now}`),
    ...overrides,
  };
}

/**
 * counts: the answers of countPending, one per call (the last one repeats); null: the queue could not be read.
 * session: whether the session row is still there after the failure (T11-m6).
 */
function wipeSteps(failure: unknown, counts: (number | null)[] = [0], confirm = true, session = true): WipeSteps & { reconnected: number; asked: number; wiped: WipeClearance[] } {
  let call = 0;
  const steps = {
    reconnected: 0,
    asked: 0,
    wiped: [] as WipeClearance[],
    wipeLocal: async (clearance: WipeClearance) => {
      steps.wiped.push(clearance);
      if (failure !== undefined) throw failure;
    },
    isPendingWork: (cause: unknown) => cause instanceof PendingWork,
    countPending: async () => counts[Math.min(call++, counts.length - 1)] ?? null,
    confirmForget: async () => {
      steps.asked += 1;
      return confirm;
    },
    hasSession: async () => session,
    reconnect: async () => {
      steps.reconnected += 1;
    },
  };
  return steps;
}

describe('clearance before a wipe (final review I2: the local-work rule)', () => {
  it('goes ahead without a question when nothing waits', async () => {
    const askExportFirst = vi.fn(async () => true);
    expect(await decideClearance(clearanceSteps({ askExportFirst }))).toEqual({ discardPending: false });
    expect(askExportFirst).not.toHaveBeenCalled();
  });

  it('exports first, asks a second time, counts again, and lets only the exported ops go', async () => {
    const log: string[] = [];
    let secondQuestion: number | undefined;
    const result = await decideClearance(
      clearanceSteps({
        countPending: async () => 3,
        askExportFirst: async () => (log.push('askExportFirst'), true),
        exportFile: async () => (log.push('exportFile'), 2),
        askSentThenWipe: async (exported) => (log.push('askSentThenWipe'), (secondQuestion = exported), true),
        countNow: async () => (log.push('countNow'), 2),
      }),
    );
    expect(log).toEqual(['askExportFirst', 'exportFile', 'askSentThenWipe', 'countNow']);
    expect(secondQuestion).toBe(2);
    expect(result).toEqual({ discardPending: true, expectedPending: 2 });
  });

  it('keeps everything when the user does not export, or does not confirm after the export', async () => {
    const exportFile = vi.fn(async () => 3);
    expect(await decideClearance(clearanceSteps({ countPending: async () => 3, askExportFirst: async () => false, exportFile }))).toBeNull();
    expect(exportFile).not.toHaveBeenCalled();
    expect(await decideClearance(clearanceSteps({ countPending: async () => 3, askSentThenWipe: async () => false }))).toBeNull();
  });

  it('stops when an op was written between the export and the second yes', async () => {
    await expect(decideClearance(clearanceSteps({ countPending: async () => 3, countNow: async () => 4 }))).rejects.toThrow('changed 3 -> 4');
  });

  it('asks before losing data nobody can read, and keeps it on a no', async () => {
    expect(await decideClearance(clearanceSteps({ countPending: async () => null }))).toEqual({ discardPending: false, unreadable: true });
    expect(await decideClearance(clearanceSteps({ countPending: async () => null, askWipeLocked: async () => false }))).toBeNull();
  });
});

describe('a wipe that fails (final review M1, review m6, T11-m6)', () => {
  it('lets the key go after a clean wipe, with no reconnect', async () => {
    const steps = wipeSteps(undefined);
    const clearance = { discardPending: false };
    await clearLocalData(steps, clearance);
    expect(steps.wiped).toEqual([clearance]);
    expect(steps.reconnected).toBe(0);
  });

  it('keeps the key and reconnects when an op was written after the count', async () => {
    const steps = wipeSteps(new PendingWork('1 pending'));
    await expect(clearLocalData(steps, { discardPending: true, expectedPending: 2 })).rejects.toThrow('1 pending');
    expect([steps.reconnected, steps.asked]).toEqual([1, 0]);
  });

  it("goes on after any other failure only for the owner's revoke + wipe or a confirmed unreadable wipe", async () => {
    for (const clearance of [{ discardPending: true }, { discardPending: false, unreadable: true }]) {
      const steps = wipeSteps(new Error('disk'), [5]);
      await clearLocalData(steps, clearance);
      expect([steps.reconnected, steps.asked]).toEqual([0, 0]);
    }
  });

  it('offers "forget the data" only with a queue that was read and is empty, and checks it again after the yes', async () => {
    const forgotten = wipeSteps(new Error('disk'), [0, 0]);
    await clearLocalData(forgotten, { discardPending: false });
    expect([forgotten.reconnected, forgotten.asked]).toEqual([0, 1]);
    for (const counts of [[3], [null], [0, 2]]) {
      const kept = wipeSteps(new Error('disk'), counts);
      await expect(clearLocalData(kept, { discardPending: false })).rejects.toThrow('disk');
      expect(kept.reconnected).toBe(1);
    }
  });

  it('keeps the key on a no, and after an export-then-wipe that failed with ops still queued', async () => {
    const no = wipeSteps(new Error('disk'), [0], false);
    await expect(clearLocalData(no, { discardPending: false })).rejects.toThrow('disk');
    expect([no.reconnected, no.asked]).toEqual([1, 1]);
    const exported = wipeSteps(new Error('disk'), [3]);
    await expect(clearLocalData(exported, { discardPending: true, expectedPending: 3 })).rejects.toThrow('disk');
    expect([exported.reconnected, exported.asked]).toEqual([1, 0]);
    expect(exported.wiped).toEqual([{ discardPending: true, expectedPending: 3 }]);
  });

  it('does not sync again when the failed clear already removed the session row (T11-m6)', async () => {
    const steps = wipeSteps(new Error('disk'), [3], true, false);
    await expect(clearLocalData(steps, { discardPending: false })).rejects.toThrow('disk');
    expect([steps.reconnected, steps.asked]).toEqual([0, 0]);
  });

  it('still throws the wipe error, and does not sync, when the session check itself fails', async () => {
    const steps = wipeSteps(new Error('disk'), [3]);
    steps.hasSession = async () => {
      throw new Error('session read failed');
    };
    await expect(clearLocalData(steps, { discardPending: false })).rejects.toThrow('disk');
    expect(steps.reconnected).toBe(0);
  });
});
