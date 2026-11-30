import { hasProjectScope, type Principal } from '@engaz/domain';

export interface ProjectOption {
  id: string;
  code: string;
  name: string;
}

export interface VoucherProjectChoices {
  /** The projects a voucher may go to. An engineer: only their own (principal.projectIds, A9). */
  projects: ProjectOption[];
  /** "No project": every writing role but the engineer; voucherWriteDenial lets a null project through for them. */
  allowNone: boolean;
}

/** Review I4: the choices of the project field follow the rule ingest applies (packages/domain voucherWriteDenial). */
export function voucherProjectChoices(principal: Pick<Principal, 'role' | 'projectIds'>, projects: readonly ProjectOption[]): VoucherProjectChoices {
  const scoped = hasProjectScope(principal.role);
  return {
    projects: scoped ? projects.filter((project) => principal.projectIds.includes(project.id)) : [...projects],
    allowNone: !scoped,
  };
}

/**
 * Review I4 (Ahmed's rule): the project a new voucher goes to. The user's own pick while it is still allowed; else the
 * project of the top filter when it is allowed (the filter sets the default; "all projects" is null, so "no project");
 * else no project where that is allowed; else the first allowed project. null: nothing is allowed (an engineer with no
 * project on this device), so the voucher cannot be posted. `picked` undefined: the user has not chosen yet.
 */
export function voucherProject(choices: VoucherProjectChoices, picked: string | null | undefined, filter: string | null): { projectId: string | null } | null {
  const allowed = (id: string | null): boolean => (id === null ? choices.allowNone : choices.projects.some((project) => project.id === id));
  if (picked !== undefined && allowed(picked)) return { projectId: picked };
  if (allowed(filter)) return { projectId: filter };
  if (choices.allowNone) return { projectId: null };
  const first = choices.projects[0];
  return first ? { projectId: first.id } : null;
}
