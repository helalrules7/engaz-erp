import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { PASSWORD_MAX_LENGTH } from '../auth/passwords';
import { deviceStatus, login, logout, refresh } from '../auth/sessions';
import type { ApiConfig } from '../config';

const loginBody = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  device: z.object({ kind: z.enum(['desktop', 'web', 'mobile']), deviceId: z.uuid().optional() }),
});

const refreshBody = z.object({ refreshToken: z.string().min(20).max(200), deviceId: z.uuid() });
/** Review I8: the same fields as a refresh, but strict: an unknown key is a 400. refreshBody stays as M1a left it. */
const deviceStatusBody = z.strictObject({ refreshToken: z.string().min(20).max(200), deviceId: z.uuid() });

export function authRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  const rateLimit = { max: deps.cfg.authRateLimitPerMinute, timeWindow: '1 minute' };

  app.post('/api/auth/login', { config: { rateLimit } }, async (request, reply) => {
    const body = loginBody.parse(request.body);
    const outcome = await login(deps.db, deps.cfg, { identifier: body.identifier, password: body.password, kind: body.device.kind, deviceId: body.device.deviceId });
    switch (outcome.kind) {
      case 'ok':
        return outcome.result;
      case 'invalid':
        return reply.code(401).send({ error: 'invalid_credentials' });
      case 'locked':
        return reply
          .code(429)
          .header('retry-after', String(outcome.retryAfterSeconds))
          .send({ error: 'too_many_attempts', retryAfterSeconds: outcome.retryAfterSeconds });
      case 'device_revoked':
        return reply
          .code(403)
          .send({ error: 'device_revoked', wipe: outcome.wipe, ...(outcome.dbKeyEscrowHex === undefined ? {} : { dbKeyEscrowHex: outcome.dbKeyEscrowHex }) });
      case 'user_disabled':
        return reply.code(403).send({ error: 'user_disabled', dbKeyEscrowHex: outcome.dbKeyEscrowHex });
      case 'device_unknown':
        return reply.code(409).send({ error: 'device_unknown' });
    }
  });

  app.post('/api/auth/refresh', { config: { rateLimit } }, async (request, reply) => {
    const body = refreshBody.parse(request.body);
    const outcome = await refresh(deps.db, deps.cfg, body);
    switch (outcome.kind) {
      case 'ok':
        return outcome.result;
      case 'invalid':
        return reply.code(401).send({ error: 'invalid_refresh' });
      case 'device_revoked':
        return reply.code(403).send({ error: 'device_revoked', wipe: outcome.wipe });
      case 'user_disabled':
        return reply.code(403).send({ error: 'user_disabled' });
    }
  });

  /** Review R2: the native pre-PIN wipe check. No rotation and no audit; 401 for a token this device never held. */
  app.post('/api/auth/device-status', { config: { rateLimit } }, async (request, reply) => {
    const body = deviceStatusBody.parse(request.body);
    const outcome = await deviceStatus(deps.db, body);
    switch (outcome.kind) {
      case 'unknown':
        return reply.code(401).send({ error: 'invalid_refresh' });
      case 'active':
        return { revoked: false };
      case 'revoked':
        return { revoked: true, wipe: outcome.wipe };
    }
  });

  app.post('/api/auth/logout', { config: { rateLimit } }, async (request, reply) => {
    const body = refreshBody.parse(request.body);
    await logout(deps.db, body);
    return reply.code(204).send();
  });
}
