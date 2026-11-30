/** Web: the browser download is the copy that survives the wipe (it lands outside the browser's site storage). */
export async function keepSyncFileCopy(name: string, content: string): Promise<string | null> {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return null;
}
