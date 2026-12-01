import { describe, expect, it } from 'vitest';
import type { AdminClient } from './client';
import { AdminApiError } from './client';
import { demoPlanSchema, failureCode, PlanFailure, runPlan } from './plan';

function fakeClient(): AdminClient & { calls: string[] } {
  const calls: string[] = [];
  let next = 0;
  const id = () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;
  return {
    calls,
    createProject: async (input) => (calls.push(`project ${input.code}`), { id: id() }),
    createUser: async (input) => (calls.push(`user ${input.email} ${input.role} [${input.projectIds.join(',')}]`), { id: id() }),
    createCashBox: async (input) => (calls.push(`box ${input.name} ${input.projectId ?? '-'}`), { id: id() }),
    setCashBoxOwner: async () => undefined,
    listDevices: async () => [],
    close: async () => undefined,
  };
}

const plan = demoPlanSchema.parse({
  projects: [{ code: 'P1', name: 'مشروع 1' }],
  users: [
    { email: 'accountant@example.com', name: 'المحاسب', role: 'accountant' },
    { email: 'engineer@example.com', name: 'المهندس', role: 'engineer', projects: ['P1'] },
  ],
  cashBoxes: [{ name: 'عهدة المهندس', kind: 'custody', accountCode: '1105-ENG', project: 'P1' }],
});

describe('demo plan (M1c)', () => {
  it('creates projects, then users with their projects, then cash boxes, in that order', async () => {
    const client = fakeClient();
    const report = await runPlan(client, plan, () => 'generated-password-1');
    expect(client.calls).toEqual([
      'project P1',
      'user accountant@example.com accountant []',
      'user engineer@example.com engineer [00000000-0000-4000-8000-000000000001]',
      'box عهدة المهندس 00000000-0000-4000-8000-000000000001',
    ]);
    expect(report.users.map((user) => user.password)).toEqual(['generated-password-1', 'generated-password-1']);
  });

  it('gives every user a different random password by default', async () => {
    const report = await runPlan(fakeClient(), plan);
    const [first, second] = report.users.map((user) => user.password);
    expect(first).not.toBe(second);
    expect(first?.length).toBe(20);
  });

  it('stops at a project code the plan does not define', async () => {
    const broken = demoPlanSchema.parse({ users: [{ email: 'e@example.com', name: 'e', role: 'engineer', projects: ['P9'] }] });
    await expect(runPlan(fakeClient(), broken)).rejects.toThrow('Project P9 is not in this plan');
  });

  it('hands back what was created when a user fails partway, passwords included', async () => {
    const three = demoPlanSchema.parse({
      projects: [{ code: 'P1', name: 'p' }],
      users: [1, 2, 3].map((n) => ({ email: `u${n}@example.com`, name: `u${n}`, role: 'accountant' })),
      cashBoxes: [{ name: 'box', kind: 'cash', accountCode: '1101' }],
    });
    const client = fakeClient();
    let created = 0;
    client.createUser = async (input) => {
      if (++created === 3) throw new AdminApiError(409, 'email_taken');
      return { id: `id-${input.email}` };
    };
    let n = 0;
    const failure = await runPlan(client, three, () => `pw-${++n}`).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PlanFailure);
    const { report, cause } = failure as PlanFailure;
    expect(report.projects).toHaveLength(1);
    expect(report.users.map((user) => [user.email, user.password])).toEqual([
      ['u1@example.com', 'pw-1'],
      ['u2@example.com', 'pw-2'],
    ]);
    expect(report.cashBoxes).toEqual([]);
    expect(failureCode(cause)).toBe('email_taken');
    expect(failureCode(new TypeError('x'))).toBe('TypeError');
  });

  it('refuses a plan with a bad e-mail or an unknown role', () => {
    expect(demoPlanSchema.safeParse({ users: [{ email: 'nope', name: 'x', role: 'accountant' }] }).success).toBe(false);
    expect(demoPlanSchema.safeParse({ users: [{ email: 'a@example.com', name: 'x', role: 'boss' }] }).success).toBe(false);
  });
});
