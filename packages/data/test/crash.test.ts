import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createDraftVoucher, finalizeVoucher } from '../src/vouchers';
import { openRegisteredDb, openTestDb, voucherInput } from './helpers';

const CHILD = fileURLToPath(new URL('./fixtures/finalize-child.ts', import.meta.url));
const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));

/** Runs the child until it reports the counter moved inside the open transaction, then SIGKILLs it. */
async function killMidFinalize(dir: string): Promise<string> {
  const child = spawn(process.execPath, ['--import', 'tsx', CHILD, dir], { cwd: PACKAGE_DIR, stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(child, 'exit');
  let draftId = '';
  try {
    for await (const line of createInterface({ input: child.stdout! })) {
      if (line.startsWith('DRAFT ')) draftId = line.slice('DRAFT '.length);
      if (line === 'FINALIZED') throw new Error('the child finished instead of being killed');
      if (line === 'COUNTER_INCREMENTED') {
        child.kill('SIGKILL');
        break;
      }
    }
  } finally {
    // Always reap the child, even when the loop threw or stdout closed early.
    child.kill('SIGKILL');
  }
  const [, signal] = (await exited) as [number | null, NodeJS.Signals | null];
  expect(signal).toBe('SIGKILL');
  return draftId;
}

describe('finalize survives a real SIGKILL (spec 5.14 criterion 5)', () => {
  it('leaves no gap and no duplicate number when the process dies mid-finalize', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'engaz-crash-'));
    try {
      const seed = await openRegisteredDb({ dir, deviceCode: 'M07' });
      expect(await finalizeVoucher(seed, await createDraftVoucher(seed, voucherInput))).toBe('PV-M07-2026-000001');
      await seed.close();

      const killedId = await killMidFinalize(dir);
      expect(killedId).toMatch(/^[0-9a-f-]{36}$/);

      const db = await openTestDb(dir);
      expect(await db.get('SELECT status, doc_number FROM payment_vouchers WHERE id = ?', [killedId])).toEqual({ status: 'draft', doc_number: null });
      expect((await db.get<{ value: number }>('SELECT value FROM local_counters WHERE key = ?', ['M07:PV:2026'])).value).toBe(1);
      expect(await finalizeVoucher(db, killedId)).toBe('PV-M07-2026-000002');
      const numbers = await db.getAll<{ doc_number: string }>("SELECT doc_number FROM payment_vouchers WHERE status = 'posted' ORDER BY doc_number");
      expect(numbers.map((row) => row.doc_number)).toEqual(['PV-M07-2026-000001', 'PV-M07-2026-000002']);
      await db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 90_000);
});
