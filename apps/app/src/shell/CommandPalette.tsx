import { useQuery } from '@powersync/react';
import { PROJECTS_SQL, type ProjectRow } from '@engaz/data';
import { AppText, Banner, Field, Glass, useTheme } from '@engaz/ui';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { errorText, useApp } from '../app-state';
import { Icon } from '../Icon';
import { useI18n } from '../i18n/I18nProvider';
import { createSingleFlight } from '../state/single-flight';
import { useThemePrefs } from '../theme/AppTheme';
import type { ThemePref } from '../theme/preferences';
import { voucherProjectChoices } from '../vouchers/project';
import { buildCommands, filterCommands, isPaletteShortcut, type Command } from './commands';
import { useShell } from './ShellContext';
import { exportedText } from '../state/messages';

const NEXT_THEME: Record<ThemePref, ThemePref> = { system: 'light', light: 'dark', dark: 'system' };

function CommandPalette() {
  const shell = useShell();
  const app = useApp();
  const { t, language, setLanguage } = useI18n();
  const prefs = useThemePrefs();
  const { palette } = useTheme();
  const { data: projects } = useQuery<ProjectRow>(PROJECTS_SQL);
  const flight = useRef(createSingleFlight()).current;
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const principal = shell.who.principal;
  // Review I4: only the projects this user may pick (an engineer: their own), the same rule as the project filter.
  const allowed = useMemo(() => voucherProjectChoices(principal, projects).projects, [principal, projects]);
  const commands = useMemo(() => buildCommands({ role: principal.role, t, projects: allowed }), [principal.role, t, allowed]);
  const results = filterCommands(commands, query);

  function close(): void {
    shell.setPaletteOpen(false);
    setQuery('');
    setSelected(0);
    setNote(null);
  }

  async function perform(command: Command): Promise<void> {
    try {
      switch (command.action.kind) {
        case 'navigate':
          close();
          router.push(command.action.href as Href);
          return;
        case 'project':
          shell.setProjectId(command.action.projectId);
          close();
          return;
        case 'language':
          close();
          await setLanguage(language === 'ar' ? 'en' : 'ar');
          return;
        case 'theme':
          close();
          await prefs.setThemePref(NEXT_THEME[prefs.themePref]);
          return;
        case 'export':
          setNote(exportedText('action.exported', await app.exportPendingWork()));
          return;
        case 'signOut':
          close();
          await app.signOut();
          return;
      }
    } catch (cause) {
      setNote(errorText(cause));
    }
  }

  // Export, sign out and the switches do work: a second Enter or tap while one runs is ignored.
  const run = (command: Command) => void flight(() => perform(command));

  return (
    <Modal visible={shell.paletteOpen} transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, alignItems: 'center', paddingTop: 80, paddingHorizontal: 16 }}>
        {/* The dimmed backdrop sits behind the card, not around it: a tap on the card never closes the palette, and
            the options stay separate controls for screen readers. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={close}
          style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: palette.overlay }}
        />
        <Glass style={{ width: '100%', maxWidth: 560, gap: 8 }}>
          <Field
            label={t('shell.search')}
            placeholder={t('shell.searchPlaceholder')}
            autoFocus
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setSelected(0);
            }}
            onSubmitEditing={() => {
              const command = results[selected];
              if (command) run(command);
            }}
            onKeyPress={(event) => {
              const key = event.nativeEvent.key;
              if (key === 'ArrowDown') setSelected((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
              else if (key === 'ArrowUp') setSelected((index) => Math.max(index - 1, 0));
              else if (key === 'Escape') close();
            }}
          />
          {results.length === 0 ? <AppText tone="muted">{t('command.none')}</AppText> : null}
          {results.map((command, index) => (
            <Pressable
              key={command.id}
              accessibilityRole="button"
              accessibilityLabel={command.label}
              onPress={() => run(command)}
              style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 10, borderRadius: 12 }, index === selected ? { backgroundColor: palette.insetBg } : null]}
            >
              <Icon name={command.icon} size={16} color={palette.text} />
              <AppText>{command.label}</AppText>
            </Pressable>
          ))}
          {note ? <Banner tone="info" message={note} /> : null}
        </Glass>
      </View>
    </Modal>
  );
}

/** Opens the palette on Ctrl+K / Cmd+K on the web and the desktop; phones open it from the search button. */
export function PaletteHost() {
  const shell = useShell();
  const { setPaletteOpen } = shell;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handler = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return;
      event.preventDefault();
      setPaletteOpen(true);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setPaletteOpen]);
  return <CommandPalette />;
}
