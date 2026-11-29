import type { FastifyRequest } from 'fastify';
import { base64url, jwtVerify, SignJWT } from 'jose';
import type { ApiConfig } from './config';
import { HttpError } from './errors';

export interface TokenClaims {
  sub: string;
  company_id: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AuthConfig = Pick<ApiConfig, 'jwtSecretB64Url' | 'jwtAudience'>;

export async function issueToken(cfg: AuthConfig, claims: TokenClaims, ttlSeconds = 3600): Promise<string> {
  return new SignJWT({ company_id: claims.company_id })
    .setProtectedHeader({ alg: 'HS256', kid: 'dev-key-1' })
    .setSubject(claims.sub)
    .setAudience(cfg.jwtAudience)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(base64url.decode(cfg.jwtSecretB64Url));
}

export async function verifyToken(cfg: AuthConfig, token: string): Promise<TokenClaims> {
  const { payload } = await jwtVerify(token, base64url.decode(cfg.jwtSecretB64Url), {
    audience: cfg.jwtAudience,
    algorithms: ['HS256'],
    requiredClaims: ['exp', 'sub'],
  });
  if (typeof payload.sub !== 'string' || typeof payload.company_id !== 'string') throw new HttpError(401, 'invalid_token');
  if (!UUID_RE.test(payload.company_id)) throw new HttpError(401, 'invalid_token');
  return { sub: payload.sub, company_id: payload.company_id };
}

export async function requireAuth(request: FastifyRequest, cfg: AuthConfig): Promise<TokenClaims> {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'missing_token');
  try {
    return await verifyToken(cfg, header.slice('Bearer '.length));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, 'invalid_token');
  }
}
