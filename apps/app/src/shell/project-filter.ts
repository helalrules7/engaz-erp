import { hasProjectScope, type Principal, type Role } from '@engaz/domain';
import type { Translate } from '@engaz/i18n';

/**
 * The project the top filter stands on (review I4). A project-scoped role (the engineer, A9) never filters on "all
 * projects" nor on a project that is not theirs: their first project stands in, also when their projects or role change
 * while the app is open (A15), and null only when they have none. Any other role keeps its pick; null = all projects.
 */
export function effectiveProjectId(principal: Pick<Principal, 'role' | 'projectIds'>, picked: string | null): string | null {
  if (!hasProjectScope(principal.role)) return picked;
  return picked !== null && principal.projectIds.includes(picked) ? picked : (principal.projectIds[0] ?? null);
}

/**
 * What the filter, its spoken label and the top bar name. null is "all projects", except for a project-scoped role,
 * which has no such choice: there null means no project on this device. A picked project whose row has not synced
 * yet is a dash.
 */
export function filterName(t: Translate, role: Role, projectId: string | null, projects: readonly { id: string; name: string }[]): string {
  if (projectId === null) return t(hasProjectScope(role) ? 'shell.noProjects' : 'shell.allProjects');
  return projects.find((project) => project.id === projectId)?.name ?? t('common.dash');
}
