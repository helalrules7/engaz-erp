import { describe, expect, it } from 'vitest';
import type { Backups } from './backups';
import { CHANNELS } from './ipc-channels';
import { registerIpc, type IpcEventLike } from './ipc';
import type { KeyStore } from './key-store';

const ORIGIN = 'http://127.0.0.1:40031';

function setup() {
  const sync = new Map<string, (event: IpcEventLike) => void>();
  const invoke = new Map<string, (event: IpcEventLike, ...args: unknown[]) => Promise<unknown>>();
  const saved: string[] = [];
  const keys: KeyStore = {
    available: () => true,
    hasKey: () => true,
    load: async () => 'ab'.repeat(32),
    save: async (hex) => void saved.push(hex),
    clear: async () => undefined,
  };
  const backups: Backups = { dir: '/docs/ENGAZ/backups', save: async (name) => `/docs/ENGAZ/backups/${name}` };
  registerIpc({ on: (channel, listener) => sync.set(channel, listener), handle: (channel, listener) => invoke.set(channel, listener) }, { appOrigin: ORIGIN, keys, backups });
  const ask = (channel: string, url: string): unknown => {
    const event: IpcEventLike = { senderFrame: { url } };
    sync.get(channel)?.(event);
    return event.returnValue;
  };
  const call = (channel: string, url: string, ...args: unknown[]) => {
    const handler = invoke.get(channel);
    if (!handler) throw new Error(`no handler for ${channel}`);
    return handler({ senderFrame: { url } }, ...args);
  };
  return { ask, call, saved };
}

describe('the preload bridge in the main process', () => {
  it("answers the app's own page", async () => {
    const { ask, call } = setup();
    expect([ask(CHANNELS.keyAvailable, `${ORIGIN}/`), ask(CHANNELS.keyStored, `${ORIGIN}/`)]).toEqual([true, true]);
    expect(await call(CHANNELS.keyLoad, `${ORIGIN}/settings`)).toBe('ab'.repeat(32));
    expect(await call(CHANNELS.backupSave, `${ORIGIN}/`, 'engaz-sync-D01-2026-11-30T10-15-00-000Z.ezsync', '{}')).toBe('/docs/ENGAZ/backups/engaz-sync-D01-2026-11-30T10-15-00-000Z.ezsync');
  });

  it('refuses any other page', async () => {
    const { ask, call } = setup();
    expect(ask(CHANNELS.keyAvailable, 'https://example.com/')).toBe(false);
    await expect(call(CHANNELS.keyLoad, 'https://example.com/')).rejects.toThrow('Refused');
  });

  it('takes text only', async () => {
    const { call, saved } = setup();
    await expect(call(CHANNELS.keySave, `${ORIGIN}/`, 42)).rejects.toThrow('Expected text');
    expect(saved).toEqual([]);
  });
});
