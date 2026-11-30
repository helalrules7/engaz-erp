import { AppText, Glass, layout, useTheme } from '@engaz/ui';
import { router, usePathname, type Href } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Icon } from '../Icon';
import { useI18n } from '../i18n/I18nProvider';
import { CompanyBrand } from './CompanyBrand';
import { isActive, navItemsFor, ROLE_LABELS, SECTION_LABELS, SECTIONS, type NavItem } from './nav';
import { useShell } from './ShellContext';

function NavRow({ item, pathname, collapsed }: { item: NavItem; pathname: string; collapsed: boolean }) {
  const { t } = useI18n();
  const { palette, lite } = useTheme();
  const active = isActive(pathname, item.href);
  const soon = item.href === null;
  const color = active ? palette.primaryText : soon ? palette.muted : palette.text;
  const label = t(item.label);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={soon ? `${label} · ${t('common.comingSoon')}` : label}
      accessibilityState={{ disabled: soon, selected: active }}
      disabled={soon}
      onPress={() => {
        // The page already open is not pushed again (one history entry per page).
        if (item.href && item.href !== pathname) router.push(item.href as Href);
      }}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingHorizontal: 10, borderRadius: 12, justifyContent: collapsed ? 'center' : 'flex-start', opacity: soon ? 0.6 : 1 },
        active ? { backgroundColor: palette.primaryBg } : null,
        active && !lite ? { boxShadow: palette.primaryShadow } : null,
      ]}
    >
      <Icon name={item.icon} size={collapsed ? 18 : 16} color={color} />
      {collapsed ? null : (
        <>
          <AppText weight={active ? 600 : 400} numberOfLines={1} style={{ color, flex: 1 }}>
            {label}
          </AppText>
          {soon ? (
            <AppText variant="micro" tone="muted">
              {t('common.comingSoon')}
            </AppText>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

/** Spec 9.3 on the web and desktop: a glass sidebar that folds to icons (the approved Main and Accountant-Home screens). */
export function Sidebar() {
  const { t } = useI18n();
  const { palette, lite } = useTheme();
  const shell = useShell();
  const pathname = usePathname();
  const items = navItemsFor(shell.who.principal.role);
  const collapsed = shell.collapsed;
  return (
    <Glass padded={false} style={{ width: collapsed ? layout.railWidth : layout.sidebarWidth, paddingVertical: 14, paddingHorizontal: 10, gap: 3 }}>
      <View style={{ paddingHorizontal: 4, paddingBottom: 10, alignItems: collapsed ? 'center' : 'stretch' }}>
        <CompanyBrand compact={collapsed} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shell.search')}
        onPress={() => shell.setPaletteOpen(true)}
        style={[
          { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 34, marginBottom: 6, paddingHorizontal: 10, borderRadius: 12, justifyContent: collapsed ? 'center' : 'flex-start', backgroundColor: palette.insetBg },
          lite ? null : { boxShadow: palette.insetShadow },
        ]}
      >
        <Icon name="search" size={14} color={palette.muted} />
        {collapsed ? null : (
          <>
            <AppText variant="small" tone="muted" style={{ flex: 1 }}>
              {t('shell.searchPlaceholder')}
            </AppText>
            <View style={{ borderRadius: 6, paddingHorizontal: 7, backgroundColor: palette.kbdBg }}>
              <AppText variant="micro" tone="muted">
                {t('shell.shortcut')}
              </AppText>
            </View>
          </>
        )}
      </Pressable>
      <ScrollView contentContainerStyle={{ gap: 3 }}>
        {SECTIONS.map((section) => {
          const list = items.filter((entry) => entry.section === section);
          if (list.length === 0) return null;
          return (
            <View key={section} style={{ gap: 3 }}>
              {collapsed ? null : (
                <AppText variant="micro" tone="muted" style={{ marginTop: 10, marginHorizontal: 8 }}>
                  {t(SECTION_LABELS[section])}
                </AppText>
              )}
              {list.map((entry) => (
                <NavRow key={entry.key} item={entry} pathname={pathname} collapsed={collapsed} />
              ))}
            </View>
          );
        })}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={collapsed ? t('shell.expand') : t('shell.collapse')}
        onPress={shell.toggleCollapsed}
        style={{ alignSelf: collapsed ? 'center' : 'flex-end', width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.collapseBg }}
      >
        <Icon name="sidebar" size={14} color={palette.collapseFg} />
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, padding: 9, borderRadius: 14, backgroundColor: palette.userCardBg, justifyContent: collapsed ? 'center' : 'flex-start' }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.primaryBg }}>
          <AppText weight={700} style={{ color: palette.primaryText }}>
            {shell.who.displayName.trim().charAt(0) || '·'}
          </AppText>
        </View>
        {collapsed ? null : (
          <View style={{ flexShrink: 1 }}>
            <AppText weight={600} numberOfLines={1}>
              {shell.who.displayName}
            </AppText>
            <AppText variant="small" tone="muted">
              {t(ROLE_LABELS[shell.who.principal.role])}
            </AppText>
          </View>
        )}
      </View>
    </Glass>
  );
}
