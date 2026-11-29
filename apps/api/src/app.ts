import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { Db } from '@engaz/db';
import type { ApiConfig } from './config';
import { HttpError } from './errors';
import { devTokenRoutes } from './routes/dev-token';
import { devicesRoutes } from './routes/devices';
import { syncUploadRoutes } from './routes/sync-upload';
import { syncImportRoutes } from './routes/sync-import';

export function buildApp(deps: { db: Db; cfg: ApiConfig; logger?: boolean }): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false, bodyLimit: 25 * 1024 * 1024, trustProxy: deps.cfg.trustProxy });
  // Fastify parses text/plain by default; this API only speaks JSON, so answer 415.
  app.removeContentTypeParser('text/plain');
  void app.register(cors, { origin: true });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) return reply.code(error.statusCode).send({ error: error.code });
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request', issues: error.issues });
    const status = (error as { statusCode?: unknown }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return reply.code(status).send({ error: (error as { code?: string }).code ?? 'bad_request' });
    }
    request.log.error(error);
    return reply.code(500).send({ error: 'internal_error' });
  });
  app.get('/api/health', async () => ({ ok: true }));
  if (deps.cfg.devRoutes) devTokenRoutes(app, deps);
  devicesRoutes(app, deps);
  syncUploadRoutes(app, deps);
  syncImportRoutes(app, deps);
  return app;
}
