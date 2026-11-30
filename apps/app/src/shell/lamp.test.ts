import { describe, expect, it } from 'vitest';
import { lampConnection, lampState, type LampInput } from './lamp';

const base: LampInput = { connected: false, connecting: false, network: null, apiReachable: null, pendingDocuments: 0, pendingOps: 0, paused: false, uploadRefused: null };

describe('sync lamp (spec 9.3, decisions D10, D11)', () => {
  it('says synced when connected with nothing waiting', () => {
    expect(lampState({ ...base, connected: true })).toEqual({ tone: 'ok', label: 'lamp.synced', params: {}, detail: null });
  });

  it('counts the documents waiting while connected, and says uploading for ops with no document', () => {
    expect(lampState({ ...base, connected: true, pendingDocuments: 3, pendingOps: 11 })).toMatchObject({ tone: 'upload', label: 'lamp.uploading', params: { count: 3 } });
    expect(lampState({ ...base, connected: true, pendingOps: 1 })).toMatchObject({ tone: 'upload', label: 'lamp.uploadingOps' });
  });

  it('says offline, with the count, when the device has no network', () => {
    expect(lampState({ ...base, network: false, pendingDocuments: 3 })).toMatchObject({ tone: 'offline', label: 'lamp.offlineCount', params: { count: 3 }, detail: 'lamp.offlineDetail' });
    expect(lampState({ ...base, network: false })).toMatchObject({ label: 'lamp.offline', params: {} });
  });

  it('tells a server this device cannot reach apart from no network (Android 17 local network permission)', () => {
    expect(lampState({ ...base, network: true, apiReachable: false, pendingDocuments: 2 })).toMatchObject({
      tone: 'offline',
      label: 'lamp.unreachableCount',
      params: { count: 2 },
      detail: 'lamp.unreachableDetail',
    });
  });

  it('says connecting when the server answers but sync is not up yet', () => {
    expect(lampState({ ...base, network: true, apiReachable: true })).toMatchObject({ tone: 'offline', label: 'lamp.connecting' });
  });

  it("says connecting, not synced, during a device's first download (PowerSync is connected before it has synced)", () => {
    expect(lampState({ ...base, ...lampConnection({ connected: true, connecting: false, hasSynced: false }) })).toMatchObject({ tone: 'offline', label: 'lamp.connecting' });
    expect(lampState({ ...base, ...lampConnection({ connected: true, connecting: false, hasSynced: undefined }), pendingDocuments: 2 })).toMatchObject({
      label: 'lamp.connectingCount',
      params: { count: 2 },
    });
    expect(lampState({ ...base, ...lampConnection({ connected: true, connecting: false, hasSynced: true }) })).toMatchObject({ tone: 'ok', label: 'lamp.synced' });
    expect(lampConnection({ connected: false, connecting: true, hasSynced: true })).toEqual({ connected: false, connecting: true });
  });

  it('says connecting while sync connects, before any probe has answered', () => {
    expect(lampState({ ...base, connecting: true })).toEqual({ tone: 'offline', label: 'lamp.connecting', params: {}, detail: null });
  });

  it('falls back to offline while neither the network nor the server is known', () => {
    expect(lampState(base)).toEqual({ tone: 'offline', label: 'lamp.offline', params: {}, detail: 'lamp.offlineDetail' });
  });

  it('puts a paused sync and a refused upload above everything else', () => {
    expect(lampState({ ...base, connected: true, paused: true })).toMatchObject({ tone: 'danger', label: 'lamp.paused', detail: 'lamp.pausedDetail' });
    expect(lampState({ ...base, connected: true, uploadRefused: 'device_mismatch' })).toMatchObject({ tone: 'danger', label: 'lamp.refused', params: { code: 'device_mismatch' } });
  });
});
