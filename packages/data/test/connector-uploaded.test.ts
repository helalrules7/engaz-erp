import { describe, expect, it, vi } from 'vitest';
import { EngazConnector } from '../src/connector';
import { createDraftVoucher } from '../src/vouchers';
import { openRegisteredDb, voucherInput } from './helpers';

describe('EngazConnector upload report (final review M9)', () => {
  it('reports a finished upload, so the app can clear an old refusal, and stays quiet on a failure', async () => {
    const db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const onUploaded = vi.fn();
    let status = 503;
    const connector = new EngazConnector({
      apiUrl: 'http://api.test',
      powersyncUrl: 'http://ps.test',
      getToken: async () => 'token-1',
      getDeviceId: async () => 'device-1',
      fetchImpl: vi.fn(async () => new Response('{"applied":2,"quarantined":0}', { status })),
      onUploaded,
    });
    await expect(connector.uploadData(db)).rejects.toThrow('HTTP 503');
    expect(onUploaded).not.toHaveBeenCalled();
    status = 200;
    await connector.uploadData(db);
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(await db.getNextCrudTransaction()).toBeNull();
    await connector.uploadData(db);
    expect(onUploaded).toHaveBeenCalledTimes(1);
  });

  it('does not turn a listener failure into an upload failure: the ops were accepted and removed', async () => {
    const db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const connector = new EngazConnector({
      apiUrl: 'http://api.test',
      powersyncUrl: 'http://ps.test',
      getToken: async () => 'token-1',
      getDeviceId: async () => 'device-1',
      fetchImpl: vi.fn(async () => new Response('{"applied":2,"quarantined":0}', { status: 200 })),
      onUploaded: () => {
        throw new Error('x');
      },
    });
    await expect(connector.uploadData(db)).resolves.toBeUndefined();
    expect(await db.getNextCrudTransaction()).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
