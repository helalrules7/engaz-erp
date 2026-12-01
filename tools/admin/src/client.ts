import type { Role } from '@engaz/domain';

export class AdminApiError extends Error {
  override name = 'AdminApiError';

  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`HTTP ${status}: ${code}`);
  }
}

export interface AdminDeviceRow {
  id: string;
  code: string;
  kind: string;
  displayName: string;
  revokedAt: string | null;
  lastSeenAt: string | null;
}

export interface AdminClient {
  createProject(input: { code: string; name: string }): Promise<{ id: string }>;
  createUser(input: { email: string; displayName: string; role: Role; password: string; projectIds: string[] }): Promise<{ id: string }>;
  createCashBox(input: { name: string; kind: 'cash' | 'bank' | 'custody'; accountCode: string; projectId: string | null }): Promise<{ id: string }>;
  setCashBoxOwner(cashBoxId: string, deviceId: string): Promise<void>;
  listDevices(): Promise<AdminDeviceRow[]>;
  /** Signs the CLI's own web device out (A7): the owner sees it as signed out, never as a live device. */
  close(): Promise<void>;
}

/** Signs in as the owner and talks to the admin API of M1a Task 10; every rule (A9, A12, RLS) stays on the server. */
export async function openAdminClient(apiUrl: string, email: string, password: string, fetchImpl: typeof fetch = fetch): Promise<AdminClient> {
  async function call<T>(method: string, path: string, body: unknown, token?: string): Promise<T> {
    const response = await fetchImpl(`${apiUrl}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (!response.ok) {
      let code = 'http_error';
      try {
        const parsed = JSON.parse(text) as { error?: unknown };
        if (typeof parsed.error === 'string') code = parsed.error;
      } catch {
        // Not JSON: keep the generic code.
      }
      throw new AdminApiError(response.status, code);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }

  const session = await call<{ accessToken: string; refreshToken: string; device: { id: string } }>('POST', '/api/auth/login', {
    identifier: email,
    password,
    device: { kind: 'web' },
  });
  const token = session.accessToken;
  return {
    createProject: (input) => call('POST', '/api/admin/projects', input, token),
    createUser: (input) => call('POST', '/api/admin/users', input, token),
    createCashBox: (input) => call('POST', '/api/admin/cash-boxes', input, token),
    setCashBoxOwner: async (cashBoxId, deviceId) => {
      await call('PUT', `/api/admin/cash-boxes/${cashBoxId}/owner`, { deviceId }, token);
    },
    listDevices: async () => (await call<{ devices: AdminDeviceRow[] }>('GET', '/api/admin/devices', undefined, token)).devices,
    close: async () => {
      await call('POST', '/api/auth/logout', { refreshToken: session.refreshToken, deviceId: session.device.id });
    },
  };
}
