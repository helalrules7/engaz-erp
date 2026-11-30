import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readPref, writePref } from '../prefs';
import type { WhoAmI } from '../who-am-i';
import { effectiveProjectId } from './project-filter';

interface ShellState {
  who: WhoAmI;
  /**
   * The project filter at the top (spec 9.3), and the default project of a new voucher (review I4); null = all
   * projects (and "no project" on a voucher). An engineer is always on one of their own projects (null: they have none).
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
  const projectId = effectiveProjectId(who.principal, picked);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // null until the stored fold is read: the shell then paints at the remembered width, never expanded first.
  const [collapsed, setCollapsed] = useState<boolean | null>(null);

  useEffect(() => {
    readPref('sidebar')
      .then(
        (value) => value === 'collapsed',
        () => false,
      )
      // A fold the user chose before the stored one arrived wins.
      .then((stored) => setCollapsed((current) => current ?? stored));
  }, []);

  const value = useMemo<ShellState>(
    () => ({
      who,
      projectId,
      setProjectId,
      paletteOpen,
      setPaletteOpen,
      collapsed: collapsed === true,
      toggleCollapsed: () => {
        const next = collapsed !== true;
        setCollapsed(next);
        // The fold still applies for this session if the store refuses the write.
        writePref('sidebar', next ? 'collapsed' : 'expanded').catch(() => undefined);
      },
    }),
    [who, projectId, paletteOpen, collapsed],
  );
  // The pref is a local read (localStorage, or the native key store the language and theme come from before the first
  // screen), so the shell waits for it rather than paint a sidebar that folds a frame later.
  return <ShellContext.Provider value={value}>{collapsed === null ? null : children}</ShellContext.Provider>;
}

export function useShell(): ShellState {
  const value = useContext(ShellContext);
  if (!value) throw new Error('useShell must be used inside ShellProvider');
  return value;
}
