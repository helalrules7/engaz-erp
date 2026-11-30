import { File, Paths } from 'expo-file-system';

/**
 * Android's share sheet reports "shared" as soon as the chooser opens, so the app cannot know the file really left.
 * This copy lives in the app documents directory (Android: files/), apart from the database (op-sqlite's databases/
 * directory) and its key (SecureStore). wipeLocalData only clears tables and keyVault.destroy only touches SecureStore,
 * so the copy survives a wipe.
 */
export async function keepSyncFileCopy(name: string, content: string): Promise<string | null> {
  const file = new File(Paths.document, name);
  await file.write(content);
  return file.uri;
}
