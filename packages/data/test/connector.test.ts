import { describe, expect, it, vi } from 'vitest';
import { AlatifConnector } from '../src/connector';
import { createDraftVoucher } from '../src/vouchers';
import { openRegisteredDb, voucherInput } from './helpers';

function connectorReturning(status: number, body: unknown = { applied: 1, quarantined: 0 }) {
  const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
    return new Response(JSON.stringify(body), { status });
  });
  const connector = new AlatifConnector({
    apiUrl: 'http://api.test',
    powersyncUrl: 'http://ps.test',
    getToken: async () => 'token-1',
    getDeviceId: async () => 'device-1',
    fetchImpl,
  });
  return { connector, fetchImpl };
}

describe('AlatifConnector', () => {
  it('uploads one local transaction and completes it on 2xx', async () => {
    const db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const { connector, fetchImpl } = connectorReturning(200);
    await connector.uploadData(db);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('http://api.test/api/sync/upload');
    const body = JSON.parse(String(init?.body)) as { deviceId: string; ops: { op: string; table: string }[] };
    expect(body.deviceId).toBe('device-1');
    expect(body.ops[0]).toMatchObject({ op: 'PUT', table: 'payment_vouchers' });
    expect(await db.getNextCrudTransaction()).toBeNull();
    await db.close();
  });

  it('keeps the transaction queued when the server fails', async () => {
    const db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const { connector } = connectorReturning(503, { error: 'device_not_active' });
    await expect(connector.uploadData(db)).rejects.toThrow('HTTP 503: {"error":"device_not_active"}');
    expect(await db.getNextCrudTransaction()).not.toBeNull();
    await db.close();
  });

  it('returns the PowerSync endpoint and token as credentials', async () => {
    const { connector } = connectorReturning(200);
    await expect(connector.fetchCredentials()).resolves.toEqual({ endpoint: 'http://ps.test', token: 'token-1' });
  });
});
