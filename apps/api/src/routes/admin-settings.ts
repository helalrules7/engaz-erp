import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { companies, withTenant, type Db } from '@engaz/db';
import { roleApprovalLimitsSchema, type RoleApprovalLimits } from '@engaz/domain';
import { writeAudit } from '../audit';
import { requireAdmin } from '../auth/admin-guard';
import type { ApiConfig } from '../config';
import { loadRoleApprovalLimits } from '../principal';

export interface ApprovalLimitsView {
  configured: boolean;
  limits: RoleApprovalLimits | null;
}

/** A10: the owner's role approval limits. They reach every device in the company row (Sync Streams, Task 9). */
export function adminSettingsRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.get('/api/admin/approval-limits', async (request) => {
    const claims = await requireAdmin(deps.db, request, deps.cfg, 'settings.manage');
    return withTenant(deps.db, claims.company_id, async (tx): Promise<ApprovalLimitsView> => {
      const limits = await loadRoleApprovalLimits(tx, claims.company_id);
      return { configured: limits !== null, limits };
    });
  });

  /** Every approving role in one call (a partial body is 400 invalid_request); the owner stays unlimited, the auditor at zero. */
  app.put('/api/admin/approval-limits', async (request) => {
    const claims = await requireAdmin(deps.db, request, deps.cfg, 'settings.manage');
    const limits = roleApprovalLimitsSchema.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx): Promise<ApprovalLimitsView> => {
      const before = await loadRoleApprovalLimits(tx, claims.company_id);
      await tx
        .update(companies)
        .set({
          approvalLimitAccountant: limits.accountant,
          approvalLimitTreasurer: limits.treasurer,
          approvalLimitStorekeeper: limits.storekeeper,
          approvalLimitEngineer: limits.engineer,
          approvalLimitsSetAt: new Date(),
        })
        .where(eq(companies.id, claims.company_id));
      await writeAudit(tx, {
        companyId: claims.company_id,
        userId: claims.sub,
        deviceId: claims.device_id,
        action: 'company.set_approval_limits',
        tableName: 'companies',
        rowId: claims.company_id,
        before: before === null ? null : { ...before },
        after: { ...limits },
      });
      return { configured: true, limits };
    });
  });
}
