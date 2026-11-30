/** How a cleared wipe may treat the upload queue (the options of wipeLocalData), and what a failure may do. */
export interface WipeClearance {
  discardPending: boolean;
  /** After an export: the ops in that file. The wipe refuses any other count, under its write lock. */
  expectedPending?: number;
  /** The user confirmed losing data nobody can read or count (a locked web database, or one that does not open). */
  unreadable?: boolean;
}

/**
 * Whether a running wipe already does what `next` asks. A wipe that keeps pending work does not cover one allowed to
 * discard it; one that may discard only the exported ops does not cover one that may discard everything (A6).
 */
export function covers(running: WipeClearance, next: WipeClearance): boolean {
  if (!next.discardPending) return true;
  return running.discardPending && (running.expectedPending === undefined || running.expectedPending === next.expectedPending);
}

/**
 * Final review M1: after wipeLocalData failed with anything but PendingWorkError, only the owner's revoke + wipe (A6:
 * discard everything, no export) or a confirmed wipe of unreadable data may go on and drop the key. Any other wipe
 * (sign-out, export then wipe) stops with the key kept, so nothing written in that window is lost.
 */
export function failsOpen(clearance: WipeClearance): boolean {
  return clearance.unreadable === true || (clearance.discardPending && clearance.expectedPending === undefined);
}

/**
 * Review m6 (owner, round 2): a wipe other than A6 that failed fails the same way on every try. "Forget the data on this
 * device" is offered only when the upload queue was read and is empty, and the queue is read again after the yes; the
 * answer is the unreadable clearance, which fails open (M1), so the key goes. With work queued (exported or not) or a
 * queue nobody can read, nothing is asked: null, the data and the key stay, and exporting a sync file is the way on.
 */
export async function forgetAfterFailedWipe(countPending: () => Promise<number | null>, confirm: () => Promise<boolean>): Promise<WipeClearance | null> {
  if ((await countPending()) !== 0) return null;
  if (!(await confirm())) return null;
  return (await countPending()) === 0 ? { discardPending: false, unreadable: true } : null;
}
