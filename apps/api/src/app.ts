import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { withAppRole, type Db } from '@engaz/db';
import type { ApiConfig } from './config';
import { errorForLog, HttpError, publicErrorCode } from './errors';
import { sqlState } from './ingest/db-errors';
import { adminAssetRoutes } from './routes/admin-assets';
import { adminCompanyRoutes } from './routes/admin-company';
import { adminDeviceRoutes } from './routes/admin-devices';
import { adminSettingsRoutes } from './routes/admin-settings';
import { adminUserRoutes } from './routes/admin-users';
import { authRoutes } from './routes/auth';
import { devTokenRoutes } from './routes/dev-token';
import { deviceHealthRoutes } from './routes/device-health';
import { syncImportRoutes } from './routes/sync-import';
import { syncUploadRoutes } from './routes/sync-upload';

export function buildApp(deps: { db: Db; cfg: ApiConfig; logger?: boolean }): FastifyInstance {
  const app = Fastify({
    // M1a final review: an Authorization header never reaches a log line, even if request logging grows later.
    logger: deps.logger ? { redact: ['req.headers.authorization'] } : false,
    bodyLimit: 25 * 1024 * 1024,
    trustProxy: deps.cfg.trustProxy,
    // Decision C9 (M1a T12): a __proto__ or constructor.prototype key is dropped and the request goes on. The op it was
    // in is then applied as usual (ingest keeps only the table's columns), instead of a 400 for the whole batch that the
    // device would retry forever.
    onProtoPoisoning: 'remove',
    onConstructorPoisoning: 'remove',
  });
  // Fastify parses text/plain by default; this API only speaks JSON, so answer 415.
  app.removeContentTypeParser('text/plain');
  // @fastify/cors allows only GET, HEAD and POST by default; the admin routes also use PUT and PATCH from the web app.
  // Retry-After is not a CORS-safelisted header: without exposing it, the browser hides it and the web app cannot say
  // when to try again after a 429 or 503.
  void app.register(cors, { origin: deps.cfg.corsOrigins, methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH'], exposedHeaders: ['retry-after'] });
  void app.register(rateLimit, { global: false, errorResponseBuilder: () => new HttpError(429, 'rate_limited') });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found' }));
  app.setErrorHandler((error, request, reply) => {
    // 55P03 lock_not_available: ingest lock_timeout hit, transient; the device retries.
    if (sqlState(error) === '55P03') return reply.code(503).header('retry-after', '1').send({ error: 'busy' });
    if (error instanceof HttpError) {
      if (error.retryAfterSeconds !== undefined) void reply.header('retry-after', String(error.retryAfterSeconds));
      return reply.code(error.statusCode).send({ error: error.code });
    }
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request', issues: error.issues });
    const status = (error as { statusCode?: unknown }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) return reply.code(status).send({ error: publicErrorCode(status) });
    request.log.error({ failure: errorForLog(error) }, 'internal_error');
    return reply.code(500).send({ error: 'internal_error' });
  });
  app.get('/api/health', async () => ({ ok: true }));
  /** For the monitor (M1c-2): the API answers and reaches its database. */
  app.get('/api/ready', async (request, reply) => {
    try {
      await withAppRole(deps.db, (tx) => tx.execute(sql`select 1`));
      return { ok: true };
    } catch (error) {
      request.log.warn({ failure: errorForLog(error) }, 'database_unreachable');
      return reply.code(503).send({ error: 'db_unavailable' });
    }
  });
  // A plugin, so the rate-limit hook registered above is in place before these routes are added.
  void app.register(async (scope) => {
    authRoutes(scope, deps);
    adminUserRoutes(scope, deps);
    adminAssetRoutes(scope, deps);
    adminDeviceRoutes(scope, deps);
    adminSettingsRoutes(scope, deps);
    adminCompanyRoutes(scope, deps);
    deviceHealthRoutes(scope, deps);
    if (deps.cfg.devRoutes) devTokenRoutes(scope, deps);
    syncUploadRoutes(scope, deps);
    syncImportRoutes(scope, deps);
  });
  return app;
}
