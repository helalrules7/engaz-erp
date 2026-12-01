/** The preload bridge's channels. Kept apart from ipc.ts: the sandboxed preload bundles this file only. */
export const CHANNELS = {
  keyAvailable: 'engaz:key-available',
  keyStored: 'engaz:key-stored',
  keyLoad: 'engaz:key-load',
  keySave: 'engaz:key-save',
  keyClear: 'engaz:key-clear',
  backupSave: 'engaz:backup-save',
} as const;
