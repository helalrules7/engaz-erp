import type { FastifyRequest } from 'fastify';
import { can, type Permission } from '@engaz/domain';
import type { ApiConfig } from '../config';
import { HttpError } from '../errors';
import { verifyAccessToken, type AccessClaims } from './tokens';

type GuardConfig = Pick<ApiConfig, 'jwtSecretB64Url' | 'jwtAudience' | 'accessTokenTtlSeconds'>;

/** verifyAccessToken already answers every token failure with 401 invalid_token, so nothing else is caught here. */
export async function requireAuth(request: FastifyRequest, cfg: GuardConfig): Promise<AccessClaims> {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'missing_token');
  return verifyAccessToken(cfg, header.slice('Bearer '.length));
}

export function requirePermission(claims: AccessClaims, permission: Permission): void {
  if (!can(claims.role, permission)) throw new HttpError(403, 'forbidden');
}
