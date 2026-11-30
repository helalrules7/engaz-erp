import { createTranslator } from '@engaz/i18n';
import { describe, expect, it } from 'vitest';
import { effectiveProjectId, filterName } from './project-filter';

const engineer = { role: 'engineer' as const, projectIds: ['project-b', 'project-c'] };
const accountant = { role: 'accountant' as const, projectIds: [] };

describe('the top project filter (review I4, A9, A15)', () => {
  it('keeps an engineer on their own projects: the first one stands in for "all projects" and for a project not theirs', () => {
    expect(effectiveProjectId(engineer, null)).toBe('project-b');
    expect(effectiveProjectId(engineer, 'project-a')).toBe('project-b');
    expect(effectiveProjectId(engineer, 'project-c')).toBe('project-c');
    expect(effectiveProjectId({ role: 'engineer', projectIds: [] }, null)).toBeNull();
  });

  it('passes the pick of a role without a project scope through, "all projects" included', () => {
    expect(effectiveProjectId(accountant, null)).toBeNull();
    expect(effectiveProjectId(accountant, 'project-a')).toBe('project-a');
  });

  it('names what the filter stands on; an engineer with no project never reads "all projects"', () => {
    const t = createTranslator('ar');
    const rows = [{ id: 'project-b', name: 'مشروع ب' }];
    expect(filterName(t, 'engineer', null, rows)).toBe(t('shell.noProjects'));
    expect(filterName(t, 'accountant', null, rows)).toBe(t('shell.allProjects'));
    expect(filterName(t, 'engineer', 'project-b', rows)).toBe('مشروع ب');
    expect(filterName(t, 'accountant', 'project-c', rows)).toBe(t('common.dash'));
  });
});
