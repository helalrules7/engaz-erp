import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS } from './ipc-channels';

// What the app reads as window.engazDesktop (apps/app/src/db/desktop-bridge.ts, version 1). Values and calls only, no Node.
contextBridge.exposeInMainWorld('engazDesktop', {
  version: 1,
  keyStoreAvailable: ipcRenderer.sendSync(CHANNELS.keyAvailable) === true,
  hasStoredKey: ipcRenderer.sendSync(CHANNELS.keyStored) === true,
  loadKey: (): Promise<string | null> => ipcRenderer.invoke(CHANNELS.keyLoad),
  saveKey: (hex: string): Promise<void> => ipcRenderer.invoke(CHANNELS.keySave, hex),
  clearKey: (): Promise<void> => ipcRenderer.invoke(CHANNELS.keyClear),
  saveBackup: (name: string, content: string): Promise<string> => ipcRenderer.invoke(CHANNELS.backupSave, name, content),
});
