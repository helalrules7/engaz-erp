import { describe, expect, it } from 'vitest';
import {
  APPROVING_ROLES,
  can,
  canActOnProject,
  canApproveAmount,
  canOwnAsset,
  effectiveApprovalLimit,
  isRole,
  ROLES,
  syncScopeFor,
  voucherWriteDenial,
  type CashBoxRef,
  type Principal,
  type RoleApprovalLimits,
} from './roles';

const base: Principal = { userId: 'u1', companyId: 'c1', deviceId: 'd1', role: 'treasurer', projectIds: [], approvalLimit: '0.00' };
const ownBox: CashBoxRef = { id: 'b1', kind: 'cash', ownerDeviceId: 'd1', accountCode: '1101' };
/** What an owner might save (A10). The numbers live in this test only; the code has no business defaults. */
const limits: RoleApprovalLimits = { accountant: '100000.00', treasurer: '20000.00', storekeeper: '0.00', engineer: '5000.00' };

describe('roles', () => {
  it('has exactly the six fixed roles', () => {
    expect([...ROLES]).toEqual(['owner', 'accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor']);
    expect(isRole('owner')).toBe(true);
    expect(isRole('admin')).toBe(false);
    expect(isRole(7)).toBe(false);
  });

  it('maps each role to one sync scope', () => {
    expect(ROLES.map(syncScopeFor)).toEqual(['full', 'full', 'treasury', 'stores', 'site', 'full']);
  });

  it('grants permissions per spec 8.1', () => {
    expect(can('owner', 'users.manage')).toBe(true);
    expect(can('accountant', 'users.manage')).toBe(false);
    expect(can('owner', 'settings.manage')).toBe(true);
    expect(can('accountant', 'settings.manage')).toBe(false);
    expect(ROLES.filter((role) => can(role, 'sync.import'))).toEqual(['owner', 'accountant', 'treasurer']);
    expect(can('auditor', 'pv.write')).toBe(false);
    expect(can('auditor', 'audit.read')).toBe(true);
    expect(can('storekeeper', 'pv.write')).toBe(false);
    expect(can('engineer', 'pv.write')).toBe(true);
  });
});

describe('project scope', () => {
  it('limits engineers to their projects and leaves other roles company-wide (A9)', () => {
    const engineer: Principal = { ...base, role: 'engineer', projectIds: ['p1'] };
    expect(canActOnProject(engineer, 'p1')).toBe(true);
    expect(canActOnProject(engineer, 'p2')).toBe(false);
    expect(canActOnProject(engineer, null)).toBe(false);
    expect(canActOnProject(base, 'p2')).toBe(true);
    expect(canActOnProject(base, null)).toBe(true);
  });
});

describe('voucherWriteDenial', () => {
  it('allows a treasurer paying from a box this device owns', () => {
    expect(voucherWriteDenial(base, { projectId: null, cashBox: ownBox })).toBeNull();
  });

  it('denies read-only and storekeeper roles', () => {
    expect(voucherWriteDenial({ ...base, role: 'auditor' }, { projectId: null, cashBox: ownBox })).toBe('forbidden');
    expect(voucherWriteDenial({ ...base, role: 'storekeeper' }, { projectId: null, cashBox: ownBox })).toBe('forbidden');
  });

  it('denies engineers outside their projects', () => {
    const engineer: Principal = { ...base, role: 'engineer', projectIds: ['p1'] };
    expect(voucherWriteDenial(engineer, { projectId: 'p2', cashBox: ownBox })).toBe('out_of_scope');
    expect(voucherWriteDenial(engineer, { projectId: 'p1', cashBox: ownBox })).toBeNull();
  });

  it('denies paying from a box another device owns, or an unknown box', () => {
    expect(voucherWriteDenial(base, { projectId: null, cashBox: { ...ownBox, ownerDeviceId: 'd2' } })).toBe('not_owner');
    expect(voucherWriteDenial(base, { projectId: null, cashBox: { ...ownBox, ownerDeviceId: null } })).toBe('not_owner');
    expect(voucherWriteDenial(base, { projectId: null, cashBox: null })).toBe('unknown_cash_box');
  });
});

describe('asset ownership (A12)', () => {
  it('keeps banks on accountant or treasurer devices and custody on engineers', () => {
    expect(canOwnAsset('treasurer', 'bank')).toBe(true);
    expect(canOwnAsset('engineer', 'bank')).toBe(false);
    expect(canOwnAsset('engineer', 'custody')).toBe(true);
    expect(canOwnAsset('treasurer', 'custody')).toBe(false);
    expect(canOwnAsset('storekeeper', 'warehouse')).toBe(true);
    expect(canOwnAsset('auditor', 'cash')).toBe(false);
  });
});

describe('approval limits (A10)', () => {
  it('gives every non-owner 0.00 and the owner no limit until the owner saves the role limits', () => {
    expect([...APPROVING_ROLES]).toEqual(['accountant', 'treasurer', 'storekeeper', 'engineer']);
    for (const role of ROLES) expect(effectiveApprovalLimit(role, null, null), role).toBe(role === 'owner' ? null : '0.00');
    expect(canApproveAmount({ ...base, role: 'owner', approvalLimit: effectiveApprovalLimit('owner', null, null) }, '99999999.00')).toBe(true);
    expect(canApproveAmount({ ...base, role: 'accountant', approvalLimit: effectiveApprovalLimit('accountant', null, null) }, '0.01')).toBe(false);
  });

  it('applies the role limit once saved, and a per-user override wins', () => {
    expect(effectiveApprovalLimit('accountant', null, limits)).toBe('100000.00');
    expect(effectiveApprovalLimit('engineer', '750', limits)).toBe('750.00');
    expect(effectiveApprovalLimit('engineer', '0.00', limits)).toBe('0.00');
    const accountant: Principal = { ...base, role: 'accountant', approvalLimit: effectiveApprovalLimit('accountant', null, limits) };
    expect(canApproveAmount(accountant, '100000.00')).toBe(true);
    expect(canApproveAmount(accountant, '100000.01')).toBe(false);
    expect(canApproveAmount({ ...base, approvalLimit: '0.00' }, '1.00')).toBe(false);
  });

  it('never caps the owner and never lets the auditor approve', () => {
    expect(effectiveApprovalLimit('owner', '10.00', limits)).toBeNull();
    expect(effectiveApprovalLimit('auditor', '50.00', limits)).toBe('0.00');
    expect(canApproveAmount({ ...base, role: 'owner', approvalLimit: '10.00' }, '99999999.00')).toBe(true);
    expect(canApproveAmount({ ...base, role: 'auditor', approvalLimit: '50.00' }, '1.00')).toBe(false);
    expect(canApproveAmount({ ...base, role: 'accountant', approvalLimit: null }, '1.00')).toBe(false);
  });
});
