import type { CrudEntry } from '@powersync/common';
import type { CrudOp } from '@alatif/sync';

export function toCrudOps(entries: CrudEntry[]): CrudOp[] {
  return entries.map((entry) => ({
    op: entry.op as CrudOp['op'],
    table: entry.table,
    id: entry.id,
    ...(entry.opData ? { data: entry.opData } : {}),
  }));
}
