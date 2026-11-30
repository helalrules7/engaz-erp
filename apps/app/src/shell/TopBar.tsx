import { useQuery } from '@powersync/react';
import { PROJECTS_SQL, type ProjectRow } from '@engaz/data';
import { cairoToday, can } from '@engaz/domain';
import { formatLongDate } from '@engaz/i18n';
import { AppText, Clay, Glass, Row, useTheme } from '@engaz/ui';
import { router, usePathname, type Href } from 'expo-router';
import { View } from 'react-native';
import { Icon } from '../Icon';
import { useI18n } from '../i18n/I18nProvider';
import { pageTitleKey } from './nav';
import { ProjectFilter } from './ProjectFilter';
import { useShell } from './ShellContext';
import { SyncLamp } from './SyncLamp';

/** The glass top bar: page title, today in Cairo and the project, the sync lamp, the filter, and "سند صرف" for writers. */
export function TopBar() {
  const { t, language } = useI18n();
  const { palette } = useTheme();
  const shell = useShell();
  const pathname = usePathname();
  const role = shell.who.principal.role;
  const { data: projects } = useQuery<ProjectRow>(PROJECTS_SQL);
  const project = projects.find((entry) => entry.id === shell.projectId);
  return (
    <Glass style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingVertical: 12, paddingHorizontal: 16 }}>
      <View style={{ flexShrink: 1 }}>
        <AppText variant="title" accessibilityRole="header">
          {t(pageTitleKey(pathname, role))}
        </AppText>
        <AppText variant="small" tone="muted">
          {formatLongDate(cairoToday(), language)} · {shell.projectId === null ? t('shell.allProjects') : (project?.name ?? t('common.dash'))}
        </AppText>
      </View>
      <Row gap={8} wrap>
        <SyncLamp />
        <ProjectFilter />
        {can(role, 'pv.write') ? (
          <Clay
            variant="primary"
            label={t('shell.newVoucher')}
            icon={<Icon name="plus" size={14} color={palette.primaryText} />}
            onPress={() => {
              if (pathname !== '/vouchers') router.push('/vouchers' as Href);
            }}
          />
        ) : null}
      </Row>
    </Glass>
  );
}
