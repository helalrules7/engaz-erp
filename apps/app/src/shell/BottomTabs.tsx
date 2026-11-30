import { AppText, Glass, layout, useTheme } from '@engaz/ui';
import { router, usePathname, type Href } from 'expo-router';
import { Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../Icon';
import { useI18n } from '../i18n/I18nProvider';
import { isActive, tabsFor } from './nav';
import { useShell } from './ShellContext';

/** Spec 9.3 on phones: floating glass tabs at the bottom (at most four, decision D5). */
export function BottomTabs() {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { palette } = useTheme();
  const shell = useShell();
  const pathname = usePathname();
  const side = layout.tabBarInset + Math.max(insets.left, insets.right);
  return (
    <Glass
      accessibilityRole="tablist"
      padded={false}
      radius={layout.tabBarRadius}
      style={{
        position: 'absolute',
        start: side,
        end: side,
        bottom: layout.tabBarInset + insets.bottom,
        height: layout.tabBarHeight,
        flexDirection: 'row',
        justifyContent: 'space-around',
        alignItems: 'center',
      }}
    >
      {tabsFor(shell.who.principal.role).map((tab) => {
        const active = isActive(pathname, tab.href);
        const color = active ? palette.tabActive : palette.tabInactive;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityLabel={t(tab.label)}
            accessibilityState={{ selected: active }}
            onPress={() => {
              // The page already open is not pushed again (one history entry per page).
              if (tab.href && tab.href !== pathname) router.push(tab.href as Href);
            }}
            style={{ minWidth: 64, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2 }}
          >
            <Icon name={tab.icon} size={20} color={color} />
            <AppText variant="micro" weight={active ? 600 : 400} style={{ color }}>
              {t(tab.label)}
            </AppText>
          </Pressable>
        );
      })}
    </Glass>
  );
}
