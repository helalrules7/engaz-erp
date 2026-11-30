import { createTranslator } from '@engaz/i18n';
import { describe, expect, it } from 'vitest';
import { buildCommands, filterCommands, isPaletteShortcut, normalizeForSearch } from './commands';

const PROJECTS = [{ id: 'p1', code: 'P1', name: 'مشروع النخيل' }];
const ids = (list: { id: string }[]) => list.map((command) => command.id);

describe('command palette (spec 9.3, decision D6)', () => {
  it('builds only the commands a role may run', () => {
    const ar = createTranslator('ar');
    const keeper = ids(buildCommands({ role: 'storekeeper', t: ar, projects: PROJECTS }));
    expect(keeper).not.toContain('nav:vouchers');
    expect(keeper).not.toContain('new-voucher');
    expect(ids(buildCommands({ role: 'owner', t: ar, projects: PROJECTS }))).toContain('nav:devices');
    expect(ids(buildCommands({ role: 'auditor', t: ar, projects: PROJECTS }))).not.toContain('export');
    expect(ids(buildCommands({ role: 'engineer', t: ar, projects: PROJECTS }))).not.toContain('project:all');
  });

  it('finds a command in either language and with any Arabic spelling', () => {
    const commands = buildCommands({ role: 'owner', t: createTranslator('ar'), projects: PROJECTS });
    expect(normalizeForSearch('الأجهزة')).toBe('الاجهزه');
    expect(ids(filterCommands(commands, 'اجهزه'))[0]).toBe('nav:devices');
    expect(ids(filterCommands(commands, 'devices'))[0]).toBe('nav:devices');
    expect(ids(filterCommands(commands, 'نخيل'))[0]).toBe('project:p1');
    expect(ids(filterCommands(commands, 'سند'))).toEqual(expect.arrayContaining(['nav:vouchers', 'new-voucher']));
  });

  it('ranks a label that starts with the query first', () => {
    const commands = buildCommands({ role: 'owner', t: createTranslator('en'), projects: PROJECTS });
    expect(ids(filterCommands(commands, 'se'))[0]).toBe('nav:settings');
  });

  it('returns the first commands for an empty query, up to the limit', () => {
    const commands = buildCommands({ role: 'owner', t: createTranslator('ar'), projects: PROJECTS });
    expect(filterCommands(commands, '', 3)).toEqual(commands.slice(0, 3));
  });

  it('opens on Ctrl+K or Cmd+K with any keyboard layout, and on nothing else', () => {
    const key = { key: 'ن', code: 'KeyK', ctrlKey: false, metaKey: false, altKey: false };
    expect(isPaletteShortcut({ ...key, ctrlKey: true })).toBe(true);
    expect(isPaletteShortcut({ ...key, key: 'k', metaKey: true })).toBe(true);
    expect(isPaletteShortcut({ ...key, ctrlKey: true, altKey: true })).toBe(false);
    expect(isPaletteShortcut(key)).toBe(false);
  });
});
