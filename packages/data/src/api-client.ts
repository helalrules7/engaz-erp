import type { DeviceKind, Role, RoleApprovalLimits } from '@engaz/domain';
import type { CrudOp } from '@engaz/sync';

export interface PublicUser {
  id: string;
  companyId: string;
  displayName: string;
  role: Role;
  approvalLimit: string | null;
  projectIds: string[];
}

export interface SessionTokens {
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

export interface LoginResponse extends SessionTokens {
  user: PublicUser;
  device: { id: string; code: string };
  syncFileKeyHex: string;
  /** A5 + C2: unwraps the escrow copy of the web database key. Only a password login returns it; never stored. */
  dbKeyEscrowHex: string;
}

export interface RefreshResponse extends SessionTokens {
  user: PublicUser;
}

export interface IngestResult {
  applied: number;
  quarantined: number;
}

export interface AdminDevice {
  id: string;
  code: string;
  kind: string;
  userId: string;
  displayName: string;
  revokedAt: string | null;
  revokedReason: string | null;
  wipeRequested: boolean;
  lastSeenAt: string | null;
  /** Active and not seen for more than 7 days (spec 5.12). */
  stale: boolean;
}

/** A10: the owner's role approval limits; configured is false until the owner saves them. */
export interface ApprovalLimitsResponse {
  configured: boolean;
  limits: RoleApprovalLimits | null;
}

/** @deprecated M0 registration shape; removed in Task 20. */
export interface DeviceRegistration {
  deviceId: string;
  code: string;
  companyId: string;
  syncFileKeyHex: string;
}

export class ApiError extends Error {
  override name = 'ApiError';

  constructor(
    readonly status: number,
    readonly code: string,
    readonly body: Record<string, unknown>,
    /** Retry-After header in seconds, when the server sent one (429 and 503 carry it; only a lockout also has it in the body). */
    readonly retryAfterSeconds?: number,
  ) {
    super(`HTTP ${status}: ${code}`);
  }
}

export function parseRetryAfter(value: string | null | undefined): number | undefined {
  const seconds = value ? Number(value) : Number.NaN;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

export function toApiError(status: number, text: string, retryAfter?: string | null): ApiError {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    body = { raw: text.slice(0, 500) };
  }
  return new ApiError(status, typeof body.error === 'string' ? body.error : 'http_error', body, parseRetryAfter(retryAfter));
}

/** The server did not answer in time. Not an ApiError, so the session layer treats it as transient (no sign-out). */
export class RequestTimeoutError extends Error {
  override name = 'RequestTimeoutError';

  constructor(readonly timeoutMs: number) {
    super(`No answer from the server within ${timeoutMs} ms`);
  }
}

/** Long enough for a slow mobile link; short enough that a hung refresh cannot hold the engaz-refresh lock for good. */
export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

type Method = 'GET' | 'POST' | 'PUT';

export function createApiClient(baseUrl: string, options: { devSecret?: string | null; fetchImpl?: typeof fetch; timeoutMs?: number } = {}) {
  const fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;

  async function request<T>(signal: AbortSignal, method: Method, path: string, body: unknown, headers: Record<string, string>): Promise<T> {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal,
    });
    const text = await response.text();
    if (!response.ok) throw toApiError(response.status, text, response.headers.get('retry-after'));
    return (text ? JSON.parse(text) : {}) as T;
  }

  /**
   * AbortController + setTimeout rather than AbortSignal.timeout, which React Native does not have everywhere. The race
   * settles even when a fetch implementation ignores the abort signal.
   */
  async function send<T>(method: Method, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        const error = new RequestTimeoutError(timeoutMs);
        controller.abort(error);
        reject(error);
      }, timeoutMs);
    });
    try {
      return await Promise.race([request<T>(controller.signal, method, path, body, headers), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  return {
    login: (identifier: string, password: string, device: { kind: DeviceKind; deviceId?: string }) =>
      send<LoginResponse>('POST', '/api/auth/login', { identifier, password, device }),
    refresh: (refreshToken: string, deviceId: string) => send<RefreshResponse>('POST', '/api/auth/refresh', { refreshToken, deviceId }),
    logout: (refreshToken: string, deviceId: string) => send<Record<string, never>>('POST', '/api/auth/logout', { refreshToken, deviceId }),
    upload: (token: string, deviceId: string, ops: CrudOp[]) => send<IngestResult>('POST', '/api/sync/upload', { deviceId, ops }, bearer(token)),
    importSyncFile: (token: string, file: string) => send<IngestResult>('POST', '/api/sync/import-file', { file }, bearer(token)),
    listDevices: (token: string) => send<{ devices: AdminDevice[] }>('GET', '/api/admin/devices', undefined, bearer(token)),
    revokeDevice: (token: string, deviceId: string, wipe: boolean) =>
      send<{ revoked: boolean; wipe: boolean }>('POST', `/api/admin/devices/${deviceId}/revoke`, { wipe }, bearer(token)),
    createCashBox: (token: string, input: { name: string; kind: 'cash' | 'bank' | 'custody'; accountCode: string; projectId?: string | null }) =>
      send<{ id: string }>('POST', '/api/admin/cash-boxes', input, bearer(token)),
    setCashBoxOwner: (token: string, cashBoxId: string, deviceId: string) =>
      send<{ id: string; ownerDeviceId: string; ownerUserId: string }>('PUT', `/api/admin/cash-boxes/${cashBoxId}/owner`, { deviceId }, bearer(token)),
    getApprovalLimits: (token: string) => send<ApprovalLimitsResponse>('GET', '/api/admin/approval-limits', undefined, bearer(token)),
    setApprovalLimits: (token: string, limits: RoleApprovalLimits) => send<ApprovalLimitsResponse>('PUT', '/api/admin/approval-limits', limits, bearer(token)),
    /** @deprecated M0 dev token; removed in Task 20. */
    async devToken(userId: string, companyId: string): Promise<string> {
      const headers: Record<string, string> = options.devSecret ? { 'x-dev-secret': options.devSecret } : {};
      return (await send<{ token: string }>('POST', '/api/dev/token', { userId, companyId }, headers)).token;
    },
    /** @deprecated M0 registration; removed in Task 20. */
    registerDevice: (token: string, kind: DeviceKind) => send<DeviceRegistration>('POST', '/api/devices/register', { kind }, bearer(token)),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
