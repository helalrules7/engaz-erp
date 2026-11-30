import { createHash, randomBytes } from 'node:crypto';
import { base64url, jwtVerify, SignJWT } from 'jose';
import { isRole, type Role } from '@engaz/domain';
import type { ApiConfig } from '../config';
import { HttpError } from '../errors';

/** Spec 8.2: the PowerSync token carries user_id (sub), company_id, role and project_ids; device_id binds it to one device. */
export interface AccessClaims {
  sub: string;
  company_id: string;
  device_id: string;
  role: Role;
  project_ids: string[];
}

type TokenConfig = Pick<ApiConfig, 'jwtSecretB64Url' | 'jwtAudience' | 'accessTokenTtlSeconds'>;

/** Must match client_auth.jwks.keys[].kid in infra/dev/powersync/service.yaml. */
export const ACCESS_TOKEN_KID = 'dev-key-1';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

export async function issueAccessToken(cfg: TokenConfig, claims: AccessClaims, now: Date = new Date()): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAt = issuedAt + cfg.accessTokenTtlSeconds;
  const token = await new SignJWT({ company_id: claims.company_id, device_id: claims.device_id, role: claims.role, project_ids: claims.project_ids })
    .setProtectedHeader({ alg: 'HS256', kid: ACCESS_TOKEN_KID })
    .setSubject(claims.sub)
    .setAudience(cfg.jwtAudience)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(base64url.decode(cfg.jwtSecretB64Url));
  return { token, expiresAt: new Date(expiresAt * 1000) };
}

export async function verifyAccessToken(cfg: TokenConfig, token: string): Promise<AccessClaims> {
  let payload;
  try {
    const result = await jwtVerify(token, base64url.decode(cfg.jwtSecretB64Url), {
      audience: cfg.jwtAudience,
      algorithms: ['HS256'],
      requiredClaims: ['exp', 'sub'],
    });
    if (result.protectedHeader.kid !== ACCESS_TOKEN_KID) throw new HttpError(401, 'invalid_token');
    payload = result.payload;
  } catch {
    throw new HttpError(401, 'invalid_token');
  }
  const { sub, company_id, device_id, role, project_ids } = payload;
  if (!isUuid(sub) || !isUuid(company_id) || !isUuid(device_id) || !isRole(role)) throw new HttpError(401, 'invalid_token');
  if (!Array.isArray(project_ids) || !project_ids.every(isUuid)) throw new HttpError(401, 'invalid_token');
  return { sub, company_id, device_id, role, project_ids: [...project_ids] };
}

export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
