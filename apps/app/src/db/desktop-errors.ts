import type { MessageKey } from '@engaz/i18n';

/** The desktop app's preload bridge is missing while this profile holds a desktop key copy: nothing may be deleted. */
export class DesktopBridgeMissingError extends Error {
  override name = 'DesktopBridgeMissingError';
  readonly key: MessageKey = 'state.desktopBridgeMissing';

  constructor() {
    super('The desktop bridge is missing');
  }
}

/** A keychain or IPC call failed. The message never holds a key; the original cause stays on `cause` for the console. */
export class KeychainError extends Error {
  override name = 'KeychainError';
  readonly key: MessageKey = 'state.keychainFailed';

  constructor(cause: unknown) {
    super('The desktop key store failed', { cause });
  }
}
