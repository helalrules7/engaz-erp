/**
 * A draft, or a draft that ingest held (Task 13 review I1): the only rows a newer write from their own device may
 * change. One rule for packages/data and for ingest (final review M7).
 */
export function isOpenDraftState(status: string, heldStatus: string | null): boolean {
  return status === 'draft' || (status === 'quarantined' && heldStatus === 'draft');
}
