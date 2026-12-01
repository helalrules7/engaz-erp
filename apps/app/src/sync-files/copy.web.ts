import { desktopBridge } from '../db/desktop-bridge';
import { asSyncFileError } from './errors';

/**
 * Web: the browser download is the copy that survives the wipe (it lands outside the browser's site storage); the app
 * cannot confirm it, so it returns null. Desktop (M1b final review m8): the app writes the copy itself into
 * Documents/ENGAZ/backups and returns its path, or the export fails.
 */
export async function keepSyncFileCopy(name: string, content: string): Promise<string | null> {
  const bridge = desktopBridge();
  if (bridge) {
    try {
      return await bridge.saveBackup(name, content);
    } catch (cause) {
      // M1b T13-m1 (Task 9): the export fails with the catalog message, and the cause is warned, not dropped.
      throw asSyncFileError(cause, 'syncFiles.copyFailed');
    }
  }
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return null;
}
