import type { FastifyRequest } from 'fastify';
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
