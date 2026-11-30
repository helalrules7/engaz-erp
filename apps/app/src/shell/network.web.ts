export async function hasNetwork(): Promise<boolean | null> {
  return typeof navigator === 'undefined' ? null : navigator.onLine;
}
