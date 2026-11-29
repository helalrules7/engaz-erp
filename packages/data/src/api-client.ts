import type { CrudOp } from '@alatif/sync';

export interface DeviceRegistration {
  deviceId: string;
  code: string;
  companyId: string;
  syncFileKeyHex: string;
}

export interface IngestResult {
  applied: number;
  quarantined: number;
}

export function createApiClient(baseUrl: string, options: { devSecret?: string | null; fetchImpl?: typeof fetch } = {}) {
  const fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));

  async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`POST ${path} failed with HTTP ${response.status}`);
    return (await response.json()) as T;
  }

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  return {
    async devToken(userId: string, companyId: string): Promise<string> {
      const headers: Record<string, string> = options.devSecret ? { 'x-dev-secret': options.devSecret } : {};
      return (await post<{ token: string }>('/api/dev/token', { userId, companyId }, headers)).token;
    },
    registerDevice: (token: string, kind: 'desktop' | 'web' | 'mobile') =>
      post<DeviceRegistration>('/api/devices/register', { kind }, bearer(token)),
    upload: (token: string, deviceId: string, ops: CrudOp[]) => post<IngestResult>('/api/sync/upload', { deviceId, ops }, bearer(token)),
    importSyncFile: (token: string, file: string) => post<IngestResult>('/api/sync/import-file', { file }, bearer(token)),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
