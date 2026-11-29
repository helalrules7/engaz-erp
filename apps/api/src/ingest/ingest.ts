import { syncQuarantine, type Db } from '@alatif/db';
import { newId } from '@alatif/domain';
import type { ApplyResult, CrudOpInput, IngestContext } from './types';
import { applyVoucherOp, type Tx } from './vouchers';

async function applyOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  switch (op.table) {
    case 'payment_vouchers':
      return applyVoucherOp(tx, ctx, op);
    case 'journal_entries':
    case 'journal_lines':
      // The server recomputes postings from documents; deterministic ids make the rows identical.
      return { kind: 'applied' };
    case 'periods':
      return { kind: 'quarantined', reason: 'read_only_table' };
    default:
      return { kind: 'quarantined', reason: 'unknown_table' };
  }
}

export async function ingestOps(db: Db, ctx: IngestContext, ops: CrudOpInput[]): Promise<{ applied: number; quarantined: number }> {
  return db.transaction(async (tx) => {
    let applied = 0;
    let quarantined = 0;
    for (const op of ops) {
      const result = await applyOp(tx, ctx, op);
      if (result.kind === 'applied') {
        applied += 1;
        continue;
      }
      quarantined += 1;
      await tx
        .insert(syncQuarantine)
        .values({
          id: newId(),
          companyId: ctx.companyId,
          deviceId: ctx.deviceId,
          tableName: op.table,
          rowId: op.id,
          op: op.op,
          payload: op.data ?? {},
          reason: result.reason,
        })
        .onConflictDoNothing();
    }
    return { applied, quarantined };
  });
}
