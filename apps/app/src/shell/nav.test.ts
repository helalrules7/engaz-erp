import { can, ROLES } from '@engaz/domain';
import { describe, expect, it } from 'vitest';
import { isActive, navItemsFor, pageTitleKey, tabsFor } from './nav';

describe('navigation per role (spec 7.9, 8.1, decision D5)', () => {
  it('shows devices only to the roles that manage devices', () => {
    for (const role of ROLES) expect(navItemsFor(role).some((item) => item.key === 'devices'), role).toBe(can(role, 'devices.manage'));
  });

  it('hides what a role never receives: vouchers from the storekeeper (A8), sync files from the auditor', () => {
    expect(navItemsFor('storekeeper').some((item) => item.key === 'vouchers')).toBe(false);
    expect(navItemsFor('auditor').some((item) => item.key === 'syncFiles')).toBe(false);
    expect(navItemsFor('engineer').map((item) => item.key)).toContain('vouchers');
  });

  it('gives every role at most four tabs, all open routes of its menu, the last one the account', () => {
    for (const role of ROLES) {
      const tabs = tabsFor(role);
      const menu = navItemsFor(role).map((item) => item.href);
      expect(tabs.length, role).toBeLessThanOrEqual(4);
      for (const tab of tabs) {
        expect(tab.href, role).not.toBeNull();
        expect(menu, role).toContain(tab.href);
      }
      expect(tabs.at(-1), role).toMatchObject({ key: 'settings', label: 'nav.account', icon: 'user' });
    }
  });

  it('opens only routes that exist', () => {
    const hrefs = new Set(ROLES.flatMap((role) => navItemsFor(role).map((item) => item.href)).filter((href): href is string => href !== null));
    expect([...hrefs].sort()).toEqual(['/', '/devices', '/settings', '/sync-files', '/vouchers']);
  });

  it('marks the current route and names the page', () => {
    expect(isActive('/', '/')).toBe(true);
    expect(isActive('/vouchers', '/')).toBe(false);
    expect(isActive('/vouchers', '/vouchers')).toBe(true);
    expect(isActive('/vouchers', null)).toBe(false);
    expect(pageTitleKey('/', 'engineer')).toBe('home.title.engineer');
    expect(pageTitleKey('/devices', 'owner')).toBe('nav.devices');
    expect(pageTitleKey('/nowhere', 'owner')).toBe('app.name');
  });
});
