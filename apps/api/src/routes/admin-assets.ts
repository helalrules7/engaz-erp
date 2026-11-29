import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { cashBoxes, projects, warehouses, withTenant, type Db, type Tx } from '@engaz/db';
import { accountCodeSchema, canOwnAsset, hasNul, newId, type CashBoxKind } from '@engaz/domain';
import { writeAudit } from '../audit';
import { requireAdmin } from '../auth/admin-guard';
import type { AccessClaims } from '../auth/tokens';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';
import { sqlState } from '../ingest/db-errors';
import { loadUserProfile } from '../principal';

/** Text without NUL: Postgres text rejects U+0000, so it must answer 400 here, not 500 there. */
const text = (max: number) => z.string().trim().min(1).max(max).refine((value) => !hasNul(value), 'NUL is not allowed');
const idParams = z.object({ id: z.uuid() });
const projectBody = z.object({ code: text(32), name: text(200) });
const cashBoxBody = z.object({
  name: text(120),
  kind: z.enum(['cash', 'bank', 'custody']),
  accountCode: accountCodeSchema,
  projectId: z.uuid().nullable().optional(),
});
const warehouseBody = z.object({ name: text(120), projectId: z.uuid().nullable().optional() });
const ownerBody = z.object({ deviceId: z.uuid() });

/** Foreign keys ignore RLS, so a project id from another company must be refused here. */
async function assertProject(tx: Tx, projectId: string | null | undefined): Promise<void> {
  if (!projectId) return;
  const [row] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!row) throw new HttpError(400, 'unknown_project');
}

/** A12 + spec 5.4: one device owns a box or warehouse; its user's role must be allowed to hold that kind. */
async function resolveOwner(tx: Tx, deviceId: string, kind: CashBoxKind | 'warehouse'): Promise<{ deviceId: string; userId: string }> {
  const device = await loadDevice(tx, deviceId);
  if (!device) throw new HttpError(404, 'device_not_found');
  if (device.revokedAt) throw new HttpError(409, 'device_revoked');
  const profile = await loadUserProfile(tx, device.userId);
  if (!profile || profile.disabled || !canOwnAsset(profile.role, kind)) throw new HttpError(409, 'owner_role_not_allowed');
  return { deviceId: device.id, userId: device.userId };
}

export function adminAssetRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  const guard = (request: FastifyRequest): Promise<AccessClaims> => requireAdmin(deps.db, request, deps.cfg, 'assets.manage');
  const audit = (tx: Tx, claims: AccessClaims, action: string, tableName: string, rowId: string, before: Record<string, unknown> | null, after: Record<string, unknown>) =>
    writeAudit(tx, { companyId: claims.company_id, userId: claims.sub, deviceId: claims.device_id, action, tableName, rowId, before, after });

  app.post('/api/admin/projects', async (request, reply) => {
    const claims = await guard(request);
    const body = projectBody.parse(request.body);
    try {
      const id = await withTenant(deps.db, claims.company_id, async (tx) => {
        const projectId = newId();
        await tx.insert(projects).values({ id: projectId, companyId: claims.company_id, code: body.code, name: body.name });
        await audit(tx, claims, 'project.create', 'projects', projectId, null, body);
        return projectId;
      });
      return reply.code(201).send({ id });
    } catch (error) {
      if (sqlState(error) === '23505') throw new HttpError(409, 'code_taken');
      throw error;
    }
  });

  app.post('/api/admin/cash-boxes', async (request, reply) => {
    const claims = await guard(request);
    const body = cashBoxBody.parse(request.body);
    const id = await withTenant(deps.db, claims.company_id, async (tx) => {
      await assertProject(tx, body.projectId);
      const boxId = newId();
      await tx.insert(cashBoxes).values({ id: boxId, companyId: claims.company_id, name: body.name, kind: body.kind, accountCode: body.accountCode, projectId: body.projectId ?? null });
      await audit(tx, claims, 'cash_box.create', 'cash_boxes', boxId, null, body);
      return boxId;
    });
    return reply.code(201).send({ id });
  });

  app.post('/api/admin/warehouses', async (request, reply) => {
    const claims = await guard(request);
    const body = warehouseBody.parse(request.body);
    const id = await withTenant(deps.db, claims.company_id, async (tx) => {
      await assertProject(tx, body.projectId);
      const warehouseId = newId();
      await tx.insert(warehouses).values({ id: warehouseId, companyId: claims.company_id, name: body.name, projectId: body.projectId ?? null });
      await audit(tx, claims, 'warehouse.create', 'warehouses', warehouseId, null, body);
      return warehouseId;
    });
    return reply.code(201).send({ id });
  });

  app.put('/api/admin/cash-boxes/:id/owner', async (request) => {
    const claims = await guard(request);
    const { id } = idParams.parse(request.params);
    const { deviceId } = ownerBody.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx) => {
      // Same per-company lock as PATCH users: a concurrent role change cannot slip past the role check below.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${claims.company_id} || ':owners'))`);
      const [box] = await tx.select().from(cashBoxes).where(eq(cashBoxes.id, id)).limit(1);
      if (!box) throw new HttpError(404, 'cash_box_not_found');
      const owner = await resolveOwner(tx, deviceId, box.kind as CashBoxKind);
      await tx.update(cashBoxes).set({ ownerDeviceId: owner.deviceId, ownerUserId: owner.userId }).where(eq(cashBoxes.id, id));
      await audit(tx, claims, 'cash_box.assign_owner', 'cash_boxes', id, { ownerDeviceId: box.ownerDeviceId }, { ownerDeviceId: owner.deviceId });
      return { id, ownerDeviceId: owner.deviceId, ownerUserId: owner.userId };
    });
  });

  app.put('/api/admin/warehouses/:id/owner', async (request) => {
    const claims = await guard(request);
    const { id } = idParams.parse(request.params);
    const { deviceId } = ownerBody.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx) => {
      // Same per-company lock as PATCH users: a concurrent role change cannot slip past the role check below.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${claims.company_id} || ':owners'))`);
      const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
      if (!warehouse) throw new HttpError(404, 'warehouse_not_found');
      const owner = await resolveOwner(tx, deviceId, 'warehouse');
      await tx.update(warehouses).set({ ownerDeviceId: owner.deviceId, ownerUserId: owner.userId }).where(eq(warehouses.id, id));
      await audit(tx, claims, 'warehouse.assign_owner', 'warehouses', id, { ownerDeviceId: warehouse.ownerDeviceId }, { ownerDeviceId: owner.deviceId });
      return { id, ownerDeviceId: owner.deviceId, ownerUserId: owner.userId };
    });
  });
}
