import { useQuery } from '@powersync/react';
import { PROJECTS_SQL, type ProjectRow } from '@engaz/data';
import { hasProjectScope } from '@engaz/domain';
import { AppText, Clay, Glass, useTheme } from '@engaz/ui';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Icon } from '../Icon';
import { useI18n } from '../i18n/I18nProvider';
import { useShell } from './ShellContext';

/** Spec 9.3: the project filter at the top. An engineer sees only their own projects (they are all the device has, A8). */
export function ProjectFilter() {
  const { t } = useI18n();
  const { palette } = useTheme();
  const shell = useShell();
  const { data: projects } = useQuery<ProjectRow>(PROJECTS_SQL);
  const [open, setOpen] = useState(false);
  const current = projects.find((project) => project.id === shell.projectId);
  // A picked project whose row has not synced yet is a dash, never "all projects" (an engineer has no such choice).
  const name = shell.projectId === null ? t('shell.allProjects') : (current?.name ?? t('common.dash'));
  const options: { id: string | null; label: string }[] = [
    ...(hasProjectScope(shell.who.principal.role) ? [] : [{ id: null, label: t('shell.allProjects') }]),
    ...projects.map((project) => ({ id: project.id, label: `${project.code} · ${project.name}` })),
  ];
  return (
    <>
      <Clay
        label={t('shell.project', { name })}
        accessibilityLabel={t('shell.projectFilter')}
        icon={<Icon name="layers" size={14} color={palette.clayText} />}
        onPress={() => setOpen(true)}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, padding: 24, justifyContent: 'center' }}>
          {/* The dimmed backdrop sits behind the card, not around it: a tap on the card never closes the list, and the
              options stay separate controls for screen readers (an accessible parent would group them on iOS). */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            onPress={() => setOpen(false)}
            style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: palette.overlay }}
          />
          <Glass style={{ alignSelf: 'center', width: '100%', maxWidth: 420, gap: 6 }}>
            <AppText variant="section">{t('shell.projectFilter')}</AppText>
            {options.length === 0 ? <AppText tone="muted">{t('shell.noProjects')}</AppText> : null}
            {options.map((option) => (
              <Clay
                key={option.id ?? 'all'}
                label={option.label}
                selected={option.id === shell.projectId}
                onPress={() => {
                  shell.setProjectId(option.id);
                  setOpen(false);
                }}
              />
            ))}
          </Glass>
        </View>
      </Modal>
    </>
  );
}
