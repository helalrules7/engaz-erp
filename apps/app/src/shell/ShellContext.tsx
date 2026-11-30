import { hasProjectScope } from '@engaz/domain';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readPref, writePref } from '../prefs';
import type { WhoAmI } from '../who-am-i';

interface ShellState {
  who: WhoAmI;
  /**
   * The project filter at the top (spec 9.3), and the default project of a new voucher (review I4); null = all
   * projects (and "no project" on a voucher). An engineer starts on their first project.
   */
  projectId: string | null;
  setProjectId(id: string | null): void;
  paletteOpen: boolean;
  setPaletteOpen(open: boolean): void;
  /** Desktop sidebar folded to icons; remembered on this device (decision D5). */
  collapsed: boolean;
  toggleCollapsed(): void;
}

const ShellContext = createContext<ShellState | null>(null);

export function ShellProvider({ who, children }: { who: WhoAmI; children: ReactNode }) {
  const [picked, setProjectId] = useState<string | null>(null);
  const { role, projectIds } = who.principal;
  // An engineer never filters on "all projects" nor on a project that is no longer theirs (A9, A15): their first
  // project stands in, also when their projects or role change while the app is open.
  const projectId = hasProjectScope(role) && (picked === null || !projectIds.includes(picked)) ? (projectIds[0] ?? null) : picked;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    readPref('sidebar')
      .then((value) => setCollapsed(value === 'collapsed'))
      .catch(() => undefined);
  }, []);

  const value = useMemo<ShellState>(
    () => ({
      who,
      projectId,
      setProjectId,
      paletteOpen,
      setPaletteOpen,
      collapsed,
      toggleCollapsed: () => {
        const next = !collapsed;
        setCollapsed(next);
        // The fold still applies for this session if the store refuses the write.
        writePref('sidebar', next ? 'collapsed' : 'expanded').catch(() => undefined);
      },
    }),
    [who, projectId, paletteOpen, collapsed],
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellState {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell must be used inside ShellProvider');
  return value;
}
