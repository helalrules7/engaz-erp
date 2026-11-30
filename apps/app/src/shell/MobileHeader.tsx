import { AppText, layout, Row, useTheme } from '@engaz/ui';
import { usePathname } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../Icon';
import { useI18n } from '../i18n/I18nProvider';
import { pageTitleKey } from './nav';
import { ProjectFilter } from './ProjectFilter';
import { useShell } from './ShellContext';
import { SyncLamp } from './SyncLamp';

/** The phone header of the approved screens: title and project on one side, the sync pill and search on the other. */
export function MobileHeader() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { palette } = useTheme();
  const shell = useShell();
  const pathname = usePathname();
  return (
    <View style={{ paddingTop: insets.top + 12, paddingHorizontal: layout.pagePadding + Math.max(insets.left, insets.right), paddingBottom: 8 }}>
      <Row justify="space-between" align="flex-start" gap={8}>
        <View style={{ flexShrink: 1, gap: 6, alignItems: 'flex-start' }}>
          <AppText variant="title" accessibilityRole="header">
            {t(pageTitleKey(pathname, shell.who.principal.role))}
          </AppText>
          <ProjectFilter />
        </View>
        <Row gap={8}>
          <SyncLamp />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('shell.search')}
            onPress={() => shell.setPaletteOpen(true)}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.glassBg }}
          >
            <Icon name="search" size={18} color={palette.text} />
          </Pressable>
        </Row>
      </Row>
    </View>
  );
}
