import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { Db } from '@alatif/db';
import type { ApiConfig } from './config';
import { HttpError } from './errors';
import { devTokenRoutes } from './routes/dev-token';
import { devicesRoutes } from './routes/devices';

export function buildApp(deps: { db: Db; cfg: ApiConfig }): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 25 * 1024 * 1024 });
  void app.register(cors, { origin: true });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) return reply.code(error.statusCode).send({ error: error.code });
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request', issues: error.issues });
    return reply.code(500).send({ error: 'internal_error' });
  });
  app.get('/api/health', async () => ({ ok: true }));
  if (deps.cfg.enableDevRoutes) devTokenRoutes(app, deps);
  devicesRoutes(app, deps);
  return app;
}
