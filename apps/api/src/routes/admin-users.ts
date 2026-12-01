import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { cashBoxes, projects, refreshSessions, userCredentials, userProjects, users, warehouses, withTenant, type Db, type Tx } from '@engaz/db';
import { approvalLimitSchema, canOwnAsset, hasNul, newId, ROLES, syncScopeFor, type CashBoxKind, type Role } from '@engaz/domain';
import { writeAudit } from '../audit';
import { requireAdmin } from '../auth/admin-guard';
import { hashPassword, isAcceptablePassword } from '../auth/passwords';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';
import { sqlState } from '../ingest/db-errors';
import { lockCompanyOwners } from '../locks';
import { loadUserProfile } from '../principal';

const createBody = z
  .object({
    email: z.email().max(254).optional(),
    phone: z.string().regex(/^\+?[0-9]{8,15}$/).optional(),
    displayName: z.string().min(1).max(120).refine((value) => !hasNul(value), 'NUL is not allowed'),
    role: z.enum(ROLES),
    password: z.string().refine(isAcceptablePassword, 'password does not meet the policy'),
    approvalLimit: approvalLimitSchema.nullable().optional(),
    projectIds: z.array(z.uuid()).max(200).default([]),
  })
  .refine((body) => body.email !== undefined || body.phone !== undefined, 'email or phone is required');

const updateBody = z.object({
  role: z.enum(ROLES).optional(),
  approvalLimit: approvalLimitSchema.nullable().optional(),
  projectIds: z.array(z.uuid()).max(200).optional(),
  disabled: z.boolean().optional(),
});

const idParams = z.object({ id: z.uuid() });

/**
 * A10: the per-user override only. null = the role limit from the owner's company setting. The owner is never capped
 * and the auditor never approves, so neither keeps an override. No business amount lives in the code.
 */
function approvalOverrideFor(role: Role, requested: string | null | undefined): string | null {
  if (role === 'owner' || role === 'auditor' || requested === undefined || requested === null) return null;
  return approvalLimitSchema.parse(requested);
}

/** A9: project scope is for engineers only, and every project must belong to this company (RLS hides the rest). */
async function assertProjectScope(tx: Tx, role: Role, projectIds: readonly string[]): Promise<void> {
  if (projectIds.length === 0) return;
  if (role !== 'engineer') throw new HttpError(400, 'project_scope_engineer_only');
  const unique = [...new Set(projectIds)];
  const found = await tx.select({ id: projects.id }).from(projects).where(inArray(projects.id, unique));
  if (found.length !== unique.length) throw new HttpError(400, 'unknown_project');
}

async function replaceProjects(tx: Tx, companyId: string, userId: string, projectIds: readonly string[]): Promise<void> {
  await tx.delete(userProjects).where(eq(userProjects.userId, userId));
  const unique = [...new Set(projectIds)];
  if (unique.length > 0) await tx.insert(userProjects).values(unique.map((projectId) => ({ id: newId(), companyId, userId, projectId })));
}

async function otherActiveOwners(tx: Tx, userId: string): Promise<number> {
  const rows = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.role, 'owner'), isNull(users.disabledAt), ne(users.id, userId)));
  return rows[0]?.n ?? 0;
}

/** A12 (review M5): a new role must still be allowed to hold every box and warehouse its devices own. */
async function assertAssetsFitRole(tx: Tx, userId: string, role: Role): Promise<void> {
  const boxes = await tx.select({ kind: cashBoxes.kind }).from(cashBoxes).where(eq(cashBoxes.ownerUserId, userId));
  const stores = await tx.select({ id: warehouses.id }).from(warehouses).where(eq(warehouses.ownerUserId, userId));
  const misfit = boxes.some((box) => !canOwnAsset(role, box.kind as CashBoxKind)) || (stores.length > 0 && !canOwnAsset(role, 'warehouse'));
  if (misfit) throw new HttpError(409, 'owns_assets');
}

export function adminUserRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/admin/users', async (request, reply) => {
    const claims = await requireAdmin(deps.db, request, deps.cfg, 'users.manage');
    const body = createBody.parse(request.body);
    const passwordHash = await hashPassword(body.password);
    try {
      const id = await withTenant(deps.db, claims.company_id, async (tx) => {
        await assertProjectScope(tx, body.role, body.projectIds);
        const userId = newId();
        const approvalLimit = approvalOverrideFor(body.role, body.approvalLimit);
        await tx.insert(users).values({
          id: userId,
          companyId: claims.company_id,
          email: body.email?.toLowerCase() ?? null,
          phone: body.phone ?? null,
          displayName: body.displayName,
          role: body.role,
          syncScope: syncScopeFor(body.role),
          approvalLimit,
        });
        await tx.insert(userCredentials).values({ userId, companyId: claims.company_id, passwordHash });
        await replaceProjects(tx, claims.company_id, userId, body.projectIds);
        await writeAudit(tx, {
          companyId: claims.company_id,
          userId: claims.sub,
          deviceId: claims.device_id,
          action: 'user.create',
          tableName: 'users',
          rowId: userId,
          after: { role: body.role, email: body.email ?? null, phone: body.phone ?? null, approvalLimit, projectIds: body.projectIds },
        });
        return userId;
      });
      return reply.code(201).send({ id });
    } catch (error) {
      if (sqlState(error) === '23505') throw new HttpError(409, 'identifier_taken');
      throw error;
    }
  });

  app.patch('/api/admin/users/:id', async (request) => {
    const claims = await requireAdmin(deps.db, request, deps.cfg, 'users.manage');
    const { id } = idParams.parse(request.params);
    const body = updateBody.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx) => {
      // Review M4: one owner change per company at a time, so two owners cannot demote each other into zero owners.
      await lockCompanyOwners(tx, claims.company_id);
      // Re-check the caller under the lock: requireAdmin ran before it, and a concurrent change may have removed their power.
      const caller = await loadUserProfile(tx, claims.sub);
      const callerDevice = await loadDevice(tx, claims.device_id);
      if (!caller || caller.disabled || caller.role !== 'owner' || !callerDevice || callerDevice.revokedAt || callerDevice.userId !== claims.sub) {
        throw new HttpError(403, 'forbidden');
      }
      const [target] = await tx.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) throw new HttpError(404, 'user_not_found');
      const role = body.role ?? (target.role as Role);
      const disabling = body.disabled === true && target.disabledAt === null;
      if (target.role === 'owner' && (role !== 'owner' || disabling) && (await otherActiveOwners(tx, id)) === 0) {
        throw new HttpError(409, 'last_owner');
      }
      const roleChanged = role !== target.role;
      if (roleChanged) await assertAssetsFitRole(tx, id, role);
      const oldProjectIds = (await tx.select({ projectId: userProjects.projectId }).from(userProjects).where(eq(userProjects.userId, id))).map((row) => row.projectId).sort();
      let newProjectIds = oldProjectIds;
      if (role !== 'engineer') {
        newProjectIds = [];
        if (body.projectIds && body.projectIds.length > 0) throw new HttpError(400, 'project_scope_engineer_only');
        await replaceProjects(tx, claims.company_id, id, []);
      } else if (body.projectIds) {
        await assertProjectScope(tx, role, body.projectIds);
        await replaceProjects(tx, claims.company_id, id, body.projectIds);
        newProjectIds = [...new Set(body.projectIds)].sort();
      }
      // A role change drops the old override; the new role's company limit applies unless the owner sends one.
      const approvalLimit =
        body.approvalLimit !== undefined ? approvalOverrideFor(role, body.approvalLimit) : roleChanged ? null : approvalOverrideFor(role, target.approvalLimit);
      const disabledAt = body.disabled === undefined ? target.disabledAt : body.disabled ? (target.disabledAt ?? new Date()) : null;
      await tx.update(users).set({ role, syncScope: syncScopeFor(role), approvalLimit, disabledAt }).where(eq(users.id, id));
      if (disabling) {
        // Review R1: an admin action, not theft. While the user stays disabled, a refresh with any of these tokens answers
        // user_disabled. Once the owner enables them again, a token that was never rotated gets a quiet invalid_refresh (no
        // reuse alarm; the device signs in again with its password and goes on as the same device), while a rotated one
        // that comes back is still theft (A3) and raises the alarm (sessions.ts refresh).
        await tx
          .update(refreshSessions)
          .set({ revokedAt: new Date(), revokedReason: 'admin_disable' })
          .where(and(eq(refreshSessions.userId, id), isNull(refreshSessions.revokedAt)));
      }
      await writeAudit(tx, {
        companyId: claims.company_id,
        userId: claims.sub,
        deviceId: claims.device_id,
        action: 'user.update',
        tableName: 'users',
        rowId: id,
        before: { role: target.role, approvalLimit: target.approvalLimit, disabled: target.disabledAt !== null, projectIds: oldProjectIds },
        after: { role, approvalLimit, disabled: disabledAt !== null, projectIds: newProjectIds },
      });
      return { id, role, approvalLimit, disabled: disabledAt !== null };
    });
  });
}
