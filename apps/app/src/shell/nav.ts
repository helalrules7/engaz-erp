import type { Role } from '@engaz/domain';
import type { MessageKey } from '@engaz/i18n';
import type { IconName } from '../icon-names';

export type NavKey =
  | 'home'
  | 'projects'
  | 'ipcs'
  | 'treasury'
  | 'vouchers'
  | 'cheques'
  | 'custody'
  | 'purchases'
  | 'receipts'
  | 'quantities'
  | 'labor'
  | 'stores'
  | 'equipment'
  | 'journal'
  | 'reports'
  | 'syncFiles'
  | 'devices'
  | 'settings';
export type NavSection = 'main' | 'money' | 'operations' | 'accounting' | 'system';

export interface NavItem {
  key: NavKey;
  label: MessageKey;
  icon: IconName;
  section: NavSection;
  /** null: the module comes in a later milestone; shown greyed with "قريباً" and not opened (decision D5). */
  href: string | null;
}

const ITEMS: Record<NavKey, Omit<NavItem, 'key'>> = {
  home: { label: 'nav.home', icon: 'grid', section: 'main', href: '/' },
  projects: { label: 'nav.projects', icon: 'briefcase', section: 'main', href: null },
  ipcs: { label: 'nav.ipcs', icon: 'clipboard', section: 'main', href: null },
  treasury: { label: 'nav.treasury', icon: 'dollar-sign', section: 'money', href: null },
  vouchers: { label: 'nav.vouchers', icon: 'file-text', section: 'money', href: '/vouchers' },
  cheques: { label: 'nav.cheques', icon: 'credit-card', section: 'money', href: null },
  custody: { label: 'nav.custody', icon: 'archive', section: 'money', href: null },
  purchases: { label: 'nav.purchases', icon: 'shopping-cart', section: 'operations', href: null },
  receipts: { label: 'nav.receipts', icon: 'download', section: 'operations', href: null },
  quantities: { label: 'nav.quantities', icon: 'edit-3', section: 'operations', href: null },
  labor: { label: 'nav.labor', icon: 'users', section: 'operations', href: null },
  stores: { label: 'nav.stores', icon: 'package', section: 'operations', href: null },
  equipment: { label: 'nav.equipment', icon: 'truck', section: 'operations', href: null },
  journal: { label: 'nav.journal', icon: 'book-open', section: 'accounting', href: null },
  reports: { label: 'nav.reports', icon: 'bar-chart-2', section: 'accounting', href: null },
  syncFiles: { label: 'nav.syncFiles', icon: 'refresh-cw', section: 'system', href: '/sync-files' },
  devices: { label: 'nav.devices', icon: 'smartphone', section: 'system', href: '/devices' },
  settings: { label: 'nav.settings', icon: 'settings', section: 'system', href: '/settings' },
};

/** Spec 7.9 + 8.1 per role. The UI hides what a role may not do; the sync streams and ingest check again (spec 8.1). */
const MENUS: Record<Role, readonly NavKey[]> = {
  owner: ['home', 'projects', 'ipcs', 'treasury', 'vouchers', 'cheques', 'custody', 'purchases', 'labor', 'stores', 'equipment', 'journal', 'reports', 'syncFiles', 'devices', 'settings'],
  accountant: ['home', 'projects', 'ipcs', 'treasury', 'vouchers', 'cheques', 'custody', 'purchases', 'journal', 'reports', 'syncFiles', 'settings'],
  treasurer: ['home', 'treasury', 'vouchers', 'cheques', 'custody', 'syncFiles', 'settings'],
  storekeeper: ['home', 'stores', 'purchases', 'syncFiles', 'settings'],
  engineer: ['home', 'custody', 'vouchers', 'receipts', 'quantities', 'labor', 'syncFiles', 'settings'],
  auditor: ['home', 'reports', 'journal', 'settings'],
};

/** Decision D5: at most four bottom tabs; the last is the account (the settings screen). */
const TABS: Record<Role, readonly NavKey[]> = {
  owner: ['home', 'vouchers', 'devices', 'settings'],
  accountant: ['home', 'vouchers', 'syncFiles', 'settings'],
  treasurer: ['home', 'vouchers', 'syncFiles', 'settings'],
  storekeeper: ['home', 'syncFiles', 'settings'],
  engineer: ['home', 'vouchers', 'syncFiles', 'settings'],
  auditor: ['home', 'settings'],
};

export const SECTIONS: readonly NavSection[] = ['main', 'money', 'operations', 'accounting', 'system'];

export const SECTION_LABELS: Record<NavSection, MessageKey> = {
  main: 'section.main',
  money: 'section.money',
  operations: 'section.operations',
  accounting: 'section.accounting',
  system: 'section.system',
};

export const ROLE_LABELS: Record<Role, MessageKey> = {
  owner: 'role.owner',
  accountant: 'role.accountant',
  treasurer: 'role.treasurer',
  storekeeper: 'role.storekeeper',
  engineer: 'role.engineer',
  auditor: 'role.auditor',
};

/** The page title of each role's home (decision 20); the exit check looks for these. */
export const HOME_TITLES: Record<Role, MessageKey> = {
  owner: 'home.title.owner',
  accountant: 'home.title.accountant',
  treasurer: 'home.title.treasurer',
  storekeeper: 'home.title.storekeeper',
  engineer: 'home.title.engineer',
  auditor: 'home.title.auditor',
};

const item = (key: NavKey): NavItem => ({ key, ...ITEMS[key] });

export function navItemsFor(role: Role): NavItem[] {
  return MENUS[role].map(item);
}

export function tabsFor(role: Role): NavItem[] {
  return TABS[role].map((key) => (key === 'settings' ? { ...item(key), label: 'nav.account', icon: 'user' } : item(key)));
}

export function isActive(pathname: string, href: string | null): boolean {
  if (href === null) return false;
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

export function pageTitleKey(pathname: string, role: Role): MessageKey {
  if (pathname === '/') return HOME_TITLES[role];
  const match = Object.values(ITEMS).find((entry) => entry.href !== null && entry.href !== '/' && isActive(pathname, entry.href));
  return match ? match.label : 'app.name';
}
