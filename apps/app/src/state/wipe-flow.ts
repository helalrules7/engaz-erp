import { failsOpen, forgetAfterFailedWipe, type WipeClearance } from './wipe-rules';

/** What decideClearance needs from the app: the counts, the questions and the export (injected, final review I2). */
export interface ClearanceSteps {
  /** null: the database is locked (web PIN lockout) or unreadable, so nobody can count what is inside. */
  countPending(): Promise<number | null>;
  askWipeLocked(): Promise<boolean>;
  askExportFirst(pending: number): Promise<boolean>;
  /** Writes the sync file (a copy stays on the device) and returns how many ops it holds. */
  exportFile(): Promise<number>;
  askSentThenWipe(exported: number): Promise<boolean>;
  countNow(): Promise<number>;
  countChanged(exported: number, now: number): Error;
}

/**
 * The binding rule "local work is never lost", for every wipe except the owner's revoke + wipe (A6). Nothing pending:
 * go ahead (the wipe still refuses an op written after this count). Work pending: export first, a second and explicit
 * yes, then count again, and only the exported ops may go. Locked or unreadable: only an explicit choice after a
 * warning. null: keep everything.
 */
export async function decideClearance(steps: ClearanceSteps): Promise<WipeClearance | null> {
  const pending = await steps.countPending();
  if (pending === null) return (await steps.askWipeLocked()) ? { discardPending: false, unreadable: true } : null;
  if (pending === 0) return { discardPending: false };
  if (!(await steps.askExportFirst(pending))) return null;
  const exported = await steps.exportFile();
  if (!(await steps.askSentThenWipe(exported))) return null;
  const now = await steps.countNow();
  if (now !== exported) throw steps.countChanged(exported, now);
  return { discardPending: true, expectedPending: exported };
}

/** What clearLocalData needs: the wipe itself and the ways back when it fails. */
export interface WipeSteps {
  wipeLocal(clearance: WipeClearance): Promise<void>;
  isPendingWork(cause: unknown): boolean;
  countPending(): Promise<number | null>;
  confirmForget(cause: unknown): Promise<boolean>;
  /** M1b T11-m6: whether the session row is still there; a failed clear may already have removed it. */
  hasSession(): Promise<boolean>;
  /** Sync again after a failed wipe disconnected it (a no-op while sync is paused). */
  reconnect(): Promise<void>;
}

/**
 * M1b T11-m6: sync again only while the session row is there. With it gone, syncing would download with the old
 * in-memory token into a database that names no device.
 */
async function reconnectWithSession(steps: WipeSteps): Promise<void> {
  if (await steps.hasSession().catch(() => false)) await steps.reconnect();
}

/**
 * Clears the local data. Resolves when the database key may go; throws, after reconnecting sync, when it must stay:
 * - an op written after the count (PendingWorkError): the key stays, and the op uploads or is exported;
 * - any other failure: only A6 or a confirmed wipe of unreadable data goes on (final review M1); otherwise, with an
 *   upload queue that was read and is empty, an explicit "forget the data on this device" goes on (review m6).
 */
export async function clearLocalData(steps: WipeSteps, clearance: WipeClearance): Promise<void> {
  try {
    await steps.wipeLocal(clearance);
    return;
  } catch (cause) {
    if (steps.isPendingWork(cause)) {
      await reconnectWithSession(steps);
      throw cause;
    }
    if (failsOpen(clearance)) return;
    const forget = await forgetAfterFailedWipe(() => steps.countPending(), () => steps.confirmForget(cause));
    if (forget && failsOpen(forget)) return;
    await reconnectWithSession(steps);
    throw cause;
  }
}
