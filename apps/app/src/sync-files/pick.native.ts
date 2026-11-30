import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { SyncFileError } from './errors';
import { syncFileSizeError } from './import-result';

/**
 * Decision D15 (changed): the system document picker (Android: the Storage Access Framework, no storage permission).
 * '.ezsync' has no registered MIME type, so every file is offered and the server judges the content
 * (invalid_sync_file). The picker copies the file into the app cache; that copy is read as text, then deleted.
 */
export async function pickSyncFile(): Promise<{ name: string; text: string } | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;
  const copy = new File(asset.uri);
  try {
    const tooLarge = syncFileSizeError(asset.size);
    if (tooLarge) throw new SyncFileError(tooLarge);
    return { name: asset.name, text: await copy.text() };
  } catch (cause) {
    if (cause instanceof SyncFileError) throw cause;
    throw new SyncFileError('syncFiles.unreadable');
  } finally {
    try {
      copy.delete();
    } catch {
      // Already gone; the OS clears the cache anyway.
    }
  }
}
