import { writeSync } from 'node:fs';
import { createDraftVoucher, finalizeVoucher } from '../../src/vouchers';
import { openTestDb, voucherInput } from '../helpers';

// Usage: node --import tsx finalize-child.ts <dbDir>. The parent seeded <dbDir> with openRegisteredDb.
const dir = process.argv[2];
if (!dir) throw new Error('usage: finalize-child <dbDir>');
const db = await openTestDb(dir);
const id = await createDraftVoucher(db, voucherInput);
writeSync(1, `DRAFT ${id}\n`);
await finalizeVoucher(db, id, {
  afterCounterIncrement: () => {
    // fd writes are synchronous, so the parent sees this line before the thread blocks.
    writeSync(1, 'COUNTER_INCREMENTED\n');
    // Keep the write transaction open until the parent kills this process with SIGKILL.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000);
  },
});
writeSync(1, 'FINALIZED\n');
