/** What apps/desktop/src/preload.ts puts on window.engazDesktop (version 1). */
export interface DesktopBridge {
  readonly version: 1;
  /** safeStorage can seal on this machine (Windows DPAPI, macOS Keychain; never a plain-text Linux fallback). */
  readonly keyStoreAvailable: boolean;
  /** A key is already sealed in this profile. */
  readonly hasStoredKey: boolean;
  loadKey(): Promise<string | null>;
  saveKey(hex: string): Promise<void>;
  clearKey(): Promise<void>;
  /** Writes a sync-file copy into Documents/ENGAZ/backups and returns its full path. */
  saveBackup(name: string, content: string): Promise<string>;
}

/** The bridge inside the ENGAZ desktop app; null in a browser. */
export function desktopBridge(): DesktopBridge | null {
  const candidate = (globalThis as { engazDesktop?: Partial<DesktopBridge> }).engazDesktop;
  return candidate !== undefined && candidate.version === 1 ? (candidate as DesktopBridge) : null;
}
