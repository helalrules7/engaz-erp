import { can, type Role } from '@engaz/domain';
import { createTranslator, type MessageKey, type MessageParams, type Translate } from '@engaz/i18n';
import type { IconName } from '../icon-names';
import { navItemsFor } from './nav';

export type CommandAction =
  | { kind: 'navigate'; href: string }
  | { kind: 'export' }
  | { kind: 'language' }
  | { kind: 'theme' }
  | { kind: 'signOut' }
  | { kind: 'project'; projectId: string | null };

export interface Command {
  id: string;
  label: string;
  /** The label in both languages and extra words, so a search finds it whatever language the screen is in. */
  keywords: string;
  icon: IconName;
  action: CommandAction;
}

const AR = createTranslator('ar');
const EN = createTranslator('en');
const both = (key: MessageKey, params?: MessageParams) => `${AR(key, params)} ${EN(key, params)}`;

/** Decision D6: navigation the role may open, quick actions, and the project filter. Document search comes in M2. */
export function buildCommands({ role, t, projects }: { role: Role; t: Translate; projects: readonly { id: string; code: string; name: string }[] }): Command[] {
  const commands: Command[] = navItemsFor(role).flatMap((item) =>
    item.href === null ? [] : [{ id: `nav:${item.key}`, label: t(item.label), keywords: both(item.label), icon: item.icon, action: { kind: 'navigate', href: item.href } }],
  );
  if (can(role, 'pv.write')) {
    commands.push({ id: 'new-voucher', label: t('command.newVoucher'), keywords: both('command.newVoucher'), icon: 'plus', action: { kind: 'navigate', href: '/vouchers' } });
  }
  if (role !== 'auditor') commands.push({ id: 'export', label: t('command.export'), keywords: both('command.export'), icon: 'download', action: { kind: 'export' } });
  commands.push({ id: 'language', label: t('command.language'), keywords: both('command.language'), icon: 'globe', action: { kind: 'language' } });
  commands.push({ id: 'theme', label: t('command.theme'), keywords: both('command.theme'), icon: 'sun', action: { kind: 'theme' } });
  if (role !== 'engineer') {
    commands.push({ id: 'project:all', label: t('command.project', { name: t('shell.allProjects') }), keywords: both('shell.allProjects'), icon: 'layers', action: { kind: 'project', projectId: null } });
  }
  for (const project of projects) {
    commands.push({
      id: `project:${project.id}`,
      label: t('command.project', { name: `${project.code} · ${project.name}` }),
      keywords: `${project.code} ${project.name} ${both('command.projectWord')}`,
      icon: 'layers',
      action: { kind: 'project', projectId: project.id },
    });
  }
  commands.push({ id: 'sign-out', label: t('command.signOut'), keywords: both('command.signOut'), icon: 'log-out', action: { kind: 'signOut' } });
  return commands;
}

const TASHKEEL = /[ً-ْٰـ]/g;

/** Lower case, no diacritics or tatweel, one alef, ى = ي, ة = ه: "الأجهزة" and "الاجهزه" are the same search. */
export function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(TASHKEEL, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A label that starts with the query first, then any word that does, then anything containing it; ties keep their order. */
export function filterCommands(commands: readonly Command[], query: string, limit = 8): Command[] {
  const needle = normalizeForSearch(query);
  if (needle === '') return commands.slice(0, limit);
  const scored: { command: Command; score: number; index: number }[] = [];
  commands.forEach((command, index) => {
    const label = normalizeForSearch(command.label);
    const haystack = normalizeForSearch(`${command.label} ${command.keywords}`);
    let score = -1;
    if (label.startsWith(needle)) score = 0;
    else if (haystack.split(' ').some((word) => word.startsWith(needle))) score = 1;
    else if (haystack.includes(needle)) score = 2;
    if (score >= 0) scored.push({ command, score, index });
  });
  return scored
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.command);
}

/** Ctrl+K, or Cmd+K on a Mac. `code` is the physical K key, so an Arabic keyboard layout opens it too (decision D6). */
export function isPaletteShortcut(event: { key: string; code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && (event.code === 'KeyK' || event.key.toLowerCase() === 'k');
}
