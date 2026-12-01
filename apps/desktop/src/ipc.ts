import type { Backups } from './backups';
import { CHANNELS } from './ipc-channels';
import type { KeyStore } from './key-store';
import { isAppUrl } from './security';

export interface IpcEventLike {
  senderFrame?: { url: string } | null;
  returnValue?: unknown;
}

export interface IpcMainLike {
  on(channel: string, listener: (event: IpcEventLike) => void): unknown;
  handle(channel: string, listener: (event: IpcEventLike, ...args: unknown[]) => Promise<unknown>): unknown;
}

/** Only the app's own page may ask (its frame's origin); anything else gets false or an error. */
export function registerIpc(ipc: IpcMainLike, deps: { appOrigin: string; keys: KeyStore; backups: Backups }): void {
  const fromApp = (event: IpcEventLike): boolean => typeof event.senderFrame?.url === 'string' && isAppUrl(event.senderFrame.url, deps.appOrigin);
  const guarded =
    (fn: (...args: unknown[]) => Promise<unknown>) =>
    async (event: IpcEventLike, ...args: unknown[]): Promise<unknown> => {
      if (!fromApp(event)) throw new Error('Refused: not the app page');
      return fn(...args);
    };
  const text = (value: unknown): string => {
    if (typeof value !== 'string') throw new Error('Expected text');
    return value;
  };
  ipc.on(CHANNELS.keyAvailable, (event) => {
    event.returnValue = fromApp(event) && deps.keys.available();
  });
  ipc.on(CHANNELS.keyStored, (event) => {
    event.returnValue = fromApp(event) && deps.keys.hasKey();
  });
  ipc.handle(CHANNELS.keyLoad, guarded(() => deps.keys.load()));
  ipc.handle(CHANNELS.keySave, guarded((hex) => deps.keys.save(text(hex))));
  ipc.handle(CHANNELS.keyClear, guarded(() => deps.keys.clear()));
  ipc.handle(CHANNELS.backupSave, guarded((name, content) => deps.backups.save(text(name), text(content))));
}
