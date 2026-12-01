import { randomBytes } from 'node:crypto';
import { ROLES } from '@engaz/domain';
import { z } from 'zod';
import { AdminApiError, type AdminClient } from './client';

const text = (max: number) => z.string().trim().min(1).max(max);

/** The demo company's data (decision C1). The real file names real people: keep it as tools/admin/*.local.json. */
export const demoPlanSchema = z.object({
  projects: z.array(z.object({ code: text(32), name: text(200) })).default([]),
  users: z.array(z.object({ email: z.email().max(254), name: text(120), role: z.enum(ROLES), projects: z.array(text(32)).default([]) })).default([]),
  cashBoxes: z.array(z.object({ name: text(120), kind: z.enum(['cash', 'bank', 'custody']), accountCode: text(32), project: text(32).optional() })).default([]),
});

export type DemoPlan = z.infer<typeof demoPlanSchema>;

export interface PlanReport {
  projects: { code: string; id: string }[];
  users: { email: string; role: string; id: string; password: string }[];
  cashBoxes: { name: string; id: string }[];
}

/** A failure partway through: `report` holds everything already created (users' passwords included), so the caller can still show it. */
export class PlanFailure extends Error {
  override name = 'PlanFailure';
  constructor(
    readonly report: PlanReport,
    override readonly cause: unknown,
  ) {
    super(`The plan stopped partway: ${cause instanceof Error ? cause.message : 'unknown error'}`);
  }
}

/** The public error code only: the API's error code, else the error's class name. Never a body or a token. */
export function failureCode(error: unknown): string {
  if (error instanceof AdminApiError) return error.code;
  return error instanceof Error ? error.name : 'unknown_error';
}

/** 15 random bytes: 20 characters, inside the password policy (A1). */
export function newPassword(): string {
  return randomBytes(15).toString('base64url');
}

/** Projects first (users and boxes name them by code), then users, then cash boxes. Stops at the first refusal. */
export async function runPlan(client: AdminClient, plan: DemoPlan, password: () => string = newPassword): Promise<PlanReport> {
  const report: PlanReport = { projects: [], users: [], cashBoxes: [] };
  try {
    await applyPlan(client, plan, password, report);
  } catch (error) {
    throw new PlanFailure(report, error);
  }
  return report;
}

async function applyPlan(client: AdminClient, plan: DemoPlan, password: () => string, report: PlanReport): Promise<void> {
  const projectIds = new Map<string, string>();
  for (const project of plan.projects) {
    const { id } = await client.createProject(project);
    projectIds.set(project.code, id);
    report.projects.push({ code: project.code, id });
  }
  const idOf = (code: string): string => {
    const id = projectIds.get(code);
    if (!id) throw new Error(`Project ${code} is not in this plan`);
    return id;
  };
  for (const user of plan.users) {
    const projectIdsOfUser = user.projects.map(idOf);
    const secret = password();
    const { id } = await client.createUser({ email: user.email, displayName: user.name, role: user.role, password: secret, projectIds: projectIdsOfUser });
    report.users.push({ email: user.email, role: user.role, id, password: secret });
  }
  for (const box of plan.cashBoxes) {
    const { id } = await client.createCashBox({ name: box.name, kind: box.kind, accountCode: box.accountCode, projectId: box.project ? idOf(box.project) : null });
    report.cashBoxes.push({ name: box.name, id });
  }
}
