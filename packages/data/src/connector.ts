import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/common';
import { toCrudOps } from './crud';

export interface ConnectorOptions {
  apiUrl: string;
  powersyncUrl: string;
  getToken: () => Promise<string>;
  getDeviceId: () => Promise<string>;
  fetchImpl?: typeof fetch;
}

export class AlatifConnector implements PowerSyncBackendConnector {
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
    if (!response.ok) throw new Error(`Upload failed with HTTP ${response.status}: ${await response.text()}`);
    await response.body?.cancel();
    await transaction.complete();
  }
}
