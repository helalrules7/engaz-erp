import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { issueToken } from '../auth';
import type { ApiConfig } from '../config';
import { HttpError } from '../errors';

const bodySchema = z.object({ userId: z.string().min(1), companyId: z.string().uuid() });

function secretMatches(provided: unknown, expected: string | undefined): boolean {
  if (typeof provided !== 'string' || expected === undefined) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function devTokenRoutes(app: FastifyInstance, deps: { cfg: ApiConfig }): void {
  app.post('/api/dev/token', async (request) => {
    if (!secretMatches(request.headers['x-dev-secret'], deps.cfg.devRoutes?.secret)) {
      throw new HttpError(401, 'dev_secret_required');
    }
    const { userId, companyId } = bodySchema.parse(request.body);
    return { token: await issueToken(deps.cfg, { sub: userId, company_id: companyId }) };
  });
}
