import { asSyncFileError, SyncFileError } from './errors';
import { syncFileSizeError } from './import-result';

/** A hidden file input; resolves null when the dialog is closed without a file. */
export function pickSyncFile(): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.ezsync';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const tooLarge = syncFileSizeError(file.size);
      if (tooLarge) {
        reject(new SyncFileError(tooLarge));
        return;
      }
      file.text().then(
        (text) => resolve({ name: file.name, text }),
        (cause: unknown) => reject(asSyncFileError(cause, 'syncFiles.unreadable')),
      );
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
