import { eq } from 'drizzle-orm';
import { companies, userProjects, users, type Tx } from '@engaz/db';
import { effectiveApprovalLimit, isRole, type Principal, type Role, type RoleApprovalLimits } from '@engaz/domain';

export interface UserProfile {
  id: string;
  companyId: string;
  displayName: string;
  role: Role;
  /** A10: the limit that applies now (override ?? role limit, 0.00 until the owner saves the limits; null = owner). */
  approvalLimit: string | null;
  projectIds: string[];
  disabled: boolean;
}

export interface PublicUser {
  id: string;
  companyId: string;
  displayName: string;
  role: Role;
  approvalLimit: string | null;
  projectIds: string[];
}

/** A10: the owner's role limits for this company, or null while the owner has not saved them. */
export async function loadRoleApprovalLimits(tx: Tx, companyId: string): Promise<RoleApprovalLimits | null> {
  const [company] = await tx
    .select({
      accountant: companies.approvalLimitAccountant,
      treasurer: companies.approvalLimitTreasurer,
      storekeeper: companies.approvalLimitStorekeeper,
      engineer: companies.approvalLimitEngineer,
      setAt: companies.approvalLimitsSetAt,
    })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company || company.setAt === null) return null;
  const { accountant, treasurer, storekeeper, engineer } = company;
  if (accountant === null || treasurer === null || storekeeper === null || engineer === null) return null;
  return { accountant, treasurer, storekeeper, engineer };
}

/** The server's current view of a user: role, limit and project scope (A9) as stored now, not as the token claims. */
export async function loadUserProfile(tx: Tx, userId: string): Promise<UserProfile | null> {
  const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user || !isRole(user.role)) return null;
  const links = await tx.select({ projectId: userProjects.projectId }).from(userProjects).where(eq(userProjects.userId, userId));
  const roleLimits = await loadRoleApprovalLimits(tx, user.companyId);
  return {
    id: user.id,
    companyId: user.companyId,
    displayName: user.displayName,
    role: user.role,
    approvalLimit: effectiveApprovalLimit(user.role, user.approvalLimit, roleLimits),
    projectIds: links.map((link) => link.projectId).sort(),
    disabled: user.disabledAt !== null,
  };
}

export function principalFor(profile: UserProfile, deviceId: string): Principal {
  return {
    userId: profile.id,
    companyId: profile.companyId,
    deviceId,
    role: profile.role,
    projectIds: profile.projectIds,
    approvalLimit: profile.approvalLimit,
  };
}

export function publicUser(profile: UserProfile): PublicUser {
  return {
    id: profile.id,
    companyId: profile.companyId,
    displayName: profile.displayName,
    role: profile.role,
    approvalLimit: profile.approvalLimit,
    projectIds: profile.projectIds,
  };
}
