import { compareMoney, toMoney, type MoneyString } from './money';

export const ROLES = ['owner', 'accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor'] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** One value per role; Sync Streams filter on users.sync_scope with plain equality (spec 5.9). */
export type SyncScope = 'full' | 'treasury' | 'stores' | 'site';

const SYNC_SCOPE: Record<Role, SyncScope> = {
  owner: 'full',
  accountant: 'full',
  treasurer: 'treasury',
  storekeeper: 'stores',
  engineer: 'site',
  auditor: 'full',
};

export function syncScopeFor(role: Role): SyncScope {
  return SYNC_SCOPE[role];
}

export type Permission =
  | 'pv.write' // create, edit, discard and post payment vouchers
  | 'sync.import' // import a sync file made by another device (A13)
  | 'users.manage'
  | 'devices.manage'
  | 'devices.read' // device health: last contact and the 7-day flag (spec 5.12: the user and the accountant are told)
  | 'assets.manage' // projects, cash boxes, warehouses and their owner devices
  | 'settings.manage' // company settings: the role approval limits (A10) and the company name and logo (M1b)
  | 'audit.read';

const PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ['pv.write', 'sync.import', 'users.manage', 'devices.manage', 'devices.read', 'assets.manage', 'settings.manage', 'audit.read'],
  accountant: ['pv.write', 'sync.import', 'devices.read', 'audit.read'],
  treasurer: ['pv.write', 'sync.import'],
  storekeeper: [],
  engineer: ['pv.write'],
  auditor: ['audit.read'],
};

export function can(role: Role, permission: Permission): boolean {
  return PERMISSIONS[role].includes(permission);
}

/** Who is acting, from which device, with which limits. Built from the server's view of the user. */
export interface Principal {
  userId: string;
  companyId: string;
  deviceId: string;
  role: Role;
  /** Only meaningful for engineers (A9): the projects they may see and act on. */
  projectIds: readonly string[];
  /** The effective limit from effectiveApprovalLimit (A10). null = no limit, owner only. */
  approvalLimit: MoneyString | null;
}

export function hasProjectScope(role: Role): boolean {
  return role === 'engineer';
}

export function canActOnProject(principal: Principal, projectId: string | null): boolean {
  if (!hasProjectScope(principal.role)) return true;
  return projectId !== null && principal.projectIds.includes(projectId);
}

export type CashBoxKind = 'cash' | 'bank' | 'custody';

export interface CashBoxRef {
  id: string;
  kind: CashBoxKind;
  ownerDeviceId: string | null;
  accountCode: string;
}

export type VoucherDenial = 'forbidden' | 'out_of_scope' | 'not_owner' | 'unknown_cash_box';

/** Spec 5.4 + 8.1: the same check runs in packages/data before a write and in ingest after upload. */
export function voucherWriteDenial(
  principal: Principal,
  target: { projectId: string | null; cashBox: CashBoxRef | null },
): VoucherDenial | null {
  if (!can(principal.role, 'pv.write')) return 'forbidden';
  if (!canActOnProject(principal, target.projectId)) return 'out_of_scope';
  if (!target.cashBox) return 'unknown_cash_box';
  if (target.cashBox.ownerDeviceId !== principal.deviceId) return 'not_owner';
  return null;
}

const OWNER_ROLES: Record<CashBoxKind | 'warehouse', readonly Role[]> = {
  cash: ['owner', 'accountant', 'treasurer', 'engineer'],
  bank: ['accountant', 'treasurer'],
  custody: ['engineer'],
  warehouse: ['storekeeper'],
};

/** Which role's device may own each kind of cash box or a warehouse (A12). */
export function canOwnAsset(role: Role, kind: CashBoxKind | 'warehouse'): boolean {
  return OWNER_ROLES[kind].includes(role);
}

/** Roles that approve up to a limit (A10). The owner has no limit; the auditor never approves. */
export const APPROVING_ROLES = ['accountant', 'treasurer', 'storekeeper', 'engineer'] as const;
export type ApprovingRole = (typeof APPROVING_ROLES)[number];

export function isApprovingRole(role: Role): role is ApprovingRole {
  return (APPROVING_ROLES as readonly Role[]).includes(role);
}

/** The owner's company setting (A10): one limit per approving role. The code holds no business defaults. */
export type RoleApprovalLimits = Readonly<Record<ApprovingRole, MoneyString>>;

/**
 * A10: the limit that applies to one user. The owner is never capped (null); the auditor never approves (0.00).
 * Everyone else: their own override, else the owner's role limit, else 0.00 while the owner has not saved the
 * limits yet, so every approval goes to the owner.
 */
export function effectiveApprovalLimit(role: Role, userOverride: MoneyString | null, roleLimits: RoleApprovalLimits | null): MoneyString | null {
  if (role === 'owner') return null;
  if (!isApprovingRole(role)) return '0.00';
  return toMoney(userOverride ?? roleLimits?.[role] ?? '0.00');
}

export function canApproveAmount(principal: Principal, amount: MoneyString): boolean {
  if (principal.role === 'auditor') return false;
  if (principal.role === 'owner') return true;
  if (principal.approvalLimit === null) return false;
  if (compareMoney(principal.approvalLimit, '0.00') <= 0) return false;
  return compareMoney(toMoney(amount), principal.approvalLimit) <= 0;
}
