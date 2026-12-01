import { describe, expect, it } from 'vitest';
import type { AdminClient } from './client';
import { demoPlanSchema, runPlan } from './plan';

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

  it('refuses a plan with a bad e-mail or an unknown role', () => {
    expect(demoPlanSchema.safeParse({ users: [{ email: 'nope', name: 'x', role: 'accountant' }] }).success).toBe(false);
    expect(demoPlanSchema.safeParse({ users: [{ email: 'a@example.com', name: 'x', role: 'boss' }] }).success).toBe(false);
  });
});
