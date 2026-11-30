import { useQuery } from '@powersync/react';
import { PROJECTS_SQL, type ProjectRow } from '@engaz/data';
import { AppText, Clay, Glass, useTheme } from '@engaz/ui';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Icon } from '../Icon';
import { useI18n } from '../i18n/I18nProvider';
import { voucherProjectChoices } from '../vouchers/project';
import { filterName } from './project-filter';
import { useShell } from './ShellContext';

/**
 * Spec 9.3: the project filter at the top. It offers what a new voucher may take, as the filter is its default project
 * (review I4): an engineer only their own projects (principal.projectIds, A9) and no "all projects".
 */
export function ProjectFilter() {
  const { t } = useI18n();
  const { palette, d } = useTheme();
  const { height } = useWindowDimensions();
  const shell = useShell();
  const { data: projects } = useQuery<ProjectRow>(PROJECTS_SQL);
  const [open, setOpen] = useState(false);
  const name = filterName(t, shell.who.principal.role, shell.projectId, projects);
  const choices = voucherProjectChoices(shell.who.principal, projects);
  const options: { id: string | null; label: string }[] = [
    ...(choices.allowNone ? [{ id: null, label: t('shell.allProjects') }] : []),
    ...choices.projects.map((project) => ({ id: project.id, label: `${project.code} · ${project.name}` })),
  ];
  return (
    <>
      <Clay
        label={t('shell.project', { name })}
        accessibilityLabel={`${t('shell.projectFilter')}: ${name}`}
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
            {/* A long project list scrolls inside the card instead of running off the screen. The scroll box reaches the
                card's sides and bottom so it does not cut the buttons' shadows. */}
            <ScrollView
              style={{ maxHeight: Math.round(height * 0.6), marginHorizontal: -d.cardPadding, marginBottom: -d.cardPadding }}
              contentContainerStyle={{ gap: 6, paddingHorizontal: d.cardPadding, paddingBottom: d.cardPadding }}
            >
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
            </ScrollView>
          </Glass>
        </View>
      </Modal>
    </>
  );
}
