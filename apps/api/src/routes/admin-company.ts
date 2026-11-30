import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { companies, withTenant, type Db } from '@engaz/db';
import { companyIdentitySchema, type CompanyIdentity } from '@engaz/domain';
import { writeAudit } from '../audit';
import { requireAdmin } from '../auth/admin-guard';
import type { ApiConfig } from '../config';

/** M1b: the company name and logo (decisions D12, D13). They reach every device with the company row (Sync Streams). */
export function adminCompanyRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.put('/api/admin/company', async (request) => {
    const claims = await requireAdmin(deps.db, request, deps.cfg, 'settings.manage');
    const identity = companyIdentitySchema.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx): Promise<CompanyIdentity> => {
      const [before] = await tx
        .select({ name: companies.name, nameEn: companies.nameEn, logoDataUrl: companies.logoDataUrl })
        .from(companies)
        .where(eq(companies.id, claims.company_id))
        .limit(1);
      await tx
        .update(companies)
        .set({ name: identity.name, nameEn: identity.nameEn, logoDataUrl: identity.logoDataUrl })
        .where(eq(companies.id, claims.company_id));
      // The logo itself stays out of the audit row (audit JSON is capped at 20,000 characters): only whether there is one.
      await writeAudit(tx, {
        companyId: claims.company_id,
        userId: claims.sub,
        deviceId: claims.device_id,
        action: 'company.set_identity',
        tableName: 'companies',
        rowId: claims.company_id,
        before: before ? { name: before.name, nameEn: before.nameEn, logo: before.logoDataUrl === null ? 'none' : 'set' } : null,
        after: { name: identity.name, nameEn: identity.nameEn, logo: identity.logoDataUrl === null ? 'none' : 'set' },
      });
      return identity;
    });
  });
}
