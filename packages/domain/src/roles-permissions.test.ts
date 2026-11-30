import { describe, expect, it } from 'vitest';
import { can, effectiveApprovalLimit, hasProjectScope, isApprovingRole, ROLES } from './roles';

describe('permissions (final review T2)', () => {
  it('keeps users, devices, assets and settings management with the owner alone', () => {
    for (const permission of ['users.manage', 'devices.manage', 'assets.manage', 'settings.manage'] as const) {
      expect(ROLES.filter((role) => can(role, permission)), permission).toEqual(['owner']);
    }
  });

  it('lets the owner and the accountant read device health (spec 5.12: the accountant sees late devices)', () => {
    expect(ROLES.filter((role) => can(role, 'devices.read'))).toEqual(['owner', 'accountant']);
  });

  it('names the approving roles and the project-scoped role, and refuses a malformed override', () => {
    expect(ROLES.filter(isApprovingRole)).toEqual(['accountant', 'treasurer', 'storekeeper', 'engineer']);
    expect(ROLES.filter(hasProjectScope)).toEqual(['engineer']);
    expect(() => effectiveApprovalLimit('accountant', 'abc', null)).toThrow();
  });
});
