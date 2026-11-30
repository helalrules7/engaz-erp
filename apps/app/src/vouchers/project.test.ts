import { describe, expect, it } from 'vitest';
import { voucherProject, voucherProjectChoices } from './project';

const A = { id: 'project-a', code: 'P-01', name: 'مشروع أ' };
const B = { id: 'project-b', code: 'P-02', name: 'مشروع ب' };
const C = { id: 'project-c', code: 'P-03', name: 'مشروع ج' };
const engineer = { role: 'engineer' as const, projectIds: [B.id, C.id] };
const owner = { role: 'owner' as const, projectIds: [] };

describe('the project of a new voucher (review I4)', () => {
  it('lets an engineer pick only among their own projects and never none; the other writers get every project and none', () => {
    expect(voucherProjectChoices(engineer, [A, B, C])).toEqual({ projects: [B, C], allowNone: false });
    expect(voucherProjectChoices(owner, [A, B, C])).toEqual({ projects: [A, B, C], allowNone: true });
    expect(voucherProjectChoices({ role: 'accountant', projectIds: [] }, [A]).allowNone).toBe(true);
    expect(voucherProjectChoices({ role: 'treasurer', projectIds: [] }, [A]).allowNone).toBe(true);
  });

  it("defaults to the top filter's project, keeps the user's own pick while it is allowed, and falls back safely", () => {
    const own = voucherProjectChoices(engineer, [A, B, C]);
    expect(voucherProject(own, undefined, C.id)).toEqual({ projectId: C.id });
    expect(voucherProject(own, undefined, A.id)).toEqual({ projectId: B.id });
    expect(voucherProject(own, undefined, null)).toEqual({ projectId: B.id });
    expect(voucherProject(own, B.id, C.id)).toEqual({ projectId: B.id });
    expect(voucherProject(own, A.id, C.id)).toEqual({ projectId: C.id });
    expect(voucherProject(own, null, C.id)).toEqual({ projectId: C.id });
    const all = voucherProjectChoices(owner, [A, B, C]);
    expect(voucherProject(all, undefined, null)).toEqual({ projectId: null });
    expect(voucherProject(all, undefined, A.id)).toEqual({ projectId: A.id });
    expect(voucherProject(all, null, A.id)).toEqual({ projectId: null });
  });

  it('blocks posting when an engineer has no project on this device', () => {
    expect(voucherProject(voucherProjectChoices({ role: 'engineer', projectIds: [] }, [A]), undefined, null)).toBeNull();
    expect(voucherProject(voucherProjectChoices(engineer, []), undefined, B.id)).toBeNull();
  });
});
