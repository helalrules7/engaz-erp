import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/common';
import { toApiError, type ApiError } from './api-client';
import { toCrudOps } from './crud';

export interface ConnectorOptions {
  apiUrl: string;
  powersyncUrl: string;
  getToken: () => Promise<string>;
  getDeviceId: () => Promise<string>;
  fetchImpl?: typeof fetch;
  /** Called with every refusal, so the session layer can react to device_revoked (wipe) or user_disabled. */
  onApiError?: (error: ApiError) => void;
  /** Called after each upload the server accepted, so the app can clear an upload refusal it showed (final review M9). */
  onUploaded?: () => void;
}

export class EngazConnector implements PowerSyncBackendConnector {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: ConnectorOptions) {
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async fetchCredentials(): Promise<PowerSyncCredentials> {
    return { endpoint: this.options.powersyncUrl, token: await this.options.getToken() };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;
    const response = await this.fetchImpl(`${this.options.apiUrl}/api/sync/upload`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await this.options.getToken()}` },
      body: JSON.stringify({ deviceId: await this.options.getDeviceId(), ops: toCrudOps(transaction.crud) }),
    });
    // The API stores or quarantines every op and answers 2xx; anything else is transient, so PowerSync retries.
    if (!response.ok) {
      const text = await response.text();
      this.options.onApiError?.(toApiError(response.status, text, response.headers.get('retry-after')));
      throw new Error(`Upload failed with HTTP ${response.status}: ${text.slice(0, 500)}`);
    }
    await response.body?.cancel();
    await transaction.complete();
    // The ops are stored and removed; a listener failure is not an upload failure (PowerSync would wait before retrying).
    try {
      this.options.onUploaded?.();
    } catch (error) {
      console.warn('onUploaded listener failed', error);
    }
  }
}
